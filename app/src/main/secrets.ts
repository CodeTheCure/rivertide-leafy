/**
 * API keys (`ctx.secrets`): encrypted with Electron `safeStorage` (macOS Keychain-backed) and stored
 * as base64 in `secrets.json`. Plain text is never written: if OS encryption is unavailable the key
 * is refused unless the user explicitly enables the optional local encrypted store (which encrypts keys
 * on disk with a local key file to prevent casual inspection, rather than using hardware/OS keyring isolation).
 * Values are never logged and never sent to renderers (only `{ set: boolean }`).
 */

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { chmodSync, existsSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { safeStorage } from "electron";
import { z } from "zod";
import type { SecretStatus } from "../shared/ipc";
import { LLM_PROVIDER_IDS, type SecretId } from "../shared/settings";
import type { AppContext, JsonStore, SecretsService } from "./services";

export const SECRETS_STORE = "secrets";
export const SECRET_IDS: readonly SecretId[] = [...LLM_PROVIDER_IDS, "stt-custom"];
export const ENCRYPTION_UNAVAILABLE_MESSAGE = "Secure storage isn't available on this computer, so the key wasn't saved.";

const MAX_ENCRYPTED_LENGTH = 20_000;
const LOCAL_PREFIX = "local:v1:";
const KEY_FILE = "secrets.key";
const KEY_BYTES = 32;

/** The parts of Electron's `safeStorage` this module uses (injectable for tests). */
export interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
  getSelectedStorageBackend?(): string;
}

type SecretsFile = Readonly<Partial<Record<SecretId, string>>>;

const SECRET_ID_SET: ReadonlySet<string> = new Set(SECRET_IDS);

/** Keeps only known ids with string values; anything else in the file is dropped. */
export function parseSecretsFile(raw: unknown): SecretsFile {
  const parsed = z.record(z.string(), z.unknown()).parse(raw);
  const entries = Object.entries(parsed).filter(
    ([id, value]) => SECRET_ID_SET.has(id) && typeof value === "string" && value.length > 0 && value.length <= MAX_ENCRYPTED_LENGTH,
  );
  return Object.fromEntries(entries) as SecretsFile;
}

function readExistingLocalKey(dataDir: string): Buffer | null {
  const keyPath = join(dataDir, KEY_FILE);
  if (!existsSync(keyPath)) return null;
  const existing = readFileSync(keyPath);
  if (existing.length !== KEY_BYTES) {
    throw new Error("Local encrypted key file is corrupt and was left untouched.");
  }
  return existing;
}

function ensureLocalKey(dataDir: string): Buffer {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const existing = readExistingLocalKey(dataDir);
  if (existing) return existing;

  const keyPath = join(dataDir, KEY_FILE);
  const generated = randomBytes(KEY_BYTES);
  const tmpPath = `${keyPath}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(tmpPath, generated, { mode: 0o600 });
  try {
    chmodSync(tmpPath, 0o600);
    try {
      linkSync(tmpPath, keyPath);
      return generated;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "EEXIST") {
        const raced = readExistingLocalKey(dataDir);
        if (raced) return raced;
      }
      throw error;
    }
  } finally {
    rmSync(tmpPath, { force: true });
  }
}

export function encryptLocalSecret(plainText: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${LOCAL_PREFIX}${Buffer.concat([iv, tag, ciphertext]).toString("base64")}`;
}

export function decryptLocalSecret(encoded: string, key: Buffer): string {
  const payload = Buffer.from(encoded.slice(LOCAL_PREFIX.length), "base64");
  if (payload.length < 28) throw new Error("Invalid local secret payload");
  const iv = payload.subarray(0, 12);
  const tag = payload.subarray(12, 28);
  const ciphertext = payload.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

export function createSecretsService(ctx: AppContext, safe: SafeStorageLike = safeStorage): SecretsService {
  let store: JsonStore<SecretsFile> | null = null;
  let cachedLocalKey: Buffer | null = null;

  const secretsStore = (): JsonStore<SecretsFile> => {
    store ??= ctx.openStore<SecretsFile>(SECRETS_STORE, { defaults: {}, validate: parseSecretsFile });
    return store;
  };
  const log = () => ctx.logger.child("secrets");
  const readLocalKey = (): Buffer | null => {
    if (cachedLocalKey) return cachedLocalKey;
    const key = readExistingLocalKey(ctx.paths.data);
    if (key) cachedLocalKey = key;
    return key;
  };
  const getOrCreateLocalKey = (): Buffer => {
    cachedLocalKey ??= ensureLocalKey(ctx.paths.data);
    return cachedLocalKey;
  };

  const isOsEncryptionAvailable = (): boolean => {
    try {
      if (!safe.isEncryptionAvailable()) return false;
      return !(ctx.platform === "linux" && safe.getSelectedStorageBackend?.() === "basic_text");
    } catch (error) {
      log().warn("could not check secure storage", { error });
      return false;
    }
  };

  const isLocalFallbackEnabled = (): boolean => Boolean(ctx.settings.get().privacy.localEncryptedSecrets);

  const isEncryptionAvailable = (): boolean => isOsEncryptionAvailable() || isLocalFallbackEnabled();

  const persistSoon = (): void => {
    secretsStore().flush().catch((error: unknown) => log().error("could not save secrets file", { error }));
  };

  const status = (): SecretStatus => {
    const current = secretsStore().read();
    return Object.fromEntries(SECRET_IDS.map((id) => [id, { set: typeof current[id] === "string" }])) as SecretStatus;
  };

  return {
    isEncryptionAvailable,
    status,
    get(id) {
      const encoded = secretsStore().read()[id];
      if (!encoded) return null;
      if (encoded.startsWith(LOCAL_PREFIX)) {
        if (!isLocalFallbackEnabled()) {
          log().warn("local encrypted store is disabled; cannot read saved key", { provider: id });
          return null;
        }
        try {
          const key = readLocalKey();
          if (!key) {
            log().warn("local encrypted key file missing; cannot read saved key", { provider: id });
            return null;
          }
          return decryptLocalSecret(encoded, key);
        } catch (error) {
          log().warn("could not decrypt local saved key", { provider: id, error });
          return null;
        }
      }
      if (!isOsEncryptionAvailable()) {
        log().warn("secure storage unavailable; cannot read saved key", { provider: id });
        return null;
      }
      try {
        return safe.decryptString(Buffer.from(encoded, "base64"));
      } catch (error) {
        log().warn("could not decrypt saved key", { provider: id, error });
        return null;
      }
    },
    set(id, value) {
      if (!SECRET_ID_SET.has(id)) throw new Error("That provider is not one Leafy knows about.");
      const trimmed = value.trim();
      if (!trimmed) throw new Error("The key is empty. Paste the whole key and try again.");
      const osOk = isOsEncryptionAvailable();
      if (!osOk && !isLocalFallbackEnabled()) throw new Error(ENCRYPTION_UNAVAILABLE_MESSAGE);
      const encoded = osOk
        ? safe.encryptString(trimmed).toString("base64")
        : encryptLocalSecret(trimmed, getOrCreateLocalKey());
      secretsStore().update((current) => ({ ...current, [id]: encoded }));
      persistSoon();
      log().info("key saved", { provider: id });
      return status();
    },
    clear(id) {
      secretsStore().update((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)) as SecretsFile);
      persistSoon();
      log().info("key removed", { provider: id });
      return status();
    },
  };
}

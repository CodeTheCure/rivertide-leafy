/**
 * OS privacy permissions (`ctx.permissions`): microphone, Accessibility, screen recording, the
 * native helper, and deep links into System Settings for the ones apps can't request directly.
 */

import { accessSync, constants, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { shell, systemPreferences } from "electron";
import type { MediaPermission, PermissionStatus } from "../shared/types";
import type { AppContext, PermissionKind, PermissionsService } from "./services";

/** The parts of Electron used here (injectable for tests). */
export interface PermissionDeps {
  readonly systemPreferences: {
    getMediaAccessStatus(mediaType: "microphone" | "camera" | "screen"): string;
    askForMediaAccess(mediaType: "microphone" | "camera"): Promise<boolean>;
    isTrustedAccessibilityClient(prompt: boolean): boolean;
  };
  readonly openExternal: (url: string) => Promise<void>;
  readonly probeLinuxMic?: () => MediaPermission;
}

const PRIVACY_PANES: Readonly<Record<PermissionKind, string>> = {
  microphone: "Privacy_Microphone",
  accessibility: "Privacy_Accessibility",
  "input-monitoring": "Privacy_ListenEvent",
  automation: "Privacy_Automation",
  screen: "Privacy_ScreenCapture",
};

const WINDOWS_PRIVACY_PANES: Readonly<Record<PermissionKind, string>> = {
  microphone: "ms-settings:privacy-microphone",
  accessibility: "ms-settings:easeofaccess",
  "input-monitoring": "ms-settings:privacy",
  automation: "ms-settings:privacy",
  screen: "ms-settings:privacy",
};

export function privacySettingsUrl(kind: PermissionKind): string {
  return `x-apple.systempreferences:com.apple.preference.security?${PRIVACY_PANES[kind]}`;
}

export function windowsPrivacySettingsUrl(kind: PermissionKind): string {
  return WINDOWS_PRIVACY_PANES[kind];
}

const MEDIA_STATES: ReadonlySet<string> = new Set(["granted", "denied", "restricted", "not-determined", "unknown"]);

export function toMediaPermission(value: string): MediaPermission {
  return MEDIA_STATES.has(value) ? (value as MediaPermission) : "unknown";
}

export interface LinuxMicProbeOptions {
  readonly sndDir?: string;
  readonly runtimeDir?: string | undefined;
  readonly isAccessible?: (path: string) => boolean;
}

function isReadWriteAccessible(path: string): boolean {
  try {
    accessSync(path, constants.R_OK | constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export function defaultLinuxMicProbe(options: LinuxMicProbeOptions = {}): MediaPermission {
  const sndDir = options.sndDir ?? "/dev/snd";
  const runtimeDir = "runtimeDir" in options ? options.runtimeDir : process.env.XDG_RUNTIME_DIR;
  const accessible = options.isAccessible ?? isReadWriteAccessible;
  try {
    if (!existsSync(sndDir)) return "not-determined";
    const captureNodes = readdirSync(sndDir).filter((name) => /^pcmC\d+D\d+c$/.test(name));
    if (captureNodes.length === 0) return "not-determined";
    if (captureNodes.some((name) => accessible(join(sndDir, name)))) return "granted";
    const daemonSockets = runtimeDir
      ? [join(runtimeDir, "pipewire-0"), join(runtimeDir, "pulse", "native")]
      : [];
    if (daemonSockets.some(accessible)) return "granted";
    return "denied";
  } catch {
    return "unknown";
  }
}

const defaultDeps = (): PermissionDeps => ({
  systemPreferences,
  openExternal: (url) => shell.openExternal(url),
  probeLinuxMic: defaultLinuxMicProbe,
});

export function createPermissionsService(ctx: AppContext, deps: PermissionDeps = defaultDeps()): PermissionsService {
  const isMac = ctx.platform === "darwin";
  const log = () => ctx.logger.child("permissions");
  let linuxMicChecked = false;

  const media = (kind: "microphone" | "screen"): MediaPermission => {
    if (ctx.platform === "linux") {
      if (kind === "screen") return "not-determined";
      const probe = deps.probeLinuxMic ?? defaultLinuxMicProbe;
      if (!linuxMicChecked && !deps.probeLinuxMic) return "not-determined";
      return probe();
    }
    if (kind === "screen" && !isMac) return "granted";
    try {
      return toMediaPermission(deps.systemPreferences.getMediaAccessStatus(kind));
    } catch (error) {
      log().warn("could not read media permission", { kind, error });
      return "unknown";
    }
  };

  const accessibility = (prompt: boolean): boolean => {
    if (!isMac) return false;
    try {
      return deps.systemPreferences.isTrustedAccessibilityClient(prompt);
    } catch (error) {
      log().warn("could not read accessibility permission", { error });
      return false;
    }
  };

  const helper = (): PermissionStatus["helper"] => {
    if (!isMac) return "unsupported";
    try {
      return ctx.os.helperStatus();
    } catch (error) {
      log().warn("could not read helper status", { error });
      return "unavailable";
    }
  };

  const encryptionAvailable = (): boolean => {
    try {
      return ctx.secrets.isEncryptionAvailable();
    } catch {
      return false;
    }
  };

  const status = async (): Promise<PermissionStatus> => ({
    microphone: media("microphone"),
    accessibility: accessibility(false),
    screen: media("screen"),
    helper: helper(),
    platform: ctx.platform,
    encryptionAvailable: encryptionAvailable(),
  });

  const openSettings = async (kind: PermissionKind): Promise<void> => {
    if (isMac) {
      await deps.openExternal(privacySettingsUrl(kind));
    } else if (ctx.platform === "win32") {
      await deps.openExternal(windowsPrivacySettingsUrl(kind));
    }
  };

  const request = async (kind: PermissionKind): Promise<PermissionStatus> => {
    if (ctx.platform === "linux") {
      if (kind === "microphone") linuxMicChecked = true;
      return status();
    }
    if (ctx.platform === "win32") {
      if (kind === "microphone" && media("microphone") !== "granted") {
        await openSettings("microphone");
      }
      return status();
    }
    if (!isMac) return status();
    if (kind === "microphone") {
      const current = media("microphone");
      if (current === "not-determined") await deps.systemPreferences.askForMediaAccess("microphone");
      else if (current !== "granted") await openSettings("microphone");
    } else if (kind === "accessibility") {
      if (!accessibility(true)) await openSettings("accessibility");
    } else {
      await openSettings(kind);
    }
    return status();
  };

  return { status, request, openSettings };
}

/**
 * OS privacy permissions (`ctx.permissions`): microphone, Accessibility, screen recording, the
 * native helper, and deep links into System Settings for the ones apps can't request directly.
 */

import { existsSync, readdirSync } from "node:fs";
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

export function privacySettingsUrl(kind: PermissionKind): string {
  return `x-apple.systempreferences:com.apple.preference.security?${PRIVACY_PANES[kind]}`;
}

const MEDIA_STATES: ReadonlySet<string> = new Set(["granted", "denied", "restricted", "not-determined", "unknown"]);

export function toMediaPermission(value: string): MediaPermission {
  return MEDIA_STATES.has(value) ? (value as MediaPermission) : "unknown";
}

export function defaultLinuxMicProbe(): MediaPermission {
  try {
    if (!existsSync("/dev/snd")) return "not-determined";
    const entries = readdirSync("/dev/snd");
    return entries.some((name) => /^pcmC\d+D\d+c$/.test(name)) ? "granted" : "not-determined";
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
    if (!isMac) return;
    await deps.openExternal(privacySettingsUrl(kind));
  };

  const request = async (kind: PermissionKind): Promise<PermissionStatus> => {
    if (ctx.platform === "linux") {
      if (kind === "microphone") linuxMicChecked = true;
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

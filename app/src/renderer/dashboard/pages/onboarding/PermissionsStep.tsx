import { useState } from "react";
import { ExternalLink } from "lucide-react";
import type { PermissionStatus } from "@shared/types";
import { invoke } from "../../../lib/ipc";
import { Button, Skeleton, cx } from "../../../ui/components";
import { ArrowIcon, CheckIcon, KeyIcon, MicIcon, KeyboardIcon, type AppIcon } from "../../../ui/icons";
import { useSettings, useUpdateSettings } from "../../state/settings-store";
import { GRANT_LABEL, accessibilityState, allGranted, keyringState, microphoneState, type GrantState } from "./permissions";
import { PermissionStage } from "./PermissionStage";
import { Stage } from "./Stage";
import { InlineError, StepFooter, StepHeader, useStepNav } from "./step-frame";
import { StepLeafy } from "./StepLeafy";
import { useAsyncAction } from "./use-async-action";
import { usePermissionStatus } from "./use-permission-status";

type PermissionKind = "microphone" | "accessibility";

interface PermissionSpec {
  readonly kind: PermissionKind;
  readonly icon: AppIcon;
  readonly title: string;
  readonly why: string;
  readonly note?: string;
  readonly state: (status: PermissionStatus) => GrantState;
}

const MAC_PERMISSIONS: readonly PermissionSpec[] = [
  {
    kind: "microphone",
    icon: MicIcon,
    title: "Microphone",
    why: "So Leafy can hear you while you hold fn.",
    state: (status) => microphoneState(status.microphone),
  },
  {
    kind: "accessibility",
    icon: KeyboardIcon,
    title: "Accessibility",
    why: "So Leafy can type into other apps and notice the fn key.",
    note: "macOS may also ask for Input Monitoring. Allow that too, so the fn key works in every app.",
    state: (status) => accessibilityState(status.accessibility),
  },
];

const LINUX_MICROPHONE: PermissionSpec = {
  kind: "microphone",
  icon: MicIcon,
  title: "Microphone",
  why: "Checks whether a capture device or audio daemon is accessible on this computer.",
  state: (status) => microphoneState(status.microphone),
};

const WINDOWS_MICROPHONE: PermissionSpec = {
  kind: "microphone",
  icon: MicIcon,
  title: "Microphone",
  why: "So Leafy can hear you when you dictate or use voice commands.",
  state: (status) => microphoneState(status.microphone),
};

function GrantStatus({ state }: { readonly state: GrantState | null }) {
  if (!state) return <Skeleton width={96} height={24} radius={999} />;
  return (
    <span className={cx("onb-grant", `onb-grant--${state}`)}>
      {state === "granted" ? <CheckIcon size={18} /> : <span className="onb-grant__ring" aria-hidden />}
      {GRANT_LABEL[state]}
    </span>
  );
}

interface PermissionRowProps {
  readonly spec: PermissionSpec;
  readonly status: PermissionStatus | null;
  readonly onStatus: (status: PermissionStatus) => void;
  readonly os: PermissionStatus["platform"];
  readonly active?: boolean;
  /** Pointer or focus reached this one, so the scene can show it. */
  readonly onLook?: () => void;
}

function PermissionRow({ spec, status, onStatus, os, active, onLook }: PermissionRowProps) {
  const allow = useAsyncAction();
  const open = useAsyncAction();
  const [opened, setOpened] = useState(false);

  const isLinux = os === "linux";
  const isWin = os === "win32";
  const state = status ? spec.state(status) : null;
  const Icon = spec.icon;

  const request = async () => {
    const next = await allow.run(
      () => invoke("permissions:request", { kind: spec.kind }),
      (detail) => isLinux ? `Couldn’t check audio access. ${detail}` : `macOS didn’t show the request. ${detail}`,
    );
    if (next) onStatus(next);
  };

  const openSettings = async () => {
    const done = await open.run(
      () => invoke("permissions:openSettings", { kind: spec.kind }),
      (detail) => `System Settings didn’t open. ${detail}`,
    );
    if (done) setOpened(true);
  };

  return (
    <li className="onb-perm lit" data-state={state ?? undefined} data-active={active || undefined} onPointerEnter={onLook} onFocus={onLook}>
      <span className="onb-perm__icon" aria-hidden>
        <Icon size={24} />
      </span>
      <div className="onb-perm__body">
        <div className="onb-perm__top">
          <h2 className="onb-perm__title">{spec.title}</h2>
          <span aria-live="polite">
            <span className="visually-hidden">{spec.title}: </span>
            <GrantStatus state={state} />
          </span>
        </div>
        <p className="onb-perm__why">{spec.why}</p>
        {spec.note ? <p className="onb-perm__note">{spec.note}</p> : null}
        {state && state !== "granted" ? (
          <div className="onb-perm__actions">
            {!isWin && state === "not-yet" ? (
              <Button variant="primary" loading={allow.pending} onClick={() => void request()}>
                {isLinux ? "Check audio access" : "Allow"}
              </Button>
            ) : null}
            {!isLinux ? (
              <Button variant={isWin ? "ghost" : "quiet"} icon={ExternalLink} loading={open.pending} onClick={() => void openSettings()}>
                {isWin ? "Open Windows Settings" : "Open System Settings"}
              </Button>
            ) : null}
          </div>
        ) : null}
        {isLinux && state === "blocked" ? (
          <p className="onb-perm__note" role="status">
            Capture devices were found, but your account can’t access them. Check your audio group or PipeWire/PulseAudio permissions.
          </p>
        ) : null}
        {opened && state !== "granted" && !isLinux ? (
          <p className="onb-perm__note" role="status">
            {isWin
              ? "Turn on microphone access for desktop apps in Windows Settings, then come back. This page updates by itself."
              : "Turn on Leafy in System Settings, then come back. This page updates by itself."}
          </p>
        ) : null}
        {allow.error ? <InlineError>{allow.error}</InlineError> : null}
        {open.error ? <InlineError>{open.error}</InlineError> : null}
      </div>
    </li>
  );
}

function LinuxKeyringRow({ status, onStatus }: { readonly status: PermissionStatus | null; readonly onStatus: (status: PermissionStatus) => void }) {
  const settings = useSettings();
  const update = useUpdateSettings();
  const enableLocal = useAsyncAction();
  const available = status?.encryptionAvailable ?? settings.privacy.localEncryptedSecrets;
  const state = status ? keyringState(available) : null;

  const turnOnLocalStore = async () => {
    const ok = await enableLocal.run(async () => {
      if (!(await update({ privacy: { localEncryptedSecrets: true } }))) throw new Error("Could not save setting.");
      return invoke("permissions:status", undefined);
    }, (detail) => `Couldn’t turn on local encrypted storage. ${detail}`);
    if (ok) onStatus({ ...ok, encryptionAvailable: true });
  };

  return (
    <li className="onb-perm lit" data-state={state ?? undefined}>
      <span className="onb-perm__icon" aria-hidden>
        <KeyIcon size={24} />
      </span>
      <div className="onb-perm__body">
        <div className="onb-perm__top">
          <h2 className="onb-perm__title">Secure key storage</h2>
          <span aria-live="polite">
            <span className="visually-hidden">Secure key storage: </span>
            <GrantStatus state={state} />
          </span>
        </div>
        <p className="onb-perm__why">So Leafy can encrypt and save your AI provider keys on this computer.</p>
        {state && state !== "granted" ? (
          <>
            <p className="onb-perm__note">
              No unlocked Secret Service keyring (such as GNOME Keyring or KWallet) was detected. Unlock your keyring, or use Leafy’s local encrypted store (encrypts keys on disk to prevent casual inspection, rather than OS keyring isolation).
            </p>
            <div className="onb-perm__actions">
              <Button variant="ghost" loading={enableLocal.pending} onClick={() => void turnOnLocalStore()}>
                Use local encrypted store
              </Button>
            </div>
          </>
        ) : null}
        {enableLocal.error ? <InlineError>{enableLocal.error}</InlineError> : null}
      </div>
    </li>
  );
}

export function PermissionsStep() {
  const { goNext } = useStepNav();
  const { status, error, receive } = usePermissionStatus();
  const [looked, setLooked] = useState<PermissionKind | null>(null);
  const os = status?.platform ?? "darwin";
  const isLinux = os === "linux";
  const isWin = os === "win32";
  const ready = status !== null && allGranted(status);
  const specs = isLinux ? [LINUX_MICROPHONE] : isWin ? [WINDOWS_MICROPHONE] : MAC_PERMISSIONS;
  const stateOf = (kind: PermissionKind) => (status ? specs.find((spec) => spec.kind === kind)?.state(status) ?? null : null);
  // Until someone points at one, show whichever still needs doing.
  const scene: PermissionKind = looked ?? (stateOf("microphone") === "granted" && specs.length > 1 ? "accessibility" : "microphone");
  const lede = isLinux
    ? "Leafy checks that your microphone and encrypted key storage are ready on Linux."
    : isWin
      ? "Leafy needs microphone access to hear you when you dictate."
      : "Leafy needs two macOS permissions to hear you and to type for you.";

  return (
    <>
      <StepHeader lede={lede} />
      {error && !status ? <InlineError>{`Leafy couldn’t check permissions. ${error} It will keep trying.`}</InlineError> : null}
      <ul className="onb-perms">
        {specs.map((spec) => (
          <PermissionRow
            key={spec.kind}
            spec={spec}
            status={status}
            onStatus={receive}
            os={os}
            active={specs.length > 1 && scene === spec.kind}
            onLook={() => setLooked(spec.kind)}
          />
        ))}
        {isLinux ? <LinuxKeyringRow status={status} onStatus={receive} /> : null}
      </ul>
      {!isLinux && !isWin ? (
        <aside className="onb-tip" aria-label="Tip">
          <kbd className="rt-kbd" aria-hidden>fn</kbd>
          <p>
            In System Settings → Keyboard, set “Press fn key to” → “Do Nothing” so the fn (globe) key is free for Leafy.
          </p>
        </aside>
      ) : null}
      <StepFooter
        note={ready ? null : <p className="onb-foot__hint">You can do this later in Settings.</p>}
        primary={(
          <Button variant="accent" size="lg" iconEnd={ArrowIcon} onClick={goNext}>
            Continue
          </Button>
        )}
      />
      <Stage>
        {isLinux || isWin ? (
          <div className="onb-scene__leafy"><StepLeafy mood={ready ? "success" : "listening"} label="Leafy" scale={8} /></div>
        ) : (
          <PermissionStage scene={scene} state={stateOf(scene)} />
        )}
      </Stage>
    </>
  );
}

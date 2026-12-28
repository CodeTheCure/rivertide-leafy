import { useState } from "react";
import type { LeafyMood } from "@rivertide/leafy";
import { platform } from "../../../lib/ipc";
import { Button, Keys, Toggle } from "../../../ui/components";
import { GlassDrop } from "../../../ui/light/GlassDrop";
import { usePresentation } from "../../app-context";
import { ArrowIcon, MicIcon, MoreIcon, SearchIcon } from "../../../ui/icons";
import { useSettings, useUpdateSettings } from "../../state/settings-store";
import { StepFooter, StepHeader, useStepNav } from "./step-frame";
import { Stage } from "./Stage";
import { StepLeafy } from "./StepLeafy";

/** A steady level, so the picture of the mic shows what listening looks like. */
const PRETEND_VOICE = { current: { level: 0.45, bands: [] } };

const SHORTCUTS_TITLE_ID = "onb-shortcuts-title";

interface Shortcut {
  /** Electron accelerator or key labels for <Keys>. */
  readonly keys: string | readonly string[];
  readonly does: string;
  /** Something you might say, or what happens. */
  readonly says: string;
  /** What Leafy looks like while doing it. */
  readonly mood: LeafyMood;
}

function shortcuts(
  os: "darwin" | "win32" | "linux",
  hotkeys: { readonly useFn?: boolean; readonly palette: string; readonly command: string; readonly dictate: string },
): readonly Shortcut[] {
  if (os !== "darwin" || hotkeys.useFn === false) {
    return [
      { keys: hotkeys.dictate, does: "Start or stop dictation. Text appears where your cursor is.", says: "“Thank you for driving me on Tuesday.”", mood: "writing" },
      { keys: hotkeys.command, does: "Give Leafy a command.", says: "“Remind me to rest at two.”", mood: "working" },
      { keys: hotkeys.palette, does: "Open Leafy’s palette.", says: "Search your notes, apps and files.", mood: "searching" },
      { keys: ["Esc"], does: "Cancel what Leafy is doing.", says: "Okay, stopping.", mood: "sleeping" },
    ];
  }
  return [
    { keys: "fn", does: "Hold to dictate. Let go to paste.", says: "“Thank you for driving me on Tuesday.”", mood: "writing" },
    { keys: ["fn", "fn"], does: "Press twice for hands-free. Press fn again to finish.", says: "I’ll keep listening until you’re done.", mood: "listening" },
    { keys: "Control+fn", does: "Hold to ask a question. The answer appears at your cursor.", says: "“What does neutropenia mean?”", mood: "thinking" },
    { keys: "Shift+fn", does: "Hold to give Leafy a command.", says: "“Remind me to rest at two.”", mood: "working" },
    { keys: hotkeys.palette, does: "Open Leafy’s palette.", says: "Search your notes, apps and files.", mood: "searching" },
    { keys: ["Esc"], does: "Cancel what Leafy is doing.", says: "Okay, stopping.", mood: "sleeping" },
  ];
}

export function LeafyStep() {
  const settings = useSettings();
  const update = useUpdateSettings();
  const { goNext } = useStepNav();
  const os = platform();
  const { reduceMotion } = usePresentation();
  const [shown, setShown] = useState<Shortcut | null>(null);

  return (
    <>
      <StepHeader
        lede="Leafy lives in the corner of your screen. Ask Leafy to open apps, set reminders or find a note."
      />
      <div className="onb-card">
        <Toggle
          label="Clap twice to call Leafy"
          description={
            os === "darwin"
              ? "While this is on, the microphone stays open and macOS shows its mic indicator. Audio never leaves this computer."
              : "While this is on, the microphone stays open on this computer. Audio never leaves this computer."
          }
          checked={settings.clap.enabled}
          onChange={(enabled) => void update({ clap: { enabled } })}
        />
      </div>
      <section className="onb-shortcuts" aria-labelledby={SHORTCUTS_TITLE_ID}>
        <h2 id={SHORTCUTS_TITLE_ID} className="onb-section-title">Shortcuts</h2>
        <dl className="onb-shortcuts__list">
          {shortcuts(os, settings.hotkeys).map((item) => (
            <div key={item.does} className="onb-shortcuts__row lit" data-shown={shown?.does === item.does || undefined} onPointerEnter={() => setShown(item)} onPointerLeave={() => setShown(null)}>
              <dt className="onb-shortcuts__keys">
                <Keys keys={item.keys} platform={os} />
              </dt>
              <dd className="onb-shortcuts__does">{item.does}</dd>
            </div>
          ))}
        </dl>
      </section>
      <StepFooter
        primary={(
          <Button variant="accent" size="lg" iconEnd={ArrowIcon} onClick={goNext}>
            Continue
          </Button>
        )}
      />
      <Stage>
        <div className="onb-corner" aria-hidden>
          <p className="onb-corner__bubble" key={shown?.does ?? "hello"}>{shown?.says ?? "Hi, I’m Leafy. I’ll be right here."}</p>
          <div className="onb-corner__bar">
            <GlassDrop bar width={296} height={104} dropRadius={58} bleed={44} state={shown?.mood === "listening" || shown?.mood === "writing" ? "listening" : "ready"} levelRef={PRETEND_VOICE} reducedMotion={reduceMotion ?? false} />
            <SearchIcon size={36} />
            <MicIcon size={48} />
            <MoreIcon size={36} />
          </div>
          <StepLeafy mood={shown?.mood ?? (settings.clap.enabled ? "clap" : "idle")} label="Leafy" scale={8} />
          <span className="onb-scene__shadow" />
        </div>
      </Stage>
    </>
  );
}

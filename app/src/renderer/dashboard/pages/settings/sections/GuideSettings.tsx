import { Toggle } from '../../../../ui/components';
import { useSettings, useUpdateSettings } from '../../../state/settings-store';
import { currentPlatform } from '../parts/external';
import { SettingGroup, SettingNote } from '../parts/layout';

/** Leafy Guide: the opt-in, what it can see, and the separate consent for the AI service. */
export function GuideSettings() {
  const { guide } = useSettings();
  const update = useUpdateSettings();
  const isMac = currentPlatform() === 'darwin';

  return (
    <SettingGroup title="Leafy Guide" description="Ask “show me where to refill my prescription” and Leafy highlights the right button in the window you’re using.">
      {isMac ? (
        <>
          <Toggle
            label="Let Leafy point things out on screen"
            description="Only when you ask, Leafy reads the names of the buttons, links and fields in the front window. It shows a notice while it looks, and keeps nothing afterwards."
            checked={guide.enabled}
            onChange={(enabled) => void update({ guide: { enabled } })}
          />
          <SettingNote>
            Leafy points, and you click. If you say “do it for me”, it asks first, then clicks that one thing. It never looks
            inside password managers or reads what’s in a field. Press Esc, or use your mouse or keyboard, to stop it. It needs
            Accessibility permission.
          </SettingNote>
          {guide.enabled ? (
            <Toggle
              label="Let my AI service help find the button"
              description="Sends the names of the buttons, links and fields in that window to the AI service you chose. They can include health details. When this is off, Leafy only matches the words you say."
              checked={guide.shareWithAi}
              onChange={(shareWithAi) => void update({ guide: { shareWithAi } })}
            />
          ) : null}
        </>
      ) : (
        <SettingNote>Leafy Guide only works on a Mac for now. It isn’t available on Windows or Linux yet.</SettingNote>
      )}
    </SettingGroup>
  );
}

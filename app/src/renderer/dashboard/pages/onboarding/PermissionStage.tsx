/** Shows what macOS is about to ask, so the real window is not a surprise. A picture, not a control. */
import leafyMark from '../../../assets/leafy-mark.svg';
import { MicIcon } from '../../../ui/icons';
import type { GrantState } from './permissions';

export type PermissionScene = 'microphone' | 'accessibility';

function MacSwitch({ on }: { readonly on: boolean }) {
  return <span className="mac-switch" data-on={on}><span /></span>;
}

export function PermissionStage({ scene, state }: { readonly scene: PermissionScene; readonly state: GrantState | null }) {
  const granted = state === 'granted';
  if (scene === 'microphone') {
    return (
      <div key="mic" className="mac-scene" aria-hidden>
        <p className="mac-scene__caption">{granted ? 'Leafy can hear you' : 'macOS will ask you this'}</p>
        <div className="mac-alert">
          <span className="mac-alert__icon">
            <img src={leafyMark} alt="" />
            <span className="mac-alert__badge"><MicIcon size={18} /></span>
          </span>
          <strong>“Leafy” would like to access the Microphone.</strong>
          <div className="mac-alert__row">
            <span className="mac-btn">Don’t Allow</span>
            <span className="mac-btn mac-btn--main" data-done={granted}>Allow</span>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div key="ax" className="mac-scene" aria-hidden>
      <p className="mac-scene__caption">{granted ? 'Leafy can type for you' : 'Find Leafy in this list and turn it on'}</p>
      <div className="mac-window">
        <div className="mac-window__bar"><i /><i /><i /><span>Accessibility</span></div>
        <p className="mac-window__note">Allow the applications below to control your computer.</p>
        <ul>
          <li><span className="mac-app" />Other app<MacSwitch on={false} /></li>
          <li className="mac-window__target" data-on={granted}><img src={leafyMark} alt="" />Leafy<MacSwitch on={granted} /></li>
          <li><span className="mac-app" />Other app<MacSwitch on /></li>
        </ul>
      </div>
    </div>
  );
}

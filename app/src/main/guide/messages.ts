/** Everything Leafy Guide says (pure). Names from the screen are always quoted, never obeyed. */
import type { PressResult, ScreenControl } from '../os/extras';
import { kindOfControl } from './choose';
import type { ControlMatch } from './match';

const FIELD_ROLES: ReadonlySet<string> = new Set(['AXTextField', 'AXTextArea', 'AXComboBox']);
const isField = (control: ScreenControl): boolean => FIELD_ROLES.has(control.role);

export const GUIDE_MESSAGES = {
  off: 'Leafy Guide is switched off. You can turn it on in Settings, under Privacy & data.',
  notHere: 'Leafy Guide only works on a Mac for now. It isn’t available on Windows or Linux yet.',
  helperMissing: 'I can’t see the controls in your window right now. Quitting Leafy and opening it again usually helps.',
  needsPermission: 'I need Accessibility permission to see the buttons in a window. You can allow it in System Settings, under Privacy & Security, then Accessibility.',
  reading: 'Leafy is looking at this window. Esc stops it.',
  acting: 'Leafy is clicking this for you. Esc stops it.',
  cannotShow: 'I couldn’t show you that I was looking, so I didn’t look. Please try again.',
  cannotRead: 'I couldn’t see the controls in this window. Some apps don’t share them.',
  noWindow: 'I couldn’t find an open window to look at.',
  notFound: 'I can’t find that in this window. If you tell me a word you’d expect on the button, I can look for that.',
  noStep: 'Tell me what you’d like to do first, and I’ll point to it.',
  noNextStep: 'I don’t see another step for that here. If the page has changed, tell me what you’d like to do now.',
  stopped: 'Okay, I stopped.',
  gone: 'That isn’t there any more, so I didn’t click anything. Ask me again and I’ll look once more.',
  changed: 'That changed since I showed it to you, so I didn’t click it. Ask me again and I’ll look once more.',
  riskyNote: 'It may send or change something, so please check first.',
  outOfView: (label: string) => `“${label}” is further along in this window. Scroll to it a little, then ask me again.`,
  otherApp: (name: string) => `${name} isn’t in front any more, so I didn’t click anything.`,
  pressed: (label: string) => `I clicked “${label}”. When you’re ready, ask me what’s next.`,
  press: {
    unclear: 'I tried to click it, but I can’t tell if it worked. Please have a look at the window before trying again.',
    changed: 'That changed since I showed it to you, so I didn’t click it. Ask me again and I’ll look once more.',
    gone: 'That isn’t there any more, so I didn’t click anything. Ask me again and I’ll look once more.',
    'other-app': 'A different app came to the front, so I didn’t click anything.',
    'not-allowed': 'I can’t click that one for you, so I leave it to you.',
    interrupted: 'You took over, so I didn’t click anything.',
  } satisfies Record<Exclude<PressResult, 'pressed'>, string>,
} as const;

export const highlightText = (control: ScreenControl): string =>
  isField(control) ? `Click in “${control.label}” when you’re ready.` : `Click “${control.label}” when you’re ready.`;

export function pointReply({ control, alike }: ControlMatch, canPress: boolean): string {
  const found = `I’ve highlighted the ${kindOfControl(control)} “${control.label}”.`;
  const many = alike > 1 ? ` There are ${alike} with that name, and this is the first.` : '';
  return `${found}${many} ${canPress ? 'Click it when you’re ready, or say “do it for me”.' : 'Click it when you’re ready.'}`;
}

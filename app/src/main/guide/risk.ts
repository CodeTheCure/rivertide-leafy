/**
 * Leafy Guide's safety rules (pure): where it may look, what it may press, and which controls
 * always need a fresh yes. They live in code so neither a model nor a setting can skip them.
 */
import type { ScreenControl } from '../os/extras';
import {
  isLeafyApp, isPasswordManager, isPasswordManagerTitle, isSystemGuard, isSystemSettings, type AppIdentity,
} from '../os/sensitive-apps';

export type GuideApp = AppIdentity & { readonly pid: number };

/** Whole words, matched after normalising. A false match only costs one extra question. */
const RISKY_WORDS: ReadonlySet<string> = new Set([
  // sending and sharing
  'send', 'sends', 'resend', 'submit', 'submits', 'post', 'publish', 'share', 'reply', 'forward', 'upload', 'invite', 'call', 'dial', 'message',
  // money
  'pay', 'pays', 'payment', 'buy', 'purchase', 'order', 'checkout', 'donate', 'transfer', 'withdraw', 'deposit', 'refund', 'tip', 'bid', 'invest',
  'subscribe', 'unsubscribe', 'upgrade', 'renew',
  // removing and undoing
  'delete', 'deletes', 'remove', 'erase', 'trash', 'discard', 'clear', 'reset', 'wipe', 'destroy', 'empty', 'overwrite', 'replace', 'uninstall',
  'deactivate', 'disable', 'revoke', 'block', 'cancel', 'decline', 'reject', 'leave', 'close', 'end',
  // agreeing and signing
  'confirm', 'confirms', 'sign', 'signs', 'signup', 'esign', 'agree', 'accept', 'allow', 'approve', 'authorize', 'authorise', 'consent', 'grant', 'acknowledge',
  'certify', 'attest', 'verify', 'trust', 'enable', 'enroll', 'enrol', 'register', 'join', 'yes', 'ok', 'okay', 'continue', 'proceed',
  // finishing and committing
  'apply', 'finish', 'finalize', 'complete', 'done', 'save', 'update', 'merge', 'install', 'run', 'execute', 'launch', 'start', 'activate',
  // care and bookings
  'request', 'refill', 'book', 'schedule', 'reschedule', 'reserve', 'prescribe',
  // session and power
  'login', 'logout', 'logoff', 'restart', 'shutdown', 'quit',
]);

/** Beginnings of the same words in Spanish, Portuguese, French, Italian, German and Dutch. */
const RISKY_STEMS_ELSEWHERE =
  /^(?:envi(?:ar|e|o)|envoy|invia|send(?:en|et)|absend|verzend|verstu|pag(?:ar|o|a|ue)|pay(?:er|ez)|bezahl|zahl|betal|compr(?:ar|a|e)|achet|achat|acquist|kauf|koop|kop(?:en|e)|bestell|pedir|encomend|command(?:er|ez)|ordin(?:a|are)|elimin|borr|supprim|efface|cancell|loesch|losch|entfern|verwijder|apag|exclu|remov|firm(?:ar|a|e)|assin|signer|signez|unterschreib|unterzeichn|onderteken|acept|aceit|accett|akzeptier|zustimm|accepteer|bestatig|bestaetig|bevestig|confirm|conferm|valid(?:er|ez)|autoriz|autoris|genehmig|erlaub|permit|permett|autorizz|weiter|fortfahr|continu|doorgaan|reserv|prenot|buch|(?:si|oui|ja|sim)$)/;

const LETTER_OUTSIDE_LATIN = /[^\p{Script=Latin}\P{L}]/u;

/** Lower-case plain words: full-width and accented letters folded, hidden characters dropped. */
function wordsOf(text: string): string[] {
  const folded = text.normalize('NFKD').replace(/[\p{Cf}\p{Cc}\p{M}]/gu, '').toLowerCase().replace(/['’]/g, '');
  const words = folded.match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.length > 1 && words.every((word) => word.length === 1) ? [words.join('')] : words;
}

const RISKY_PHRASES = /\b(?:check out|log (?:in|out|off|on)|sign (?:in|out|up)|shut down|turn off|opt (?:in|out)|move to (?:bin|trash)|get started|place (?:an? |my |your )?order)\b/;

function isRiskyText(text: string): boolean {
  const words = wordsOf(text);
  return words.some((word) => RISKY_WORDS.has(word) || RISKY_STEMS_ELSEWHERE.test(word)) || RISKY_PHRASES.test(words.join(' '));
}

/**
 * True when pressing this control always needs a fresh yes that names it: it sends, pays, deletes,
 * agrees or commits to something — or Leafy can't read its name well enough to know that it doesn't.
 */
export function isRiskyControl(control: Pick<ScreenControl, 'label' | 'hint'>): boolean {
  const label = control.label.normalize('NFKC');
  const unreadable = LETTER_OUTSIDE_LATIN.test(label) || !wordsOf(label).some((word) => /[a-z]{2}/.test(word));
  return unreadable || isRiskyText(label) || isRiskyText(control.hint);
}

/** The control is still what the person was shown. It may have moved; nothing else may differ. */
export const sameTarget = (shown: ScreenControl, now: ScreenControl): boolean =>
  shown.role === now.role && shown.subrole === now.subrole && shown.label === now.label && shown.hint === now.hint;

const PRESSABLE_ROLES: ReadonlySet<string> = new Set([
  'AXButton', 'AXLink', 'AXCheckBox', 'AXRadioButton', 'AXPopUpButton', 'AXMenuButton', 'AXDisclosureTriangle', 'AXMenuItem',
]);

/** Why Leafy won't look inside this window, or null when it may. */
export function readRefusal(app: GuideApp, title: string): string | null {
  if (isLeafyApp(app)) return 'Open the window you want help with, then ask me again.';
  if (isPasswordManager(app) || isPasswordManagerTitle(title)) return 'I don’t look inside password managers, to keep your passwords safe.';
  if (isSystemGuard(app)) return 'That’s a security window from your computer, so I leave it to you.';
  return null;
}

/** Why Leafy won't press this control, or null when it may (after the person says so). */
export function pressRefusal(app: GuideApp, title: string, control: ScreenControl): string | null {
  const unreadable = readRefusal(app, title);
  if (unreadable) return unreadable;
  // The security pages can't be told apart reliably (titles are translated), so all of it is off limits.
  if (isSystemSettings(app)) return 'I can point things out in System Settings, but I leave the clicking there to you.';
  if (control.secure) return 'That’s a password field, so I leave it to you.';
  if (!control.enabled) return 'That’s greyed out right now, so it can’t be clicked yet.';
  if (!control.label.trim() || !control.pressable || !PRESSABLE_ROLES.has(control.role)) return 'I can’t click that one for you, but I can show you where it is.';
  return null;
}

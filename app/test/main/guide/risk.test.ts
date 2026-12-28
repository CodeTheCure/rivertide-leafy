import { describe, expect, it } from 'vitest';
import { isRiskyControl, readRefusal, pressRefusal, sameTarget } from '../../../src/main/guide/risk';
import type { ScreenControl } from '../../../src/main/os/extras';

const control = (patch: Partial<ScreenControl> = {}): ScreenControl => ({
  ref: 1, role: 'AXButton', subrole: '', label: 'Details', hint: '', secure: false, enabled: true, pressable: true,
  x: 10, y: 10, width: 80, height: 24, ...patch,
});

describe('isRiskyControl', () => {
  it.each([
    'Send', 'Submit', 'SUBMIT ORDER', 'Pay now', 'Buy', 'Place order', 'Checkout', 'Check out', 'Delete', 'Remove item', 'Confirm',
    'Sign', 'E-sign', 'I agree', 'Accept all', 'Allow', 'Yes', 'OK', 'Continue', 'Request refill', 'Refill', 'Cancel appointment', 'Transfer',
    'Unsubscribe', 'Post', 'Reply', 'Sign out', 'Install', 'Authorise', 'Authorize', 'Book', 'Schedule visit', 'Donate',
    'Erase…', 'Move to Trash', 'Apply', 'Publish', 'Share', 'Subscribe', 'Upload', 'Finish', 'Save changes', 'Discard',
  ])('treats %j as risky', (label) => {
    expect(isRiskyControl(control({ label }))).toBe(true);
  });

  it.each(['Enviar', 'Pagar', 'Eliminar', 'Envoyer', 'Supprimer', 'Senden', 'Löschen', 'Kaufen', 'Acquista', 'Comprar', 'Bestätigen'])('knows %j in other languages', (label) => {
    expect(isRiskyControl(control({ label }))).toBe(true);
  });

  it.each([
    ['another alphabet', '送信'], ['a look-alike letter', 'Ѕubmit'], ['hidden characters', 'Sub\u200Bmit'], ['spaced letters', 'S U B M I T'],
    ['full-width letters', 'Ｓｕｂｍｉｔ'], ['no words at all', '→'], ['an empty label', ''],
  ])('is not fooled by %s', (_label, label) => {
    expect(isRiskyControl(control({ label }))).toBe(true);
  });

  it('also reads the hint', () => {
    expect(isRiskyControl(control({ label: 'Go', hint: 'Submits your order' }))).toBe(true);
  });

  it.each(['Details', 'Prescriptions', 'Show more', 'Next page', 'Home', 'Search', 'Résumé', 'Designs', 'Payload viewer', 'Site map', 'January'])('leaves %j alone', (label) => {
    expect(isRiskyControl(control({ label }))).toBe(false);
  });
});

describe('sameTarget', () => {
  it('accepts the same control even if it moved', () => {
    expect(sameTarget(control(), control({ x: 200, y: 400 }))).toBe(true);
  });
  it.each([[{ label: 'Delete' }], [{ role: 'AXLink' }], [{ subrole: 'AXTabButton' }], [{ hint: 'Deletes it' }], [{ label: 'details' }]])('refuses %o', (patch) => {
    expect(sameTarget(control(), control(patch))).toBe(false);
  });
});

describe('where Leafy may look and press', () => {
  const app = (name: string, bundleId: string, pid = 9) => ({ name, bundleId, pid });
  const safari = app('Safari', 'com.apple.Safari');

  it.each([
    app('1Password', 'com.1password.1password'), app('Passwords', 'com.apple.Passwords'), app('SecurityAgent', 'com.apple.SecurityAgent'),
    app('UserNotificationCenter', 'com.apple.UserNotificationCenter'), app('Leafy', 'org.codethecure.leafy'), app('Electron', 'com.github.Electron', process.pid),
  ])('never reads %o', (target) => {
    expect(readRefusal(target, '')).not.toBeNull();
    expect(pressRefusal(target, '', control())).not.toBeNull();
  });

  it('may point inside System Settings but never presses there', () => {
    const settings = app('System Settings', 'com.apple.systempreferences');
    expect(readRefusal(settings, 'Privacy & Security')).toBeNull();
    expect(pressRefusal(settings, 'Wi-Fi', control())).not.toBeNull();
  });

  it('refuses a web password vault by its title', () => {
    expect(readRefusal(safari, 'Bitwarden Web Vault')).not.toBeNull();
  });

  it.each([[{ secure: true }], [{ enabled: false }], [{ pressable: false }], [{ label: '' }], [{ role: 'AXTextField' }]])('never presses %o', (patch) => {
    expect(pressRefusal(safari, 'Shop', control(patch))).not.toBeNull();
  });

  it('allows an ordinary button in an ordinary window', () => {
    expect(readRefusal(safari, 'Shop')).toBeNull();
    expect(pressRefusal(safari, 'Shop', control())).toBeNull();
  });
});

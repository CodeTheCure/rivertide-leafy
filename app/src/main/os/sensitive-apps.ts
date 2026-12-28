/**
 * Apps and windows Leafy never looks into (pure). Shared by the activity trail and Leafy Guide so
 * both use the same rules. Matching is by bundle id and by name, and errs on the side of leaving out.
 */

export interface AppIdentity {
  readonly name: string;
  readonly bundleId: string;
}

const PASSWORD_MANAGER_WORDS =
  /\b(?:1password|bitwarden|dashlane|lastpass|keepass\w*|keeper (?:password|security|desktop|web vault)\w*|enpass|nordpass|roboform|proton pass|strongbox|macpass|passbolt|padloc|buttercup|psono|secrets for|keychain access|password manager|web vault)\b/i;
const PASSWORD_MANAGER_IDS =
  /1password|agilebits|bitwarden|dashlane|lastpass|keepass|callpod\.keeper|keepersecurity|enpass|nordpass|roboform|proton\.pass|protonpass|strongbox|macpass|passbolt|com\.apple\.passwords|com\.apple\.keychainaccess/i;
const PASSWORD_MANAGER_NAMES: ReadonlySet<string> = new Set(['passwords', 'keeper', 'secrets', 'keychain access']);

/** Login window, password sheets and permission prompts drawn by macOS itself. */
const SYSTEM_GUARD_IDS =
  /^com\.apple\.(?:loginwindow|securityagent|usernotificationcenter|coreservicesuiagent|coreservices\.uiagent|localauthentication\S*|accessibility\.universalaccessauthwarn|screensaver\S*|authorizationhost\S*|tccd?\S*)$/i;
const SYSTEM_GUARD_NAMES: ReadonlySet<string> = new Set([
  'loginwindow', 'securityagent', 'usernotificationcenter', 'coreservicesuiagent', 'universalaccessauthwarn', 'screensaverengine', 'coreautha',
]);

const SYSTEM_SETTINGS_ID = /^com\.apple\.(?:systempreferences|systemsettings)/i;
const SYSTEM_SETTINGS_NAMES: ReadonlySet<string> = new Set(['system settings', 'system preferences']);

const LEAFY_ID = /^org\.codethecure\.leafy/i;

/** Titles browsers use for private windows. Safari doesn't always say so (Settings tells the person). */
const PRIVATE_WINDOW =
  /\bincognito\b|\binprivate\b|\bprivate (?:browsing|window|tab)\b|\(private\)|[-–—] private$|\btor browser\b/i;

const nameOf = (app: AppIdentity): string => app.name.trim().toLowerCase();

export const isPasswordManager = (app: AppIdentity): boolean =>
  PASSWORD_MANAGER_NAMES.has(nameOf(app)) || PASSWORD_MANAGER_WORDS.test(app.name) || PASSWORD_MANAGER_IDS.test(app.bundleId);

/** A password manager open inside another app, such as a browser tab. */
export const isPasswordManagerTitle = (title: string): boolean => PASSWORD_MANAGER_WORDS.test(title);

export const isSystemGuard = (app: AppIdentity): boolean => SYSTEM_GUARD_NAMES.has(nameOf(app)) || SYSTEM_GUARD_IDS.test(app.bundleId);

export const isSystemSettings = (app: AppIdentity): boolean => SYSTEM_SETTINGS_NAMES.has(nameOf(app)) || SYSTEM_SETTINGS_ID.test(app.bundleId);

/** Leafy itself. In development the bundle is Electron's, so the process id is checked too. */
export const isLeafyApp = (app: AppIdentity & { readonly pid?: number }): boolean =>
  app.pid === process.pid || nameOf(app) === 'leafy' || LEAFY_ID.test(app.bundleId);

export const isPrivateWindowTitle = (title: string): boolean => PRIVATE_WINDOW.test(title.trim());

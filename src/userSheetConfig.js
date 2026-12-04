/**
 * Where accounts are checked and saved: the owner's Google Apps Script web app (docs/USER_SHEET_SETUP.md).
 * While USER_SHEET_URL is empty nobody is asked to verify, so the app works as before.
 * There is no key or token in the app: the web app only emails a code, checks it, and stores a user's own data under a
 * per-account secret that is handed out after the email code check.
 */
export const USER_SHEET_URL = '';

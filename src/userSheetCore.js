/**
 * Account: a person who wants locked backups or the account itself gives a name, a mobile number and an email,
 * and proves the email with a code (OTP) sent to it; the offline tools need none of it. The mobile number is collected but not verified. Pure, so it is tested; src/userSheet.js talks to the owner's Google Apps Script,
 * src/VerifyGate.js is the screen. Health details and emergency contacts are never sent.
 */
export const OTP_LENGTH = 6;
const RESEND_SECONDS = 30;

export const NOTICE = {
  title: 'Your account details',
  collects: 'Name, mobile number and email address (all required), plus the app version, phone model and language.',
  use: 'The email address is checked with a one-time code sent to it. The details are saved in the app owner\'s Google Sheet so the owner can contact you about this app.',
  more: 'Backups of your app data are saved only in folders you choose: on your phone, or in your own Google Drive. The app does not upload them to the app owner. They are locked on your phone with a key tied to your verified email (the app owner\'s script holds that key), so a new phone can open them after you verify the same email. Backups that earlier versions saved to the owner\'s cloud can still be restored. To delete your account, details and those old cloud backups, use Settings > Delete my account.',
};

/**
 * A mobile number in its one stored form, or null. An Indian number is kept as its 10 digits ("98765 43210", "+91 98765-43210",
 * "09876543210" all become 9876543210), as it always was. Any other country needs its code: "+1 415 555 0123" or "001 415 555 0123"
 * becomes "+14155550123" (8 to 15 digits after the +). A number without a + that is not an Indian mobile is refused, because the
 * country cannot be guessed.
 */
export function normalisePhone(raw) {
  const s = String(raw || '').trim();
  const plus = s.startsWith('+') || /^00\d/.test(s);
  let d = s.replace(/[^\d]/g, '');
  if (plus) {
    if (s.startsWith('00')) d = d.slice(2);
    if (d.startsWith('91')) return d.length === 12 && /^[6-9]/.test(d.slice(2)) ? d.slice(2) : null;   // +91 means India: it must be an Indian mobile
    return d.length >= 8 && d.length <= 15 && d[0] !== '0' ? `+${d}` : null;
  }
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

export const isEmailOk = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || '').trim());
export const isOtp = (s) => new RegExp(`^\\d{${OTP_LENGTH}}$`).test(String(s || '').trim());

/** The first thing wrong with the form, or null. */
export function validateForm({ name, phone, email }) {
  if (!String(name || '').trim()) return 'Enter your name';
  if (!normalisePhone(phone)) return 'Enter a valid mobile number: 10 digits for India, or with the country code like +1 415 555 0123';
  if (!isEmailOk(email)) return 'Enter a valid email address';
  return null;
}

/** The email in its one stored form (lower case, no spaces), or null if it is not an email. */
export const normaliseEmail = (s) => { const e = String(s || '').trim().toLowerCase(); return isEmailOk(e) ? e : null; };

/** True when the person still has to verify: no email verified yet, or the email or mobile in the profile is not a valid, verified one. */
export function needsVerification(db) {
  const p = db?.profile || {};
  if (!String(p.displayName || '').trim()) return false;          // the welcome screen comes first
  const email = normaliseEmail(p.email);
  return !(email && p.emailVerified === email && normalisePhone(p.phone));
}

/** True once the person has a verified email and a valid mobile: what locked backups and the account need. */
export function isVerified(db) {
  const p = db?.profile || {};
  const email = normaliseEmail(p.email);
  return !!(email && p.emailVerified === email && normalisePhone(p.phone));
}

/**
 * What needs the account (and so asks to sign up first): everything else in the app works offline without one.
 * Screens by their navigation name; Settings' backup and Delete my account rows check `needsSignUp` themselves.
 */
export const SIGN_UP_SCREENS = ['Access'];

/** Whether a "Sign up to use this" card stands in for that part of the app (never without accounts set up). */
export const needsSignUp = (db, accountsOn = true) => accountsOn === true && !isVerified(db);

/**
 * Whether the sign-in form covers the app. Signing in comes first: once the welcome screen has its name, nobody uses the app
 * until their email is verified with the emailed code (a new person, and someone who installed the app again). A verified
 * person is never asked again by an update or an APK install; they see it once more only at their own request (Settings >
 * Backup > Link your account, `relink`) while this phone has no account key.
 */
export const showGate = (db, { relink = false, hasSecret = true } = {}) => needsVerification(db) || (relink === true && !hasSecret);

/** Seconds before another code may be asked for (0 when allowed). */
export const resendIn = (sentAt, now = Date.now()) => (sentAt ? Math.max(0, Math.ceil((sentAt + RESEND_SECONDS * 1000 - now) / 1000)) : 0);

/** A spreadsheet reads a cell starting with = + - @ as a formula; a leading quote keeps it text. */
export const safeCell = (v) => {
  const s = String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120);
  return /^[=+\-@]/.test(s) ? `'${s}` : s;
};

export const requestBody = (email) => ({ action: 'requestOtp', email: normaliseEmail(email) });

export function verifyBody({ name, phone, email }, code, env = {}, installId = '') {
  return {
    action: 'verifyOtp', email: normaliseEmail(email), code: String(code || '').trim(),
    name: safeCell(name), phone: normalisePhone(phone) || '',
    appVersion: safeCell(env.appVersion), device: safeCell(env.device), language: safeCell(env.language || 'en'), installId: safeCell(installId),
    // This app keeps the account key backups are locked with (src/cloudBackup.js saveMsgKey): the script gives it one of its own (version 10).
    msgKeyAware: true,
  };
}

/** The profile after a good code: the email is the verified one; the mobile is stored as 10 digits. */
export const verifiedProfile = (profile, { name, phone, email }, now = new Date()) => ({
  ...profile, displayName: String(name).trim(), phone: normalisePhone(phone), email: normaliseEmail(email),
  emailVerified: normaliseEmail(email), emailVerifiedAt: now.toISOString(),
});

/**
 * The script refused the app itself (a broken or old script), or the owner's daily email allowance is used up: the
 * owner's setup, so the person is not kept out.
 */
export const isSetupFault = (e) => ['Unauthorised', 'Failed', 'Unknown action', 'Busy today'].includes(e) || /^The server answered/.test(String(e || ''));

/** Plain words for what the server answered. */
export const friendlyError = (e) => ({
  'Too many codes': 'Too many codes were asked for this email address. Please wait about an hour and try again.',
  'Wrong code': 'That code is not right. Check the email and try again.',
  'Code expired': 'That code has expired. Ask for a new one.',
  'Too many tries': 'Too many wrong tries. Ask for a new code.',
  'Wait a moment': 'Please wait a few seconds before asking again.',
  'Busy today': 'Codes cannot be sent right now. Please try again tomorrow. You can continue for now.',
  'Unauthorised': 'Verification is not set up correctly yet. You can continue for now.',
  'Failed': 'Verification is not working right now. You can continue for now.',
  'Email not sent': 'The email could not be sent. Check the address and try again.',
}[e] || e || 'Something went wrong. Try again.');

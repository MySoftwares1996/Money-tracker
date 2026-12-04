import { normalisePhone, normaliseEmail, isEmailOk, isOtp, validateForm, needsVerification, resendIn, safeCell, requestBody, verifyBody, verifiedProfile, friendlyError, isSetupFault, showGate } from '../../src/userSheetCore.js';

import { transientStatus, isBackupAction } from '../../src/userSheet.js';

export async function run({ ck, section }) {
  section('Account: name, mobile, email and emailed code');
  ck('Indian numbers in every common shape', ['98765 43210', '+91 98765-43210', '09876543210', '919876543210'].every((x) => normalisePhone(x) === '9876543210'));
  ck('bad numbers refused', [null, '', '12345', '5876543210', '98765432', '4155550100', '+0 415 555 0100', '+1 234', '+91 5876543210', '+1 415 555 0100 1234 5678'].every((x) => normalisePhone(x) === null));
  ck('other countries are accepted with their code, stored as +digits, in any common writing', normalisePhone('+1 415 555 0100') === '+14155550100' && normalisePhone('001 (415) 555-0100') === '+14155550100' && normalisePhone('+44 7911 123456') === '+447911123456' && normalisePhone('+971 50 123 4567') === '+971501234567' && normalisePhone('+91 98765 43210') === '9876543210');
  ck('emails', isEmailOk('a@b.co') && !isEmailOk('a@b') && !isEmailOk('') && !isEmailOk('a b@c.com'));
  ck('codes are 6 digits', isOtp('123456') && !isOtp('12345') && !isOtp('12345a') && !isOtp(''));
  ck('the form says what is missing', validateForm({ name: '', phone: '9876543210', email: 'a@b.co' }) === 'Enter your name' && /mobile/.test(validateForm({ name: 'R', phone: '1', email: 'a@b.co' })) && /email/.test(validateForm({ name: 'R', phone: '9876543210', email: 'x' })) && validateForm({ name: 'R', phone: '9876543210', email: 'a@b.co' }) === null);

  ck('emails are stored one way', normaliseEmail(' R@X.com ') === 'r@x.com' && normaliseEmail('nope') === null && normaliseEmail('') === null);
  const base = { displayName: 'Ravi', phone: '9876543210', email: 'r@x.com', emailVerified: 'r@x.com' };
  ck('no name yet: the welcome screen comes first', needsVerification({ profile: {} }) === false);
  ck('an existing user with nothing verified must verify', needsVerification({ profile: { displayName: 'Ravi', phone: '9876543210', email: 'r@x.com' } }) === true);
  ck('verified email and a valid mobile: nothing to do', needsVerification({ profile: base }) === false);
  ck('the same email written in capitals is still verified', needsVerification({ profile: { ...base, email: ' R@X.COM ' } }) === false);
  ck('changing the email asks again', needsVerification({ profile: { ...base, email: 'new@x.com' } }) === true);
  ck('a missing or broken mobile asks again', needsVerification({ profile: { ...base, phone: '' } }) === true && needsVerification({ profile: { ...base, phone: '123' } }) === true);
  ck('a missing or broken email asks again', needsVerification({ profile: { ...base, email: '' } }) === true && needsVerification({ profile: { ...base, email: 'nope' } }) === true);

  ck('resend waits 30 seconds', resendIn(1000, 1000) === 30 && resendIn(1000, 21000) === 10 && resendIn(1000, 31000) === 0 && resendIn(0, 5) === 0);
  ck('formulas are neutralised', safeCell('=1+1') === "'=1+1" && safeCell('a'.repeat(300)).length === 120 && !/\n/.test(safeCell('a\nb')));

  const req = requestBody(' R@X.com ');
  ck('the code request carries only the email', req.action === 'requestOtp' && req.email === 'r@x.com' && Object.keys(req).sort().join() === 'action,email');
  const vb = verifyBody({ name: 'Ravi', phone: '98765 43210', email: 'R@X.com' }, ' 123456 ', { appVersion: '2.16.0', device: 'Samsung A', language: 'te' }, 'iid1');
  ck('nothing but account fields is sent', Object.keys(vb).sort().join() === 'action,appVersion,code,device,email,installId,language,msgKeyAware,name,phone' && vb.msgKeyAware === true);

  const prof = verifiedProfile({ displayName: 'x', bloodGroup: 'O+', allergies: 'nuts' }, { name: ' Ravi ', phone: '+91 98765 43210', email: ' R@X.com ' }, new Date(2026, 9, 8));
  ck('the profile keeps its other fields and stores the verified email', prof.displayName === 'Ravi' && prof.phone === '9876543210' && prof.emailVerified === 'r@x.com' && prof.email === 'r@x.com' && prof.bloodGroup === 'O+' && !!prof.emailVerifiedAt);
  ck('and then no more verification is needed', needsVerification({ profile: prof }) === false);
  ck('a refused app is a setup fault, a wrong code is not', isSetupFault('Unauthorised') && isSetupFault('Failed') && isSetupFault('The server answered 500') && !isSetupFault('Wrong code') && !isSetupFault('Too many codes'));
  ck('server words become plain words', /Too many/.test(friendlyError('Too many codes')) && /not right/.test(friendlyError('Wrong code')) && friendlyError('Other') === 'Other' && /wrong/i.test(friendlyError('')));
  const done = { profile: { displayName: 'Ravi', phone: '9876543210', email: 'r@x.com', emailVerified: 'r@x.com' } };
  ck('a verified person is never stopped, even with no cloud secret (updates and APK installs must not ask again)', showGate(done, { hasSecret: false }) === false && showGate(done) === false && showGate(done, { relink: false, hasSecret: false }) === false);
  ck('they are asked only when they choose to link the cloud backup, and only while they have no secret', showGate(done, { relink: true, hasSecret: false }) === true && showGate(done, { relink: true, hasSecret: true }) === false);
  ck('signing in comes first: an unverified person cannot use the app; before the welcome name nothing covers it', showGate({ profile: { displayName: 'Ravi', phone: '9876543210', email: 'r@x.com' } }) === true && showGate({ profile: {} }) === false);
  ck('a brief 404 / 429 / 5xx from Google is retried, a real answer is not', transientStatus(404) && transientStatus(429) && transientStatus(503) && !transientStatus(200) && !transientStatus(401) && !transientStatus(undefined));
  ck('only backup calls are retried (a sign-in email must never be sent twice)', !isBackupAction('backupPut') && isBackupAction('backupGet') && isBackupAction('backupList') && !isBackupAction('requestOtp') && !isBackupAction('verifyOtp'));
}

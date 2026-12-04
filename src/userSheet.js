import { USER_SHEET_URL } from './userSheetConfig';
import { requestBody, verifyBody } from './userSheetCore';

/** False until the owner has set the sheet URL: then no one is asked to verify. */
export const accountsEnabled = () => !!USER_SHEET_URL;

/** How long each kind of call may take. Google's script service can need 20-40 s to wake up after being idle, and an old cloud backup's part is megabytes. */
const timeoutFor = (action) => (action === 'backupGet' ? 180000 : action === 'backupList' ? 70000 : 45000);

async function postOnce(body) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutFor(body.action)) : null;
  try {
    const res = await fetch(USER_SHEET_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), signal: ctl?.signal });
    const j = await res.json().catch(() => null);
    if (!res.ok || !j) return { ok: false, status: res.status, error: res.status === 404 ? 'Google could not find the backup script (404). It was probably redeployed or the address changed; the app owner needs to redeploy it and check the script address. Trying again later can also work.' : `The server answered ${res.status} (${body.action || 'request'})` };
    return j.error ? { ok: false, error: j.error } : { ok: true, ...j };
  } catch (e) {
    const slow = !!ctl?.signal?.aborted;
    return { ok: false, offline: !slow, slow, error: slow ? 'The server is slow to answer (Google can take up to a minute when it has been idle). Try again.' : 'No internet connection. Connect and try again.' };
  } finally { if (timer) clearTimeout(timer); }
}

/** One request. A read (listing or opening a backup) that only timed out is tried once more: the first try usually wakes the server. */
export const isBackupAction = (a) => a === 'backupList' || a === 'backupGet';
/** Google's script address now and then answers 404 / 429 / 5xx for a moment (after a redeploy, or under load). Nothing was processed, so a backup call is simply sent again. */
export const transientStatus = (st) => st === 404 || st === 429 || (st >= 500 && st < 600);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function post(body) {
  let r = await postOnce(body);
  if (r.slow && (body.action === 'backupList' || body.action === 'backupGet')) return postOnce(body);
  for (const ms of [2500, 6000]) {
    if (r.ok || !isBackupAction(body.action) || !transientStatus(r.status)) break;
    await wait(ms);
    r = await postOnce(body);
  }
  return r;
}

export const requestOtp = (email) => post(requestBody(email));
export const verifyOtp = (form, code, env, installId) => post(verifyBody(form, code, env, installId));

import { unlockNote } from '../../src/vaultSafetyCore.js';
export async function run({ ck, section }) {
  section('unlock note');
  ck('opened says nothing', unlockNote({ ok: true }) === '');
  ck('no error still says something', unlockNote({ ok: false, cancelled: true }).length > 10);
  ck('closed prompt', /closed/.test(unlockNote({ ok: false, error: 'user_cancel' })));
  ck('unknown keeps the phone word', /weird_code/.test(unlockNote({ ok: false, error: 'weird_code' })));
  ck('no screen lock', /no screen lock/.test(unlockNote({ ok: false, error: 'not_enrolled' })));
  ck('wait is not a note', unlockNote({ ok: false, waitMs: 5000 }) === '');
}

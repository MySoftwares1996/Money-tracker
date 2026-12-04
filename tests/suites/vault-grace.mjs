import { vaultGraceMin, vaultGraceLabel, locksOnLeaving, locksOnReturn, VAULT_GRACE_OPTIONS, VAULT_GRACE_DEFAULT } from '../../src/vaultCore.js';

export async function run({ ck, section }) {
  section('Password Manager: time allowed away from the app');
  ck('the default is at once: the tool locks the moment you leave the app (a saved choice is kept)', VAULT_GRACE_DEFAULT === 0 && vaultGraceMin({}) === 0 && vaultGraceMin(undefined) === 0);
  ck('a saved choice is used, 0 included, and the old default of 2 minutes stays for whoever has it', vaultGraceMin({ vaultGraceMin: 0 }) === 0 && vaultGraceMin({ vaultGraceMin: 5 }) === 5 && vaultGraceMin({ vaultGraceMin: 2 }) === 2);
  ck('something that is not an option falls back to the default', vaultGraceMin({ vaultGraceMin: 7 }) === 0 && vaultGraceMin({ vaultGraceMin: 'x' }) === 0);
  ck('every option has a label', VAULT_GRACE_OPTIONS.every(([m]) => vaultGraceLabel(m).length > 0) && vaultGraceLabel(0) === 'Immediately' && vaultGraceLabel(5) === 'After 5 minutes');
  ck('"Immediately" locks as the app leaves; a time does not', locksOnLeaving(0) && !locksOnLeaving(2) && !locksOnLeaving(10));
  const now = Date.now();
  ck('back after 30 seconds with 2 minutes allowed: still open', !locksOnReturn(now - 30000, now, 2));
  ck('back after 2 minutes: locked', locksOnReturn(now - 120000, now, 2));
  ck('back after 4 minutes with 5 allowed: open; after 6: locked', !locksOnReturn(now - 240000, now, 5) && locksOnReturn(now - 360000, now, 5));
  ck('"Immediately" never waits for the return (it locked on leaving)', !locksOnReturn(now - 999999, now, 0));
  ck('no record of leaving means nothing to lock', !locksOnReturn(0, now, 2) && !locksOnReturn(undefined, now, 2));
}

import { normaliseAuto, backupDue, autoBackupName, namesToRemove, autoSummary, placeStatus, activePlaces, DEFAULT_AUTO, withPrevOk, FREQUENCIES, RETRY_MS } from '../../src/autoBackupCore.js';

export async function run({ ck, section }) {
  const DAY = 86400000;
  const on = (o = {}) => normaliseAuto({ autoV2: true, enabled: true, everyDays: 1, phone: { on: true, folderUri: 'content://x' }, ...o });
  const now = Date.parse('2026-05-10T10:00:00Z');

  section('Auto backup: settings made safe');
  ck('nothing stored gives the defaults', JSON.stringify(normaliseAuto(undefined)) === JSON.stringify(DEFAULT_AUTO));
  ck('rubbish values are repaired', normaliseAuto({ autoV2: true, enabled: 'yes', everyDays: 5, keep: 99 }).enabled === false && normaliseAuto({ autoV2: true, everyDays: 5 }).everyDays === 1 && normaliseAuto({ keep: 99 }).keep === 7);
  ck('five frequencies from daily to monthly', FREQUENCIES.length === 5 && FREQUENCIES[0].days === 1 && FREQUENCIES[4].days === 30);

  section('Auto backup: when it is due');
  ck('never run: due', backupDue(on(), now) === true);
  ck('off: never due', backupDue(on({ enabled: false }), now) === false);
  ck('on with no place chosen: never due', backupDue(normaliseAuto({ autoV2: true, enabled: true }), now) === false);
  ck('Drive needs a chosen folder to count', backupDue(normaliseAuto({ enabled: true, drive: { on: true } }), now) === false && backupDue(normaliseAuto({ enabled: true, drive: { on: true, folderUri: 'content://com.google.android.apps.docs.storage/tree/abc' } }), now) === true);
  ck('done this morning: not due', backupDue(on({ lastAt: new Date(now - 3600000).toISOString() }), now) === false);
  ck('daily is due again after 23 hours (an hour of slack)', backupDue(on({ lastAt: new Date(now - 23.5 * 3600000).toISOString() }), now) === true);
  ck('weekly is not due after 6 days, is after 7', backupDue(on({ everyDays: 7, lastAt: new Date(now - 6 * DAY).toISOString() }), now) === false && backupDue(on({ everyDays: 7, lastAt: new Date(now - 7 * DAY).toISOString() }), now) === true);
  const failed = on({ lastAt: new Date(now - 2 * DAY).toISOString(), lastTryAt: new Date(now - 3600000).toISOString() });
  ck('a failed try waits before the next', backupDue(failed, now) === false && backupDue(failed, now + RETRY_MS) === true);
  ck('a garbage date counts as never', backupDue(on({ lastAt: 'zzz' }), now) === true);
  ck('active places', activePlaces(on()).join() === 'phone' && activePlaces(normaliseAuto({ phone: { on: true } })).length === 0);

  section('Auto backup: files');
  ck('name is the phone\'s own date and time', autoBackupName(new Date(2026, 0, 5, 23, 59, 7)) === 'monthly-expenses-auto-2026-01-05-235907.json');
  const names = ['monthly-expenses-auto-2026-01-01.json', 'monthly-expenses-auto-2026-01-03.json', 'monthly-expenses-auto-2026-01-02.json', 'notes.txt', 'monthly-expenses-backup-2026-01-01.json'];
  ck('only the oldest automatic copies beyond keep are removed', namesToRemove(names, 2).join() === 'monthly-expenses-auto-2026-01-01.json');
  ck('other files are never touched; keep at least one', namesToRemove(['notes.txt'], 3).length === 0 && namesToRemove(names, 0).length === 2);

  section('Auto backup: wording');
  ck('summary', autoSummary(normaliseAuto({ autoV2: true })) === 'Off' && autoSummary(on({ drive: { on: true, folderUri: 'content://com.google.android.apps.docs.storage/tree/abc' } })) === 'every day · phone + Google Drive' && autoSummary(normaliseAuto({ autoV2: true, enabled: true })) === 'On, but no place chosen yet');
  ck('status lines', placeStatus(null) === 'Not run yet' && placeStatus({ ok: true, at: new Date(now).toISOString() }, now) === 'Saved just now' && placeStatus({ ok: false, at: new Date(now - 2 * DAY).toISOString(), error: 'No space' }, now) === 'Failed 2 days ago: No space');

  section('Auto backup: each place on its own');
  const split = on({ drive: { on: true, folderUri: 'content://com.google.android.apps.docs.storage/tree/abc' }, lastAt: new Date(now - 3600000).toISOString(), last: { phone: { ok: true, at: new Date(now - 3600000).toISOString() }, drive: { ok: false, at: new Date(now - 3600000).toISOString(), error: 'offline' } } });
  ck('a failed place is due again later even though the other saved', backupDue(split, now + RETRY_MS) === true);
  ck('...but not straight after the failed try', backupDue({ ...split, lastTryAt: new Date(now - 60000).toISOString() }, now) === false);
  ck('when both saved, nothing is due', backupDue({ ...split, last: { phone: split.last.phone, drive: { ok: true, at: new Date(now - 3600000).toISOString() } } }, now) === false);

  section('Auto backup: on by default, no cloud copy');
  const fresh = normaliseAuto({});
  ck('a new install has automatic backup on and daily', fresh.enabled === true && fresh.everyDays === 1 && DEFAULT_AUTO.enabled === true);
  ck('a choice saved before this (no autoV2) is switched on and made daily once', normaliseAuto({ enabled: false, everyDays: 30 }).enabled === true && normaliseAuto({ enabled: false, everyDays: 30 }).everyDays === 1);
  ck('after that it is the person\'s own choice', normaliseAuto({ autoV2: true, enabled: false, everyDays: 30 }).enabled === false && normaliseAuto({ autoV2: true, enabled: true, everyDays: 30 }).everyDays === 30);
  ck('there is no cloud copy to keep: no cloud settings are kept', !('cloud' in fresh) && !('cloud' in normaliseAuto({ cloud: { keep: 20 } })));

  section('Auto backup: a failure remembers the last good save');
  const good = { ok: true, at: '2026-10-23T10:00:00Z' };
  ck('a failed try keeps the time of the last good save before it', withPrevOk(good, { ok: false, at: '2026-10-25T10:00:00Z', error: 'x' }).prevOkAt === '2026-10-23T10:00:00Z');
  ck('a second failure keeps the same good time', withPrevOk(withPrevOk(good, { ok: false, at: 'b', error: 'x' }), { ok: false, at: 'c', error: 'y' }).prevOkAt === '2026-10-23T10:00:00Z');
  ck('a success is left as it is, and no earlier save means nothing remembered', withPrevOk(good, { ok: true, at: 'z' }).prevOkAt === undefined && withPrevOk(null, { ok: false, at: 'z' }).prevOkAt === undefined);
}

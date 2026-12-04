import AsyncStorage from '@react-native-async-storage/async-storage';
import { deepMerge, SLICES, coreOf, assemble, loadAll, KEY, DEFAULT_DB, fmtUnits, hasAnyData, writeStored, readStored, chunkPairs, CHUNK_CHARS, storedKeysOf } from '../../src/storeCore.js';

export async function run({ ck, section }) {
  const legacy = {
    ...DEFAULT_DB,
    expenses: { ...DEFAULT_DB.expenses, txns: [{ id: 'a' }, { id: 'b' }] },
    // The removed Attendance tool: an old install still carries its days, leave, salary and the office place.
    attendance: { shiftStart: '09:30', days: { '2026-09-19': { in: 'x' } }, leaves: { '2026-09-20': { type: 'CL' } }, salary: { amount: 40000 } },
    settings: { ...DEFAULT_DB.settings, office: { lat: 17.4, lng: 78.4, radius: 150, label: 'Office' } },
    steps: { ...DEFAULT_DB.steps, hourly: { '2026-09-19': { 9: 500 } } },
    tasks: [{ id: 'task1' }],
    taskTypes: ['Task'],
    epfo: { transactions: [{ id: 'e1' }] },
    // Removed tools: an old install still carries these.
    hydration: { log: { '2026-09-19': { total: 1500 } } },
    journal: { days: { '2026-09-19': { mood: 4, note: 'old entry' } } },
    workTracker: { ...DEFAULT_DB.workTracker, tasks: [{ id: 't1' }] },
    profile: { displayName: 'Tester', createdAt: null },
  };
  await AsyncStorage.setItem(KEY, JSON.stringify(legacy));
  await AsyncStorage.setItem('MPT_HYD_LOG_V1', JSON.stringify({ '2026-09-19': { total: 1500 } }));
  await AsyncStorage.setItem('MPT_ATT_DAYS_V1', JSON.stringify({ '2026-09-19': { in: 'x' } }));
  await AsyncStorage.setItem('MPT_PENDING_PUNCHES', JSON.stringify([{ type: 'in', at: '2026-09-19T09:00:00Z' }]));

  section('Storage: migration from the single-blob layout');
  const { core, slices, migrated } = await loadAll();
  ck('migration detected', migrated === true);
  const asm = assemble(core, slices);
  ck('transactions survive', asm.expenses.txns.length === 2);
  ck('the removed Attendance tool is dropped on load: days, leave, salary and the office place', !('attendance' in asm) && !('office' in asm.settings));
  ck('...with its own storage keys deleted', (await AsyncStorage.getItem('MPT_ATT_DAYS_V1')) == null && (await AsyncStorage.getItem('MPT_PENDING_PUNCHES')) == null);
  ck('...and it is no longer a slice', !SLICES.some((s) => s.key === 'MPT_ATT_DAYS_V1'));
  ck('step hours survive', asm.steps.hourly['2026-09-19'][9] === 500);
  ck('work tasks survive', asm.workTracker.tasks.length === 1);
  ck('EPFO survives (no longer a removed tool)', asm.epfo.transactions.length === 1 && asm.epfo.transactions[0].id === 'e1');
  ck('removed tools (Hydration, Journal) are dropped on load', !('hydration' in asm) && !('journal' in asm));
  ck('removed tool storage key deleted', (await AsyncStorage.getItem('MPT_HYD_LOG_V1')) == null);
  ck('core fields survive', asm.profile.displayName === 'Tester');

  section('Storage: core excludes the bulk');
  const core2 = coreOf(asm);
  ck('txns stripped from core', core2.expenses.txns.length === 0);
  ck('step hours stripped from core', Object.keys(core2.steps.hourly).length === 0);
  ck('settings still in core', !!core2.settings);
  ck('core smaller than full db', JSON.stringify(core2).length < JSON.stringify(asm).length);

  section('Storage: second load needs no migration');
  await AsyncStorage.multiSet([[KEY, JSON.stringify(core2)], ...SLICES.map((s) => [s.key, JSON.stringify(s.read(asm) ?? s.empty)])]);
  const second = await loadAll();
  ck('no re-migration', second.migrated === false);
  const asm2 = assemble(second.core, second.slices);
  ck('round trip identical', JSON.stringify(asm2.expenses.txns) === JSON.stringify(asm.expenses.txns));

  section('Storage: a damaged value does not wipe everything');
  await AsyncStorage.multiSet([[KEY, JSON.stringify(core2)], ...SLICES.map((s2) => [s2.key, JSON.stringify(s2.read(asm) ?? s2.empty)])]);
  await AsyncStorage.setItem('MPT_TXNS_V1', '{not json');
  const hurt = await loadAll();
  ck('loading still succeeds when one slice is damaged', hurt.core && hurt.slices['MPT_STEPS_HR_V1'] && !hurt.slices['MPT_TXNS_V1']);
  ck('the damaged text is handed back so it can be kept', hurt.corrupt['MPT_TXNS_V1'] === '{not json');
  await AsyncStorage.setItem(KEY, 'also {broken');
  const hurtCore = await loadAll();
  ck('a damaged core is reported, not thrown', hurtCore.core === null && hurtCore.corrupt[KEY] === 'also {broken');
  await AsyncStorage.multiSet([[KEY, JSON.stringify(core2)], ...SLICES.map((s2) => [s2.key, JSON.stringify(s2.read(asm) ?? s2.empty)])]);

  section('fmtUnits: a quantity is shown exactly, never forced to a fixed number of decimals');
  ck('an already-clean 2-decimal value is unchanged', fmtUnits(71.01) === '71.01');
  ck('a whole number shows no decimals at all', fmtUnits(10) === '10');
  ck('a 4-decimal quantity keeps all four digits, not rounded to 2', fmtUnits(12.3456) === '12.3456');
  ck('trailing zeros are trimmed, not padded on', fmtUnits(5.5) === '5.5' && fmtUnits(5.500000) === '5.5');
  ck('binary floating-point noise from summing rows is dropped, not shown as extra digits', fmtUnits(71.01 + 74.14) === '145.15');
  ck('null/undefined/non-numeric show a dash rather than crashing', fmtUnits(null) === '-' && fmtUnits(undefined) === '-' && fmtUnits(NaN) === '-');

  section('hasAnyData: whether the app holds anything worth backing up');
  ck('an empty, freshly-installed db has nothing', hasAnyData(DEFAULT_DB) === false);
  ck('one expense transaction counts', hasAnyData({ ...DEFAULT_DB, expenses: { ...DEFAULT_DB.expenses, txns: [{ id: 'a' }] } }));
  ck('Working Dashboard entries count as data worth backing up', hasAnyData({ ...DEFAULT_DB, workingDashboard: { ...DEFAULT_DB.workingDashboard, entries: [{ id: 'w1' }] } }));
  ck('attendance days no longer count: the tool is gone', hasAnyData({ ...DEFAULT_DB, attendance: { days: { '2026-09-19': {} } } }) === false);
  ck('one investment transaction counts', hasAnyData({ ...DEFAULT_DB, investments: { ...DEFAULT_DB.investments, txns: [{ id: 'i1' }] } }));
  ck('one EPFO transaction counts', hasAnyData({ ...DEFAULT_DB, epfo: { ...DEFAULT_DB.epfo, transactions: [{ id: 'e1' }] } }));
  ck('one health-records patient counts', hasAnyData({ ...DEFAULT_DB, healthRecords: { patients: [{ id: 'p1' }] } }));

}

export async function runExtra({ ck, section }) {
  section('Storage: a core that is valid JSON but not an object is treated as damaged');
  for (const raw of ['"just a string"', '42', '[1,2]']) {
    await AsyncStorage.setItem(KEY, raw);
    let res; let threw = null;
    try { res = await loadAll(); } catch (e) { threw = e; }
    ck(`core ${raw} loads without throwing and is kept aside`, !threw && res.core === null && res.corrupt[KEY] === raw, threw && threw.message);
  }
  await AsyncStorage.removeItem(KEY);

  section('Storage: a collection past Android\'s 2 MB read limit is stored in pieces');
  ck('a short value is stored as it is', chunkPairs('K', '[1]').length === 1);
  const txns = Array.from({ length: 9000 }, (_, i) => ({ id: `t${i}`, amount: i, party: `Payee number ${i} with a long enough name`, at: '2026-10-01T10:00:00.000Z', note: 'x'.repeat(60) }));
  const big = JSON.stringify(txns);
  await writeStored([[KEY, JSON.stringify({ profile: { displayName: 'A' } })], ['MPT_TXNS_V1', big]]);
  const keys = Object.keys((await AsyncStorage.getAllKeys()).reduce((o, k) => ({ ...o, [k]: 1 }), {}));
  const pieces = keys.filter((k) => k.startsWith('MPT_TXNS_V1__'));
  ck('it is split into pieces each under the limit', big.length > CHUNK_CHARS && pieces.length === Math.ceil(big.length / CHUNK_CHARS)
    && (await Promise.all(pieces.map((k) => AsyncStorage.getItem(k)))).every((v) => v.length <= CHUNK_CHARS));
  const back = await loadAll();
  ck('and loads back whole', Array.isArray(back.slices.MPT_TXNS_V1) && back.slices.MPT_TXNS_V1.length === 9000 && back.slices.MPT_TXNS_V1[8999].id === 't8999' && !Object.keys(back.corrupt).length);
  await writeStored([['MPT_TXNS_V1', JSON.stringify([...txns, { id: 'new' }])]]);
  const after = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('MPT_TXNS_V1__'));
  ck('a later save replaces the old pieces rather than piling up', after.length === pieces.length && !after.some((k) => pieces.includes(k)));
  ck('...and reads the new copy', (await loadAll()).slices.MPT_TXNS_V1.length === 9001);
  await Promise.all([writeStored([['MPT_TXNS_V1', big]]), writeStored([['MPT_TXNS_V1', JSON.stringify([...txns, { id: 'b' }])]])]);
  ck('two saves at once never remove each other\'s pieces', (await loadAll()).slices.MPT_TXNS_V1?.length === 9001);
  await writeStored([['MPT_TXNS_V1', '[]']]);
  ck('shrinking it back removes every piece', !(await AsyncStorage.getAllKeys()).some((k) => k.startsWith('MPT_TXNS_V1__')) && (await AsyncStorage.getItem('MPT_TXNS_V1')) === '[]');
  await writeStored([['MPT_TXNS_V1', big]]);
  const lost = (await AsyncStorage.getAllKeys()).find((k) => k.startsWith('MPT_TXNS_V1__'));
  await AsyncStorage.removeItem(lost);
  const broken = await loadAll();
  ck('a missing piece is kept aside as damaged, never read as empty', broken.corrupt.MPT_TXNS_V1 !== undefined && broken.slices.MPT_TXNS_V1 === undefined);
  ck('clearing a key also finds its pieces', (await storedKeysOf(['MPT_TXNS_V1'])).length > 1);
  ck('readStored passes short values through', (await readStored([KEY]))[0][1].includes('displayName'));
  await AsyncStorage.multiRemove(await storedKeysOf([KEY, ...SLICES.map((s) => s.key)]));

  section('Store: a saved null does not wipe a section');
  const merged = deepMerge({ expenses: { txns: [1] }, steps: { daily: {} }, meta: { lastBackupAt: 'x' }, a: null }, { expenses: null, steps: { daily: null }, meta: { lastBackupAt: null }, a: { b: 1 } });
  ck('an object section stays when the saved value is null', Array.isArray(merged.expenses.txns) && merged.expenses.txns.length === 1);
  ck('a plain value can still be set to null, and null can become an object', merged.meta.lastBackupAt === null && merged.a.b === 1 && typeof merged.steps.daily === 'object' && merged.steps.daily !== null);
}

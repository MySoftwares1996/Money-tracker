import { applyBackup, buildFullBackup, unpackBackup, normaliseBackupFile, BACKUP_SECTIONS } from '../../src/backup.js';

export async function run({ ck, section }) {
  const db = {
    steps: { daily: { '2026-09-19': 8800, '2026-09-20': 4100 }, goal: 8000 },
    expenses: { txns: [{ id: 'new1', amount: 99 }], categories: ['Food', 'Travel'] },
    investments: { txns: [{ id: 'i-new', amount: 5000 }] },
    tasks: [{ id: 't-new' }],
    taskTypes: ['Task'],
    epfo: { transactions: [{ transactionDate: '01-04-2026', wageMonth: 'Mar-2026', transactionType: 'CR', employeeContribution: 1800, employerContribution: 550, pensionFund: 1250 }], closingBalance: { employeeShare: 1, asOf: '01/04/2026' } },
  };
  const backup = { data: {
    steps: { daily: { '2026-09-17': 6000, '2026-09-19': 1 } },
    expenses: { txns: [{ id: 'old1', amount: 10 }, { id: 'new1', amount: 12345 }], categories: ['Food', 'Bills'] },
    investments: { txns: [{ id: 'i-old', amount: 100 }] },
    tasks: [{ id: 't-old' }],
    taskTypes: ['Event'],
    epfo: {
      transactions: [
        { transactionDate: '01-04-2026', wageMonth: 'Mar-2026', transactionType: 'CR', employeeContribution: 1800, employerContribution: 550, pensionFund: 1250 },
        { transactionDate: '01-05-2026', wageMonth: 'Apr-2026', transactionType: 'CR', employeeContribution: 1800, employerContribution: 550, pensionFund: 1250 },
      ],
      snapshots: [{ id: 's1' }],
    },
    // Removed tools, as found in a backup taken on an older version (Attendance: its days, leave and salary).
    attendance: { days: { '2026-09-17': { in: 'OLD' }, '2026-09-19': { in: 'STALE' } }, shiftStart: '09:30', leaves: { '2026-09-18': { type: 'CL' } }, salary: { amount: 40000 } },
    hydration: { log: { '2026-09-17': { total: 2000 } } },
    journal: { days: { '2026-09-17': { mood: 4, note: 'old entry' } } },
  } };

  section('Backup merge must not destroy current data');
  const m = applyBackup(db, backup, 'merge');
  ck('today kept', m.steps.daily['2026-09-20'] === 4100);
  ck('older day restored', m.steps.daily['2026-09-17'] === 6000);
  ck('current day wins over backup', m.steps.daily['2026-09-19'] === 8800);
  ck('the removed Attendance tool is not merged back from an old backup', !m.attendance);
  ck('txns merged by id', m.expenses.txns.length === 2);
  ck('existing txn not clobbered', m.expenses.txns.find((x) => x.id === 'new1').amount === 99);
  ck('investments merged', m.investments.txns.length === 2);
  ck('categories unioned', m.expenses.categories.includes('Bills') && m.expenses.categories.includes('Travel'));
  ck('config preserved', m.steps.goal === 8000);
  ck('EPFO ledger rows have no id of their own, but still dedupe by content (no longer a removed tool)', m.epfo.transactions.length === 2);
  ck('an EPFO row already on the phone is not duplicated', m.epfo.transactions.filter((x) => x.wageMonth === 'Mar-2026').length === 1);
  ck('a genuinely new EPFO row is added', m.epfo.transactions.some((x) => x.wageMonth === 'Apr-2026'));
  ck('EPFO snapshots (with ids) still merge by id', m.epfo.snapshots.length === 1);
  ck('the phone\'s own closing balance is not overwritten by a plain merge', m.epfo.closingBalance.employeeShare === 1);
  ck('removed tools (Hydration, Journal) are not merged back', !m.hydration && !m.journal);

  section('Backup replace still replaces');
  const r = applyBackup(db, backup, 'replace');
  ck('replace overwrites', r.steps.daily['2026-09-17'] === 6000 && r.steps.daily['2026-09-20'] === undefined);
  ck('EPFO is restored by replace too', r.epfo.transactions.length === 2);
  ck('removed tools are not restored by replace', !r.hydration && !r.journal);

  section('Single backup carries Health Records, Tasks, EPFO and their files');
  ck('health records are part of the app backup', BACKUP_SECTIONS.includes('healthRecords'));
  ck('EPFO is part of the app backup', BACKUP_SECTIONS.includes('epfo'));
  ck('removed tools (Hydration, Journal) are left out of the backup', !BACKUP_SECTIONS.includes('hydration') && !BACKUP_SECTIONS.includes('journal'));
  const files = { 'file:///hr/a.jpg': 'QUFB', 'file:///hr/b.pdf': 'QkJC' };
  const hrDb = {
    ...db,
    healthRecords: { patients: [{
      id: 'p1', name: 'Amma', doctors: [{
        id: 'd1', name: 'Dr. Rao',
        prescriptions: [{ id: 'rx1', title: 'Fever', attachments: [
          { id: 'a1', uri: 'file:///hr/a.jpg', name: 'a.jpg', kind: 'image' },
          { id: 'a2', uri: 'file:///hr/b.pdf', name: 'b.pdf', kind: 'pdf' },
          { id: 'gone', uri: 'file:///hr/missing.jpg', name: 'x.jpg', kind: 'image' },
        ] }],
        reports: [], vaccinations: [],
      }],
    }] },
  };
  const full = await buildFullBackup(hrDb, async (uri) => {
    if (!(uri in files)) throw new Error('missing');
    return files[uri];
  });
  const atts = full.data.healthRecords.patients[0].doctors[0].prescriptions[0].attachments;
  ck('attachment files embedded as base64', atts.length === 2 && atts[0].base64 === 'QUFB' && atts[1].base64 === 'QkJC');
  ck('file extension kept', atts[0].ext === 'jpg' && atts[1].ext === 'pdf');
  ck('a missing file is skipped, not fatal', !atts.some((a) => a.id === 'gone'));
  ck('local paths not exported', !atts.some((a) => a.uri));
  ck('the live db is not modified by export', hrDb.healthRecords.patients[0].doctors[0].prescriptions[0].attachments[0].uri === 'file:///hr/a.jpg');

  const written = [];
  const round = JSON.parse(JSON.stringify(full));
  const unpacked = await unpackBackup(round, async (b64, ext) => { written.push([b64, ext]); return `file:///new/${written.length}.${ext}`; });
  const ua = unpacked.data.healthRecords.patients[0].doctors[0].prescriptions[0].attachments;
  ck('restore writes every embedded file', written.length === 2 && written[1][1] === 'pdf');
  ck('restored attachments point at the new files', ua[0].uri === 'file:///new/1.jpg' && !ua[0].base64);
  ck('ids survive a round trip', ua[0].id === 'a1' && unpacked.data.healthRecords.patients[0].id === 'p1');

  section('Expense receipt photos ride along in the same single backup');
  const expFiles = { 'file:///rc/a.jpg': 'UkNB' };
  const expDb = {
    ...db,
    expenses: {
      ...db.expenses,
      txns: [
        { id: 'new1', amount: 99, attachments: [{ id: 'r1', uri: 'file:///rc/a.jpg', name: 'receipt.jpg', kind: 'image' }] },
      ],
    },
  };
  const expFull = await buildFullBackup(expDb, async (uri) => {
    if (!(uri in expFiles)) throw new Error('missing');
    return expFiles[uri];
  });
  const expAtts = expFull.data.expenses.txns[0].attachments;
  ck('a receipt photo is embedded as base64', expAtts.length === 1 && expAtts[0].base64 === 'UkNB');
  ck('local uri not exported', !expAtts[0].uri);
  ck('the live expense transaction is not modified by export', expDb.expenses.txns[0].attachments[0].uri === 'file:///rc/a.jpg');

  const expWritten = [];
  const expUnpacked = await unpackBackup(JSON.parse(JSON.stringify(expFull)), async (b64, ext) => {
    expWritten.push([b64, ext]);
    return `file:///new-receipts/${expWritten.length}.${ext}`;
  });
  ck('restore writes the receipt file back to local storage', expWritten.length === 1 && expWritten[0][1] === 'jpg');
  ck('restored transaction points at the new file', expUnpacked.data.expenses.txns[0].attachments[0].uri === 'file:///new-receipts/1.jpg');

  section('Health Records merge restore adds at every level');
  const phone = { healthRecords: { patients: [{
    id: 'p1', name: 'Amma (phone)', doctors: [{ id: 'd1', name: 'Dr. Rao', prescriptions: [{ id: 'rx1', title: 'Phone copy', attachments: [] }], reports: [], vaccinations: [] }],
  }] } };
  const incoming = { data: { healthRecords: { patients: [
    { id: 'p1', name: 'Amma (file)', doctors: [
      { id: 'd1', name: 'Dr. Rao', prescriptions: [{ id: 'rx1', title: 'File copy', attachments: [] }, { id: 'rx2', title: 'New Rx', attachments: [] }], reports: [{ id: 'rep1', title: 'CBC', attachments: [] }], vaccinations: [] },
      { id: 'd2', name: 'Dr. New', prescriptions: [], reports: [], vaccinations: [] },
    ] },
    { id: 'p2', name: 'Self', doctors: [] },
  ] } } };
  const hm = applyBackup(phone, incoming, 'merge').healthRecords.patients;
  const amma = hm.find((p) => p.id === 'p1');
  ck('new patient added', hm.length === 2 && hm.some((p) => p.id === 'p2'));
  ck('existing patient kept as on the phone', amma.name === 'Amma (phone)');
  ck('new doctor under an existing patient added', amma.doctors.length === 2);
  ck('new records under an existing doctor added', amma.doctors[0].prescriptions.length === 2 && amma.doctors[0].reports.length === 1);
  ck('same record: phone copy wins', amma.doctors[0].prescriptions.find((x) => x.id === 'rx1').title === 'Phone copy');

  section('Old separate Health Records backup file still restores');
  const legacy = normaliseBackupFile({ app: 'Monthly Expenses Health Records', exportedAt: 'x', patients: [{ id: 'p9', name: 'Old', doctors: [] }] });
  ck('legacy file becomes an app backup', legacy.data.healthRecords.patients[0].id === 'p9');
  let threw = false;
  try { normaliseBackupFile({ foo: 1 }); } catch { threw = true; }
  ck('an unrelated JSON file is rejected', threw);
}

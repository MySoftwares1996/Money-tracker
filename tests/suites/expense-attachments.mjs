import { allExpenseAttachments, packExpenseAttachments, unpackExpenseAttachments } from '../../src/expenseAttachments.js';

export async function run({ ck, section }) {
  section('Expense receipt attachments: flattening for pruning');
  const txns = [
    { id: 't1', attachments: [{ id: 'a1', uri: 'file:///x/a.jpg' }, { id: 'a2', uri: 'file:///x/b.pdf' }] },
    { id: 't2', attachments: [] },
    { id: 't3' }, // no attachments field at all
    { id: 't4', attachments: [{ id: 'a3', uri: 'file:///x/c.jpg' }] },
  ];
  const all = allExpenseAttachments(txns);
  ck('every attachment across every transaction is flattened', all.length === 3);
  ck('transactions with none at all are skipped without crashing', !all.some((a) => a.id === undefined));

  section('Expense receipt attachments: export embeds the file content');
  const files = { 'file:///x/a.jpg': 'QUFB', 'file:///x/b.pdf': 'QkJC' };
  const packed = await packExpenseAttachments(txns, async (uri) => {
    if (!(uri in files)) throw new Error('missing');
    return files[uri];
  });
  ck('a transaction with no attachments passes through unchanged', packed.find((x) => x.id === 't2').attachments.length === 0);
  ck('a transaction with no attachments field at all is untouched', packed.find((x) => x.id === 't3').attachments === undefined);
  const t1 = packed.find((x) => x.id === 't1').attachments;
  ck('attachment files embedded as base64', t1.length === 2 && t1[0].base64 === 'QUFB' && t1[1].base64 === 'QkJC');
  ck('file extension kept', t1[0].ext === 'jpg' && t1[1].ext === 'pdf');
  ck('local uris are not exported', !t1.some((a) => a.uri));
  const t4 = packed.find((x) => x.id === 't4').attachments;
  ck('a file missing on disk is skipped, not fatal to the whole backup', t4.length === 0);
  ck('the live transactions are not modified by export', txns.find((x) => x.id === 't1').attachments[0].uri === 'file:///x/a.jpg');

  section('Expense receipt attachments: restore writes files back to local storage');
  const written = [];
  const packedRoundTrip = JSON.parse(JSON.stringify(packed));
  const unpacked = await unpackExpenseAttachments(packedRoundTrip, async (b64, ext) => {
    written.push([b64, ext]);
    return `file:///new/${written.length}.${ext}`;
  });
  ck('restore writes every embedded file', written.length === 2 && written[1][1] === 'pdf');
  const ua = unpacked.find((x) => x.id === 't1').attachments;
  ck('restored attachments point at the new local files', ua[0].uri === 'file:///new/1.jpg' && !ua[0].base64);
  ck('ids survive the round trip', ua[0].id === 'a1' && ua[1].id === 'a2');
  ck('an already-local attachment (no base64) passes through unchanged', (await unpackExpenseAttachments(
    [{ id: 't5', attachments: [{ id: 'a5', uri: 'file:///already/local.jpg', kind: 'image' }] }],
    async () => { throw new Error('should not be called'); },
  )).find((x) => x.id === 't5').attachments[0].uri === 'file:///already/local.jpg');
}

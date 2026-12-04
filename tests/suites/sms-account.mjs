import fs from 'node:fs';
import { parseFinancialSms } from '../../src/sms.js';
import { prepareSmsRow } from '../../src/expenseSmart.js';
import { pickSmsAccount, bankKeyOf, learnAccount, cleanAccountMap } from '../../src/smsAccount.js';
import { capturedRows } from '../../src/smsCapture.js';
const src = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

const HDFC_MSG = 'Sent Rs.242.00 From HDFC Bank A/C *0985 To Southern Power Telangana On 05/11/26 Ref 312345678901 Not You? Call 18002586161';
const row = (body = HDFC_MSG, sender = 'AD-HDFCBK-S') => parseFinancialSms(body, sender, new Date(2026, 10, 5, 12));

export async function run({ ck, section }) {
  section('SMS: the Account is filled in from the message');
  const cash = { id: 'cash', name: 'Cash', kind: 'cash' };
  const hdfc = { id: 'hdfc', name: 'HDFC Bank AC', kind: 'bank' };
  const r = row();
  ck('the message parses: Sent Rs.242 from HDFC A/C *0985 to Southern Power Telangana', r.amount === 242 && r.accountLast4 === '0985' && /Southern Power/.test(r.party));
  ck('the bank is read from the sender id first, then the text', bankKeyOf('AD-HDFCBK-S', '') === 'hdfc' && bankKeyOf('', 'Rs 100 debited from Axis Bank A/c XX1234') === 'axis' && bankKeyOf('VM-RBLBNK', 'x') === 'rbl' && bankKeyOf('AD-KOTAKB', '') === 'kotak' && bankKeyOf('', 'no bank here') === '');

  // 2: bank name against the account names (the name has no digits)
  const one = pickSmsAccount(r, { accounts: [cash, hdfc, { id: 'sbi', name: 'SBI Savings', kind: 'bank' }] });
  ck('an account named "HDFC Bank AC" (no digits in the name) is picked for HDFC A/C *0985, not Cash', one.id === 'hdfc');
  const prepared = prepareSmsRow(r, { accounts: [cash, hdfc] });
  ck('prepareSmsRow (Paste a message and capture) sets that account on the row', prepared.account === 'hdfc' && !prepared.accountHint);

  // 1: digits
  const two = [cash, { id: 'hs', name: 'HDFC Savings', kind: 'bank', last4: '0985' }, { id: 'hsal', name: 'HDFC Salary', kind: 'bank', last4: '7741' }];
  ck('two HDFC accounts: the one whose saved digits match wins', pickSmsAccount(r, { accounts: two }).id === 'hs');

  // two HDFC accounts, no digits saved
  const noDigits = [cash, { id: 'a1', name: 'HDFC Savings', kind: 'bank' }, { id: 'a2', name: 'HDFC Salary', kind: 'bank' }];
  const tie = pickSmsAccount(r, { accounts: noDigits });
  ck('two HDFC accounts, nothing to tell them apart: no guess (left for the person, with a hint)', tie.id === null && tie.hint === 'HDFC');
  ck('...the most used one when one is clearly used more', pickSmsAccount(r, { accounts: noDigits, txns: [{ account: 'a2' }, { account: 'a2' }, { account: 'a1' }] }).id === 'a2');

  // 3: learning
  let map = learnAccount({}, r, 'a1');
  ck('learning: the account chosen for a bank and digits is remembered and used next time, even with two HDFC accounts', pickSmsAccount(r, { accounts: noDigits, accountMap: map }).id === 'a1' && Object.keys(map)[0] === 'hdfc|0985');
  ck('...a remembered account that was deleted is ignored', pickSmsAccount(r, { accounts: [cash, hdfc], accountMap: { 'hdfc|0985': 'gone' } }).id === 'hdfc');
  const many = {};
  for (let i = 0; i < 260; i += 1) many[`bank${i}|${String(1000 + i).slice(-4)}`] = `acc${i}`;
  ck('the map is cleaned and capped (junk dropped, at most 200, newest kept)', Object.keys(cleanAccountMap(many)).length === 200 && cleanAccountMap({ 'x': 5, 'ok|1234': 'a', __proto__: 'z' })['ok|1234'] === 'a' && Object.keys(cleanAccountMap('nope')).length === 0 && Object.keys(cleanAccountMap([1])).length === 0);

  // 5: no match never falls back to Cash
  const nothing = prepareSmsRow(r, { accounts: [cash, { id: 'sbi', name: 'SBI Savings', kind: 'bank' }] });
  ck('a message that names a bank no account carries is left without an account, with a hint (never Cash)', !nothing.account && nothing.accountHint === 'HDFC');

  // 4: a credit card message maps to the card's account
  const cardRow = parseFinancialSms('Spent Rs.1262.20 On PAY*BLINKIT With Axis Bank Credit Card XX9356 on 03-11-26. Avl Limit Rs.50000', 'AX-AXISBK', new Date(2026, 10, 3, 15));
  const accts = [cash, hdfc, { id: 'axis', name: 'Axis Bank NEO ••9356', kind: 'credit' }, { id: 'axisb', name: 'Axis Bank Savings', kind: 'bank' }];
  ck('a credit-card message goes to the card account by its digits, not to the same bank\'s savings account', pickSmsAccount(cardRow, { accounts: accts }).id === 'axis');
  const cardNoDigits = pickSmsAccount(cardRow, { accounts: [cash, { id: 'axc', name: 'Axis Credit Card', kind: 'credit card', card: 'c1' }, { id: 'axb', name: 'Axis Bank AC', kind: 'bank' }] });
  ck('...and by kind when the card account has no digits in its name', cardNoDigits.id === 'axc');

  ck('a credit-card message is never put on the same bank\'s plain bank account when no card account exists', pickSmsAccount(cardRow, { accounts: [cash, { id: 'axb', name: 'Axis Bank AC', kind: 'bank' }] }).id === null);

  // capture
  const plan = capturedRows([{ id: 'c1', sender: 'AD-HDFCBK-S', body: HDFC_MSG, receivedAt: new Date(2026, 10, 5, 12).getTime() }], [], { accounts: [cash, hdfc], now: new Date(2026, 10, 5, 13).getTime() });
  ck('capture fills the account too', plan.length === 1 && plan[0].account === 'hdfc');

  // wiring
  const a = src('src/screens/AddTransaction.js');
  ck('Add transaction asks instead of using the first account when the message names a bank no account matches, shows a hint, and remembers the choice', /seed\.accountHint/.test(a) && /Choose your \{bank\} account/.test(a) && /learnAccount\(/.test(a) && /smsAccountMap/.test(a));
  ck('Paste a message passes the learned map', /accountMap: data\.settings\?\.smsAccountMap/.test(src('src/screens/Expenses.js')));
}

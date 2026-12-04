import { bankMark } from '../../src/bankMarks.js';

export async function run({ ck, section }) {
  section('Bank marks');
  const is = (name, kind, text, emoji = '') => { const m = bankMark(name, kind); ck(`${name} -> ${text || emoji}`, m.text === text && m.emoji === emoji); };
  is('HDFC Bank AC', 'bank', 'HDFC'); is('ICICI Bank AC', 'bank', 'ICICI'); is('Axis Bank AC', 'bank', 'AXIS'); is('State Bank of India', 'bank', 'SBI');
  is('Yes Bank ••6909', 'credit card', 'YES'); is('RBL Bank ••9743', 'credit card', 'RBL'); is('Federal Bank Scapia ••96…', 'credit card', 'FED');
  is('SBI Card ••1880', 'credit card', 'SBI'); is('Axis Bank NEO ••9356', 'credit card', 'AXIS'); is('Axis bank Myzone 7937', 'credit card', 'AXIS'); is('HDFC Bank Card ••8691', 'credit card', 'HDFC');
  is('Cash', 'cash', '', '💵'); is('Milk & Water (to pay)', 'payable', '', '🥛'); is('Rent to pay', 'payable', '', '🧾'); is('My wallet', 'wallet', '', '👛');
  is('Some Co-op Bank', 'bank', 'S'); is('Visa card', 'credit card', '', '💳');
  for (const [n, id] of [['HDFC Bank AC', 'hdfc'], ['ICICI Bank AC', 'icici'], ['Axis Bank NEO ••9356', 'axis'], ['SBI Card ••1880', 'sbi'], ['Yes Bank ••6909', 'yes'], ['RBL Bank ••9743', 'rbl'], ['Federal Bank Scapia', 'fed']]) ck(`${n} has a drawn symbol (${id})`, bankMark(n).logo === id);
  ck('a bank without one has none', !bankMark('Some Co-op Bank').logo && !bankMark('Cash', 'cash').logo);
  ck('a known bank carries its colours', bankMark('HDFC Bank AC').bg === '#004C8F' && bankMark('HDFC Bank AC').fg === '#FFFFFF');
}

export async function runExtra({ ck, section }) {
  const { accountEmoji } = await import('../../src/bankMarks.js');
  section('Account symbols in plain lists');
  ck('a bank', accountEmoji('HDFC Bank AC', 'bank') === '🏦');
  ck('a card', accountEmoji('Yes Bank ••6909', 'credit card') === '💳');
  ck('cash, wallet, Milk & Water', accountEmoji('Cash', 'cash') === '💵' && accountEmoji('Wallet', 'wallet') === '👛' && accountEmoji('Milk & Water (to pay)', 'payable') === '🥛');
}


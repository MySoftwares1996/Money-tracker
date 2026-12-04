import { iconFor, withIcon } from '../../src/categoryIcons.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);   // (condition, message); the runner takes (name, condition)
  section('Symbols that fit the name');
  const is = (name, icon, kind) => ck(iconFor(name, kind) === icon, `${name} -> ${icon} (got ${iconFor(name, kind)})`);
  is('Bike Expenses', '🏍️');
  is('Oil', '🫒');
  is('Engine oil', '🛢️');
  is('Loans', '🤝');
  is('Needs', '🛒');
  is('Wants', '🎁');
  is('Savings', '💰');
  is('Salary', '💼');
  is('Office Reimbursements', '🧾');
  is('Car service', '🛢️');
  is('Rice and dal', '🍚');
  is('Doctor consultation', '🩺');
  is('Anthropic', '💻');
  is('UPI', '📲', 'mode'); is('Cash', '💵', 'mode'); is('Debit Card', '💳', 'mode'); is('Credit Card', '💳', 'mode');
  is('Bank Transfer', '🏦', 'mode'); is('Wallet', '👛', 'mode'); is('Bank', '🏦', 'mode');
  is('Regular', '🔁', 'tag'); is('Irregular', '🔀', 'tag'); is('card payment', '💳', 'tag'); is('delivery', '🚚', 'tag'); is('Office', '🏢', 'tag');
  ck(withIcon('🥛 Milk') === '🥛 Milk', 'a name that starts with a symbol keeps it');
  ck(iconFor('Zzz qqq') === '🏷️' && iconFor('Zzz', 'mode') === '💠', 'an unknown name gets a neutral symbol of its kind');
}

export async function runExtra({ ck, section }) {
  const { entrySymbol } = await import('../../src/categoryIcons.js');
  section('The row symbol is the sub-category\'s');
  const e = (over) => ({ type: 'spend', category: 'House Expenses', ...over });
  ck('sub-category first', entrySymbol(e({ sub: 'Bike Expenses' })) === '🏍️');
  ck('then the category', entrySymbol(e({ sub: undefined, category: 'Bills' })) === '🧾');
  ck('an unrecognised sub-category gives way to the category', entrySymbol(e({ sub: 'Shyaayan', category: 'Fuel' })) === '⛽');
  ck('a transfer keeps its arrow', entrySymbol({ type: 'transfer', category: 'Transfer' }) === '');
  ck('nothing to go on keeps the arrow', entrySymbol({ type: 'spend' }) === '');
  ck('income uses its category', entrySymbol({ type: 'income', category: 'Salary' }) === '💼');
}

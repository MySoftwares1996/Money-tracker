import { dateIn, bankOf } from '../../src/bankName.js';

export async function run({ ck, section }) {
  section('Bank messages: the date and the bank name');
  ck('dateIn reads the usual shapes', dateIn('15-Oct-2026')?.getDate() === 15 && dateIn('15/10/26')?.getMonth() === 9 && dateIn('Oct 15, 2026')?.getFullYear() === 2026 && dateIn('31 Feb 2026') === null);
  ck('a day with no year is the next such day', dateIn('3 Nov', new Date(2026, 9, 5))?.getFullYear() === 2026 && dateIn('3 Nov', new Date(2026, 9, 5))?.getMonth() === 10);
  ck('more banks are named, and an unknown bank is named from the message', bankOf('VM-HDFCBK', 'HDFC Bank Credit Card') === 'HDFC' && bankOf('BOIIND', 'Bank of India Credit Card xx7777') === 'Bank of India' && bankOf('VK-ZETABK', 'Your Zeta Bank Credit Card ending 4242') === 'Zeta');
}

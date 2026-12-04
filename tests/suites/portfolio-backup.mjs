import { packPortfolio, mergePortfolio, isInvestmentTrackerBackup, holdingCount } from '../../src/portfolioCore.js';
import { parseBackupText } from '../../src/jsonBackupCore.js';
import { buildFullBackup } from '../../src/backup.js';

export async function run({ ck, section }) {
  section('Investments portfolio inside the Money Hub backup');
  const mine = { version: 1, settings: { goldRate: 13000, silverRate: '', accounts: ['Cash'] },
    holdings: { stocks: [{ id: 'a', name: 'INFY', qty: 10, updatedAt: '2026-12-01T00:00:00Z' }, { id: 'b', name: 'ITC', qty: 5 }], mf: [], gold: [] },
    transactions: [{ id: 't1', type: 'buy' }] };
  const theirs = { version: 1, settings: { goldRate: 12000, silverRate: 170, accounts: ['Cash', 'Savings account'] },
    holdings: { stocks: [{ id: 'a', name: 'INFY', qty: 99, updatedAt: '2026-12-03T00:00:00Z' }, { id: 'c', name: 'HDFCBANK', qty: 7 }], mf: [{ id: 'm', scheme: 'Index' }], property: [{ id: 'p', name: 'Flat' }] },
    transactions: [{ id: 't1', type: 'buy' }, { id: 't2', type: 'sell' }] };

  ck('an empty portfolio is not put in a backup', packPortfolio({ version: 1, settings: {}, holdings: { stocks: [] }, transactions: [] }) === null && packPortfolio(null) === null);
  ck('a portfolio with holdings is kept whole', packPortfolio(mine).holdings.stocks.length === 2 && packPortfolio(mine).transactions.length === 1);

  const m = mergePortfolio(mine, theirs);
  ck('adding what is missing keeps every holding here and adds the backup\'s', m.holdings.stocks.map((x) => x.id).sort().join() === 'a,b,c' && m.holdings.mf.length === 1 && m.holdings.property.length === 1);
  ck('the newer edit of the same holding wins', m.holdings.stocks.find((x) => x.id === 'a').qty === 99);
  ck('a newer edit here is kept over an older backup', mergePortfolio(theirs, mine).holdings.stocks.find((x) => x.id === 'a').qty === 99);
  ck('transactions are added once', m.transactions.map((x) => x.id).sort().join() === 't1,t2');
  ck('rates typed here stay; an empty one takes the backup\'s', m.settings.goldRate === 13000 && m.settings.silverRate === 170);
  ck('accounts from both are kept once', m.settings.accounts.join() === 'Cash,Savings account');
  ck('nothing is deleted by adding', mine.holdings.stocks.length === 2 && Object.keys(m.holdings).includes('gold'));
  ck('with nothing here the backup comes in whole', mergePortfolio(null, theirs) === theirs && mergePortfolio(mine, null) === mine);

  const full = await buildFullBackup({ schema: 1, expenses: { txns: [] } }, async () => null, ['expenses'], { local: async () => ({ portfolio: packPortfolio(mine) }) });
  ck('a whole-app backup carries the portfolio in its local part', full.local && full.local.portfolio.holdings.stocks.length === 2);

  const old = JSON.stringify({ version: 1, settings: {}, holdings: { stocks: [{ id: 'a', name: 'X' }], mf: [{ id: 'b' }] }, transactions: [] });
  ck('an old Investment Tracker file is recognised, a Money Hub backup is not', isInvestmentTrackerBackup(JSON.parse(old)) && !isInvestmentTrackerBackup({ app: 'Monthly_Expenses', data: { expenses: {} } }));
  const p = parseBackupText(old);
  ck('Settings > Restore opens an old Investment Tracker file as a portfolio-only backup', !p.error && p.backup.portfolioOnly === true && holdingCount(p.backup.local.portfolio) === 2 && Object.keys(p.backup.data).length === 0);
  ck('a Money Hub backup still opens as before', !parseBackupText(JSON.stringify({ app: 'Monthly_Expenses', schema: 1, data: { expenses: { txns: [], accounts: [] } } })).error);
}

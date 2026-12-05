import { finalBack } from '../../src/shell/shellCore.js';
export async function run({ ck, section }) {
  section('Back: from any section to the Dashboard, then exit on a second press');
  for (const s of ['expenses', 'loans', 'investments', 'settings']) ck(`${s} goes to the Dashboard`, finalBack(s, true, 0, 10000).to === 'dashboard');
  ck('the Dashboard asks once', finalBack('dashboard', true, 0, 10000).note === true);
  ck('a second press within 2 s leaves', finalBack('dashboard', true, 9000, 10500).exit === true);
  ck('a third press after the wait asks again', finalBack('dashboard', true, 5000, 10000).note === true);
  ck('a screen on top keeps its own Back', finalBack('expenses', false, 0, 1).pass === true);
}

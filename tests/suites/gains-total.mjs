import { gainsTotal } from '../../src/investments/gainsTotal.js';
export async function run({ ck, section }) {
  section('Gains and losses total');
  const t = gainsTotal([{ profit: 1827, loss: 2039, gain: -213 }, { profit: 4755, loss: 4961, gain: -207 }]);
  ck('gains add up', t.profit === 6582);
  ck('losses add up', t.loss === 7000);
  ck('net adds up', t.gain === -420);
  ck('nothing gives zeros', gainsTotal([]).gain === 0);
}

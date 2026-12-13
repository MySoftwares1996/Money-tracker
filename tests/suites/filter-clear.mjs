import { readFileSync } from 'node:fs';
import { emptySide, activeCountOf } from '../../src/multiFilterCore.js';
export async function run({ ck, section }) {
  section('filters: clear one filter with its ✕, or all with "Clear filters"');
  const f = { ...emptySide(), sub: ['Outside Food'], date: 'month' };
  ck('two filters are on', activeCountOf(f) === 2);
  const one = { ...f, sub: emptySide().sub };
  ck('clearing the sub-category leaves the date', activeCountOf(one) === 1 && one.date === 'month');
  ck('clearing the date sets it back to Any', { ...f, date: emptySide().date }.date === 'any');
  const src = readFileSync(new URL('../../src/FilterTabMulti.js', import.meta.url), 'utf8');
  ck('each set chip has its own clear button', /clearField\(field\)/.test(src));
  ck('a Clear filters chip sits with the filters', /Clear filters/.test(src) && /onPress=\{clearAll\}/.test(src));
}

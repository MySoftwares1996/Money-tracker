import { readFileSync } from 'node:fs';
export async function run({ ck, section }) {
  section('audit three: the price refresh uses the phone\'s own date');
  const src = readFileSync(new URL('../../src/investments/refresh.js', import.meta.url), 'utf8');
  ck('no UTC date for "today"', !/toISOString\(\)\.slice\(0, 10\)/.test(src) && /isoDate\(new Date\(\)\)/.test(src));
  const { isoDate } = await import('../../src/investments/format.js');
  ck('1:00 am on 14 Dec is the 14th (UTC would say the 13th in India)', isoDate(new Date(2026, 11, 14, 1, 0)) === '2026-12-14');
}

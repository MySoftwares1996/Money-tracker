/**
 * Runs one or more suites on their own: `node tests/one.mjs suites/today.mjs suites/water.mjs`.
 * Same loader and helpers as `npm test`, for checking a piece of work without the whole run.
 */
import { register } from 'node:module';
register('./loader.mjs', import.meta.url);

let pass = 0, fail = 0;
const failures = [];
const ck = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; failures.push(name); console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
};
const section = (t) => console.log('\n' + t);

for (const s of process.argv.slice(2)) {
  const mod = await import(`./${s.replace(/^tests\//, '')}`);
  await mod.run({ ck, section });
  if (mod.runExtra) await mod.runExtra({ ck, section });
}
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log('Failed: ' + failures.join(', ')); process.exit(1); }

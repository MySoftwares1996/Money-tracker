/**
 * Runs one or more test suites: `node tests/run-one.mjs tests/suites/water.mjs [...]`.
 * For working on a single tool; `npm test` (tests/run.mjs) still runs everything.
 */
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
register('./loader.mjs', import.meta.url);

let pass = 0, fail = 0;
const failures = [];
const ck = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; failures.push(name); console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
};
const section = (t) => console.log('\n' + t);
for (const f of process.argv.slice(2)) {
  const mod = await import(pathToFileURL(path.resolve(f)).href);
  await mod.run({ ck, section });
  if (mod.runExtra) await mod.runExtra({ ck, section });
}
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log('Failed: ' + failures.join(', ')); process.exit(1); }

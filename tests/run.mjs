/**
 * Test runner. `npm test`
 * Runs every suite in tests/suites: SMS parsing, duplicate detection, budgets,
 * backups, the store, the Material 3 theme and the Expenses screens.
 */
import { register } from 'node:module';
import { readdirSync } from 'node:fs';
// The parent must be this module's URL as-is. Re-encoding it breaks any path
// containing a space, which this project's folder name has.
register('./loader.mjs', import.meta.url);

let pass = 0, fail = 0;
const failures = [];
export const ck = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; failures.push(name); console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
};
export const section = (t) => console.log('\n' + t);

// A fresh checkout has no node_modules; say so instead of throwing a stack.
try {
  await import('@babel/parser');
} catch {
  console.error('Dependencies are not installed yet. Run:\n\n  npm install\n');
  process.exit(2);
}

// Every suite in tests/suites, in name order.
const dir = new URL('./suites/', import.meta.url);
const suites = readdirSync(dir).filter((f) => f.endsWith('.mjs')).sort().map((f) => new URL(f, dir).href);
for (const s of suites) {
  const mod = await import(s);
  await mod.run({ ck, section });
  if (mod.runExtra) await mod.runExtra({ ck, section });
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log('Failed: ' + failures.join(', ')); process.exit(1); }

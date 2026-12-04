/**
 * The first-run checklist on Home: four small steps that make the app useful. Pure (no React), so it is tested.
 * It shows until every step is done or the owner closes it (settings.hideFirstRun).
 */
export const FIRST_STEPS = [
  { key: 'account', label: 'Add your bank or cash account' },
  { key: 'entry', label: 'Save your first spend' },
  { key: 'budget', label: 'Set this month’s budget' },
  { key: 'backup', label: 'Turn on backup' },
];

/** `facts`: { accounts: number, entries: number, hasBudget: boolean, backedUp: boolean }. Returns { steps, done, left, show }. */
export function firstRunView(facts, hidden = false) {
  const f = facts || {};
  const flags = { account: Number(f.accounts) > 0, entry: Number(f.entries) > 0, budget: !!f.hasBudget, backup: !!f.backedUp };
  const steps = FIRST_STEPS.map((s) => ({ ...s, done: flags[s.key] }));
  const done = steps.filter((s) => s.done).length;
  return { steps, done, left: steps.length - done, show: !hidden && done < steps.length };
}

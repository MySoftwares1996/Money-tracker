/**
 * Which Dashboard cards are shown and in what order (pure, tested), and the "Set up Money Hub" steps. The choice is kept in
 * settings.dashCards = { hidden: [key], order: [key] }; a card added later in the app appears at its default place.
 */
export const DASH_CARDS = [
  { key: 'shortcuts', label: 'Shortcuts' },
  { key: 'backup', label: 'Backup status' },
  { key: 'attention', label: 'Needs attention' },
  { key: 'week', label: 'Next 7 days' },
  { key: 'search', label: 'Search' },
  { key: 'spend', label: 'Spent this month' },
  { key: 'insights', label: 'This month vs last' },
  { key: 'due', label: 'Credit card bills due soon' },
  { key: 'loans', label: 'Loans' },
  { key: 'milk', label: 'Milk & Water' },
  { key: 'invest', label: 'Investments' },
];
const KEYS = DASH_CARDS.map((c) => c.key);

/** The cards in the saved order (unknown keys dropped, new cards after the saved ones) with `shown` for each. */
export function arrangeCards(layout) {
  const hidden = new Set(Array.isArray(layout && layout.hidden) ? layout.hidden : []);
  const saved = (Array.isArray(layout && layout.order) ? layout.order : []).filter((k, i, a) => KEYS.includes(k) && a.indexOf(k) === i);
  const order = [...saved, ...KEYS.filter((k) => !saved.includes(k))];
  return order.map((key) => ({ key, label: DASH_CARDS.find((c) => c.key === key).label, shown: !hidden.has(key) }));
}

/** The layout after moving `key` one place up (-1) or down (1). */
export function moveCard(layout, key, dir) {
  const order = arrangeCards(layout).map((c) => c.key);
  const i = order.indexOf(key); const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return { hidden: [...((layout && layout.hidden) || [])], order };
  [order[i], order[j]] = [order[j], order[i]];
  return { hidden: [...((layout && layout.hidden) || [])], order };
}

/** The layout after switching `key` on or off. */
export function toggleCard(layout, key) {
  const order = arrangeCards(layout).map((c) => c.key);
  const hidden = new Set((layout && layout.hidden) || []);
  if (hidden.has(key)) hidden.delete(key); else hidden.add(key);
  return { hidden: [...hidden].filter((k) => KEYS.includes(k)), order };
}

/**
 * The set-up steps: [{ key, title, sub, done, go }]. `facts` = { backupPlace (a place is chosen for backups), smsOn (message reading is allowed),
 * smsPossible (this build can read messages) }. The card-limit step is left out when there are no credit cards.
 */
export function setupSteps(data, facts = {}, now = new Date()) {
  const ex = (data && data.expenses) || {};
  const mk = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const cards = (ex.accounts || []).filter((a) => a && a.kind === 'credit card');
  const steps = [
    { key: 'data', title: 'Add your entries or restore a backup', sub: 'Expenses and investments', done: (ex.txns || []).length > 0, go: 'settings' },
    { key: 'backup', title: 'Choose where backups are saved', sub: 'So nothing is lost with the phone', done: !!facts.backupPlace, go: 'settings' },
    { key: 'budget', title: 'Set a monthly budget', sub: 'Shows the bar on the Dashboard', done: Number((ex.budgets || {})[mk]) > 0, go: 'expenses' },
  ];
  if (cards.length) steps.push({ key: 'limits', title: 'Add your credit card limits', sub: 'Shows how much of each limit is used', done: cards.every((a) => Number(a.creditLimit) > 0), go: 'expenses' });
  if (facts.smsPossible) steps.push({ key: 'sms', title: 'Allow bank message reading', sub: 'So payments appear on their own', done: !!facts.smsOn, go: 'settings' });
  return steps;
}

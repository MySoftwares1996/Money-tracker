/**
 * The "Jump to" sheet's switch: a long press on the small Dashboard icon of any section's bottom bar calls openJump(), and the shell
 * (MainTabs) opens the sheet with every section. No screen needs to know about the shell: it only calls openJump().
 */
let handler = null;
export function setJumpHandler(fn) { handler = fn; return () => { if (handler === fn) handler = null; }; }
export function openJump() { if (handler) handler(); }

/** The sections the sheet offers, in order, with the one you are in marked. */
export const JUMP_ITEMS = [
  { key: 'dashboard', label: 'Dashboard', icon: '🏠' },
  { key: 'expenses', label: 'Expenses', icon: '🧾' },
  { key: 'loans', label: 'Loans', icon: '🤝' },
  { key: 'investments', label: 'Investments', icon: '📈' },
  { key: 'cards', label: 'Cards', icon: '💳' },
  { key: 'settings', label: 'Settings', icon: '⚙️' },
];

/** The path shown in the strip at the top of a section: "Expenses › Insights" (Expenses knows its page), else just the section. */
export function sectionPath(section, page) {
  const name = (JUMP_ITEMS.find((x) => x.key === section) || { label: section }).label;
  return page && section === 'expenses' ? `${name} › ${page}` : name;
}

/** The page name Expenses reports for its tab key. */
export const EXPENSE_PAGE = { home: 'Home', dashboard: 'Overview', all: 'Transactions', manage: 'Accounts', insights: 'Insights' };

/** Open one category's sheet in Expenses from anywhere (the Dashboard's top categories): Expenses listens; a request made before it is ready waits. */
let categoryListener = null; let pendingCategory = null;
export function onCategoryRequest(fn) {
  categoryListener = fn;
  if (pendingCategory != null) { const c = pendingCategory; pendingCategory = null; fn(c); }
  return () => { if (categoryListener === fn) categoryListener = null; };
}
export function requestCategory(label) { if (categoryListener) categoryListener(label); else pendingCategory = label; }

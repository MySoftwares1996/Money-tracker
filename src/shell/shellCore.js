/** The app's six tabs and where Back goes from each (the pure part of MainTabs.js). */
export const MAIN_TABS = [
  { key: 'dashboard', label: 'Dashboard', icon: 'hub' },
  { key: 'expenses', label: 'Expenses', icon: 'register' },
  { key: 'loans', label: 'Loans', icon: 'person' },
  { key: 'investments', label: 'Investments', icon: 'trend' },
  { key: 'cards', label: 'Cards', icon: 'walletCard' },
  { key: 'settings', label: 'Settings', icon: 'config' },
];

/**
 * The tab a Back press goes to straight away: Loans and Settings return to the Dashboard. Expenses (its own Home / Transactions /
 * Accounts / Insights steps go first) and Investments (its own tabs and pages go first) pass Back on until they are at their first page.
 */
export const backSection = (section) => (section === 'loans' || section === 'settings' ? 'dashboard' : null);

/** At its first page, Expenses and Investments go back to the Dashboard; the Dashboard leaves the app. */
export const lastBackTo = (section) => (section === 'expenses' || section === 'investments' ? 'dashboard' : null);

/** The tab the app opens on: the Dashboard, unless a notification or link asked for an Expenses tab. */
export const startSection = (route) => (route && route.params && route.params.tab ? (route.params.tab === 'settings' ? 'settings' : 'expenses') : 'dashboard');

/**
 * Inside a section the five main tabs are hidden; the section's own bottom bar starts with this one small icon that returns to the
 * Dashboard, where the five main tabs are.
 */
export const DASHBOARD_TAB = { key: '__dashboard', label: 'Dashboard', icon: 'hub' };

/** A section's bar items with the way back to the Dashboard in front. */
export const withDashboardTab = (tabs) => [DASHBOARD_TAB, ...tabs];

/**
 * What the last Back handler does when no section or sheet took the press: { to: 'dashboard' } from any other section, a "press again" note on
 * the Dashboard the first time, and { exit: true } on a second press within 2 seconds. A screen on top (not focused) is left alone.
 */
export function finalBack(section, focused, lastAt, now) {
  if (!focused) return { pass: true };
  if (section !== 'dashboard') return { to: 'dashboard' };
  if (now - lastAt < 2000) return { exit: true };
  return { note: true };
}

/**
 * Who may use which tool. The app owner marks one person as an admin in the account sheet (the "Access" tab, Role =
 * admin). The admin chooses, person by person, which tools are switched off; everyone else simply does not see those
 * tools. A person with no row has every tool. Pure, so it is tested; src/accessStore.js talks to the sheet's script and
 * src/screens/AccessAdmin.js is the admin's screen.
 */
import { SECTIONS } from './dashboardLayout';

/** Screens nobody can switch off: the home screen and the ones needed to sign in, fix permissions or send a report. */
export const ALWAYS_OPEN = ['Dashboard', 'Settings', 'Onboarding', 'Permissions', 'ReportProblem', 'Brief', 'Access'];

/** Every tool the admin can switch off: [{ key, icon, label, group }]. */
export const blockableTools = () => SECTIONS.flatMap((s) => s.items.filter((i) => !ALWAYS_OPEN.includes(i.key)).map((i) => ({ key: i.key, icon: i.icon, label: i.label, group: s.title })));
const known = () => new Set(blockableTools().map((t) => t.key));

/** A clean list of switched-off tool keys: only real tools, no repeats. */
export function cleanBlocked(list) {
  const ok = known(), out = [];
  for (const k of Array.isArray(list) ? list : String(list || '').split(',')) {
    const key = String(k).trim();
    if (ok.has(key) && !out.includes(key)) out.push(key);
  }
  return out;
}

export const isBlocked = (key, blocked) => (blocked || []).includes(key);
export const toggleBlocked = (blocked, key) => cleanBlocked(isBlocked(key, blocked) ? blocked.filter((k) => k !== key) : [...(blocked || []), key]);

/** The home sections without the switched-off tools (a group left empty is dropped). */
export const visibleSections = (sections, blocked) => (blocked && blocked.length
  ? sections.map((s) => ({ ...s, items: s.items.filter((i) => !blocked.includes(i.key)) })).filter((s) => s.items.length)
  : sections);

/** The server's answer for the signed-in person: { role, blocked }, safe whatever it holds (an older script's `safety` is ignored). */
export const parseAccess = (r) => ({ role: r && r.role === 'admin' ? 'admin' : 'user', blocked: cleanBlocked(r && r.blocked) });

/** The admin's list of people: [{ email, name, blocked }], by name. */
export function parseUsers(r) {
  const rows = Array.isArray(r && r.users) ? r.users : [];
  return rows.filter((u) => u && u.email).map((u) => ({ email: String(u.email).toLowerCase(), name: String(u.name || '').slice(0, 60), blocked: cleanBlocked(u.blocked), own: u.own === true }))
    .sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
}

/** The default for people with no row of their own, from the admin list answer: a clean list of tool keys. */
export const parseDefaults = (r) => cleanBlocked(r && r.defaults);

/** How a person's switches read in one line. */
export const accessSummary = (blocked) => (blocked && blocked.length ? `${blocked.length} tool${blocked.length === 1 ? '' : 's'} off` : 'All tools on');

/* The signed-in person's own state, kept here so plain (non-React) code such as the home layouts can read it. */
let state = { role: 'user', blocked: [] };
const listeners = new Set();
export const getAccess = () => state;
/** Tools hidden from this person: what the admin switched off. */
export const getBlocked = () => state.blocked;
export function setAccess(next) {
  const n = parseAccess(next);
  if (n.role === state.role && n.blocked.join() === state.blocked.join()) return false;
  state = n;
  listeners.forEach((f) => f(state));
  return true;
}
export function subscribeAccess(f) { listeners.add(f); return () => listeners.delete(f); }

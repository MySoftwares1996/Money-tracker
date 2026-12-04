/**
 * "Silent today" for one tool: its alarms and reminders do not ring for the rest of the day, and come back by themselves
 * tomorrow. Pure, so it is tested. The setting is a map { tool: 'YYYY-MM-DD' } (the day that is silent, by the phone's
 * clock); silentToday.js keeps it on the phone and the booking helpers (tracker.js, notify.js) leave out
 * anything due on that day. A tool is known by its alarm id or its notification kind.
 */
export const SILENT_TOOLS = ['water', 'medicines', 'walk', 'alarms', 'notes'];

const pad = (n) => String(n).padStart(2, '0');
/** The phone's calendar day of a time: 'YYYY-MM-DD'. */
export const dayOf = (at) => { const d = new Date(at); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/** Which tool a full-screen alarm belongs to, from its id; null for one that is never silenced (timers, unknown). */
export function toolOfAlarmId(id) {
  const s = String(id || '');
  if (s.startsWith('walk:')) return 'walk';
  if (s.startsWith('note:')) return 'notes';
  if (s.startsWith('alarm:med-water-')) return 'water';
  if (s.startsWith('alarm:med-timer-')) return null;
  if (s.startsWith('alarm:med-')) return 'medicines';
  if (s.startsWith('alarm:')) return 'alarms';
  return null;
}

const KIND_TOOL = { 'water-reminder': 'water', 'medicine-reminder': 'medicines', walk: 'walk', 'alarm-clock': 'alarms', bedtime: 'alarms', 'note-reminder': 'notes' };
/** Which tool a notification belongs to, from its data.kind; null for one that is never silenced. */
export const toolOfKind = (kind) => KIND_TOOL[String(kind || '')] || null;

/** The map as stored, tidied: only known tools, only well-formed days. */
export function silentMapOf(raw) {
  const out = {};
  if (raw && typeof raw === 'object') for (const t of SILENT_TOOLS) if (/^\d{4}-\d{2}-\d{2}$/.test(String(raw[t] || ''))) out[t] = raw[t];
  return out;
}

/** True when `tool` is silent on the day of `at`. */
export const isSilentAt = (map, tool, at) => !!tool && silentMapOf(map)[tool] === dayOf(at);

/** True when `tool` is silent today. */
export const isSilentToday = (map, tool, now = new Date()) => isSilentAt(map, tool, now);

/** The map with `tool` silent today (on) or not (off); days that have passed are dropped. */
export function withSilentToday(map, tool, on, now = new Date()) {
  const today = dayOf(now);
  const out = {};
  for (const [t, d] of Object.entries(silentMapOf(map))) if (d >= today && t !== tool) out[t] = d;
  if (on && SILENT_TOOLS.includes(tool)) out[tool] = today;
  return out;
}

/** The first moment of the next day after `now` (when a silent day ends). */
export const endOfDay = (now = new Date()) => { const d = new Date(now); d.setHours(24, 0, 0, 0); return d; };

/**
 * Vehicles: a fuel and service log per car or bike - mileage (km per litre), running cost per km, this month's
 * spend, and when the next service is due (by km and by date). Pure, so it is tested; screens/Vehicles.js draws
 * it and vehicleNotify.js books the service reminders.
 *
 * data.vehicles = {
 *   items:    [{ id, name, number, kind: 'car'|'bike'|'scooter'|'other', fuelType, serviceEveryKm, serviceEveryMonths, active }],
 *   fuel:     [{ id, vehicleId, at, odometer, litres, amount, full, station, txnId, price (₹ a litre), litresAuto (worked out from amount ÷ price) }],
 *   services: [{ id, vehicleId, at, odometer, work, garage, amount, nextDueKm, nextDueAt, txnId }],
 * }
 *
 * A fill-up or service can also be saved to Daily Expenses: addFuel / addService hand back a spend row for
 * data.expenses.txns (category 'Fuel' or 'Vehicle', tagged 'vehicle' and the registration number), and keep
 * its id in `txnId` so the two stay linked.
 */
export const KINDS = [
  { key: 'car', label: 'Car', icon: '🚗' },
  { key: 'bike', label: 'Bike', icon: '🏍️' },
  { key: 'scooter', label: 'Scooter', icon: '🛵' },
  { key: 'other', label: 'Other', icon: '🚙' },
];
export const FUEL_TYPES = ['Petrol', 'Diesel', 'CNG', 'Electric', 'Other'];
export const FUEL_CATEGORY = 'Fuel';
export const SERVICE_CATEGORY = 'Vehicle';
const VEHICLE_TAG = 'vehicle';
const SOON_KM = 500;               // a service this close (in km) is "due soon"
export const SOON_DAYS = 14;              // ...or this close in days
export const REMIND_DAYS = [7, 0];        // service reminders: a week before, and on the day
export const REMIND_HOUR = 9;

export const EMPTY = { items: [], fuel: [], services: [] };
const DAY = 86400000;

export const newId = (prefix = 'v') => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * Entries saved by very old versions may have no id. They get one made from what they hold (vehicle, date,
 * odometer), so it is the same on every read and an edit or delete finds the same entry; a repeat gets a suffix.
 */
function withIds(list, prefix) {
  if (!Array.isArray(list)) return [];
  if (list.every((x) => x && x.id)) return list;
  const used = new Set(list.filter((x) => x && x.id).map((x) => x.id));
  return list.filter(Boolean).map((x) => {
    if (x.id) return x;
    const base = `${prefix}-${x.vehicleId || ''}-${String(x.at || '').replace(/[^0-9]/g, '')}-${x.odometer ?? ''}`;
    let id = base; let n = 2;
    while (used.has(id)) id = `${base}-${n++}`;
    used.add(id);
    return { ...x, id };
  });
}

/** data.vehicles with every list present (it is undefined until the first vehicle is added) and every entry with an id. */
export const normalize = (v) => {
  const s = { items: [], fuel: [], services: [], ...(v || {}) };
  return { ...s, fuel: withIds(s.fuel, 'f'), services: withIds(s.services, 's') };
};

export const kindOf = (key) => KINDS.find((k) => k.key === key) || KINDS[KINDS.length - 1];

const num = (v) => { if (v == null || String(v).trim() === '') return NaN; const n = Number(String(v).replace(/[,₹\s]/g, '')); return Number.isFinite(n) ? n : NaN; };
const ms = (v) => { if (v == null || v === '') return NaN; const t = new Date(v).getTime(); return Number.isFinite(t) ? t : NaN; };
const startOfDay = (v) => { const d = new Date(v); d.setHours(0, 0, 0, 0); return d.getTime(); };
const pad = (n) => String(n).padStart(2, '0');
const monthOf = (v) => { const d = new Date(v); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const round = (n, p = 2) => Math.round(n * 10 ** p) / 10 ** p;
/** `at` plus a number of calendar months, kept on the same day (or the month's last day, for the 31st). */
export function addMonths(at, months) {
  const d = new Date(at);
  const day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return d;
}

const forVehicle = (list = [], vehicleId) => list.filter((x) => !vehicleId || x.vehicleId === vehicleId);
/** By odometer, then by date: the order the vehicle actually lived them. */
const byOdo = (a, b) => (num(a.odometer) - num(b.odometer)) || (ms(a.at) - ms(b.at));
const byDate = (a, b) => (ms(a.at) - ms(b.at)) || (num(a.odometer) - num(b.odometer));

/* ---------- vehicles ---------- */

/** A cleaned vehicle, or an error. Pass `id` to keep an existing vehicle's id when editing it. */
export function makeVehicle({ id, name, number, kind, fuelType, serviceEveryKm, serviceEveryMonths, active } = {}) {
  const n = String(name || '').trim();
  if (!n) return { error: 'Give the vehicle a name, for example "Swift" or "Activa".' };
  if (n.length > 40) return { error: 'Keep the name under 40 letters.' };
  const everyKm = serviceEveryKm === '' || serviceEveryKm == null ? 0 : num(serviceEveryKm);
  const everyMonths = serviceEveryMonths === '' || serviceEveryMonths == null ? 0 : num(serviceEveryMonths);
  if (!(everyKm >= 0) || !(everyMonths >= 0)) return { error: 'The service interval must be a number.' };
  return {
    vehicle: {
      id: id || newId('v'),
      name: n,
      number: String(number || '').trim().toUpperCase().replace(/\s+/g, ' '),
      kind: KINDS.some((k) => k.key === kind) ? kind : 'car',
      fuelType: FUEL_TYPES.includes(fuelType) ? fuelType : 'Petrol',
      serviceEveryKm: Math.round(everyKm),
      serviceEveryMonths: Math.round(everyMonths),
      active: active !== false,
    },
  };
}

/** The state with the vehicle added, or replaced when one with its id is already there. */
export function saveVehicle(state, vehicle) {
  const s = normalize(state);
  const has = s.items.some((v) => v.id === vehicle.id);
  return { ...s, items: has ? s.items.map((v) => (v.id === vehicle.id ? vehicle : v)) : [...s.items, vehicle] };
}

/** The state without the vehicle and its logs, plus the Daily Expenses ids its logs were linked to. */
export function removeVehicle(state, vehicleId) {
  const s = normalize(state);
  const txnIds = [...s.fuel, ...s.services].filter((x) => x.vehicleId === vehicleId && x.txnId).map((x) => x.txnId);
  return {
    state: { ...s, items: s.items.filter((v) => v.id !== vehicleId), fuel: s.fuel.filter((x) => x.vehicleId !== vehicleId), services: s.services.filter((x) => x.vehicleId !== vehicleId) },
    txnIds,
  };
}

/** The highest odometer reading logged for the vehicle (fuel or service), or 0. */
export function latestOdometer(state, vehicleId) {
  const s = normalize(state);
  return [...forVehicle(s.fuel, vehicleId), ...forVehicle(s.services, vehicleId)]
    .map((x) => num(x.odometer)).filter((n) => n >= 0).reduce((a, b) => Math.max(a, b), 0);
}

/**
 * An odometer reading that goes backwards against the log - lower than an entry dated before it, or higher than
 * one dated after it - is almost always a typo. Returns the problem as text, or null.
 */
export function odometerProblem(state, vehicleId, at, odometer, ignoreId) {
  const s = normalize(state);
  const t = ms(at), o = num(odometer);
  const others = [...forVehicle(s.fuel, vehicleId), ...forVehicle(s.services, vehicleId)].filter((x) => x.id !== ignoreId);
  const before = others.filter((x) => ms(x.at) <= t).map((x) => num(x.odometer)).reduce((a, b) => Math.max(a, b), -Infinity);
  if (before > o) return `The odometer read ${before.toLocaleString('en-IN')} km on an earlier entry - this one cannot be lower.`;
  const after = others.filter((x) => ms(x.at) > t).map((x) => num(x.odometer)).reduce((a, b) => Math.min(a, b), Infinity);
  if (after < o) return `A later entry reads ${after.toLocaleString('en-IN')} km - this one cannot be higher.`;
  return null;
}

/* ---------- the Daily Expenses row ---------- */

function expenseRow(vehicle, { at, amount, party, category, note, mode, account }) {
  return {
    id: newId('t'),
    type: 'spend',
    amount: round(amount),
    party: party || (category === FUEL_CATEGORY ? 'Fuel' : 'Vehicle service'),
    category,
    main: 'Needs',
    sub: null,
    tags: [VEHICLE_TAG, vehicle.number].filter(Boolean),
    at: new Date(at).toISOString(),
    mode: mode || 'Cash',
    account: account || null,
    isExpense: true,
    repeats: false,
    note,
    attachments: [],
    source: 'vehicle',
    needsReview: false,
  };
}

const vehicleIn = (s, vehicleId) => s.items.find((v) => v.id === vehicleId);

/* ---------- fuel ---------- */

/**
 * Logs a fill-up. Returns { state, entry, txn } - txn is the Daily Expenses spend row when `toExpenses` and an
 * amount was paid, else null - or { error }.
 */
export function addFuel(state, { vehicleId, at, odometer, litres, amount, full = true, station, price, litresAuto } = {}, { toExpenses = true, mode, account } = {}) {
  const s = normalize(state);
  const vehicle = vehicleIn(s, vehicleId);
  if (!vehicle) return { error: 'Pick a vehicle first.' };
  const when = ms(at ?? Date.now());
  if (!Number.isFinite(when)) return { error: 'Pick the date of the fill-up.' };
  const a = amount === '' || amount == null ? 0 : num(amount);
  // Litres left empty with an amount and a price a litre: worked out (amount ÷ price), as the pump does.
  const p = num(price);
  const auto = !(num(litres) > 0) && a > 0 && p > 0 ? true : !!litresAuto && a > 0 && p > 0;
  const o = num(odometer), l = auto ? round(a / p, 3) : num(litres);
  if (!(o >= 0)) return { error: 'Enter the odometer reading in km.' };
  if (!(l > 0)) return { error: 'Enter how many litres went in, or the amount and the price a litre.' };
  if (!(a >= 0)) return { error: 'The amount must be a number.' };
  const odoErr = odometerProblem(s, vehicleId, when, o);
  if (odoErr) return { error: odoErr };
  const st = String(station || '').trim();
  const txn = toExpenses && a > 0
    ? expenseRow(vehicle, { at: when, amount: a, party: st, category: FUEL_CATEGORY, mode, account, note: `${vehicle.name}: ${round(l)} L at ${o.toLocaleString('en-IN')} km` })
    : null;
  const entry = {
    id: newId('f'), vehicleId, at: new Date(when).toISOString(), odometer: o, litres: round(l, 3), amount: round(a), full: full !== false, station: st, txnId: txn?.id || null,
    ...(p > 0 ? { price: round(p) } : a > 0 ? { price: round(a / l) } : {}), ...(auto ? { litresAuto: true } : {}),
  };
  return { state: { ...s, fuel: [...s.fuel, entry].sort(byDate) }, entry, txn };
}

/** The price a litre of the last fill-up of this vehicle that had one (to fill in the next), or null. */
export function lastFuelPrice(state, vehicleId) {
  const s = normalize(state);
  const last = [...s.fuel].filter((f) => f.vehicleId === vehicleId).sort((x, y) => (x.at < y.at ? 1 : -1))
    .find((f) => Number(f.price) > 0 || (Number(f.amount) > 0 && Number(f.litres) > 0));
  if (!last) return null;
  return round(Number(last.price) > 0 ? Number(last.price) : Number(last.amount) / Number(last.litres));
}

/**
 * A fuel or service entry after its Daily Expenses entry was edited there: the amount and the date follow, and litres worked out
 * from the price follow the new amount (litres typed by hand stay; the price a litre then follows). Same entry when nothing changed.
 */
export function followExpense(entry, txn) {
  if (!entry || !txn) return entry;
  const amount = round(Number(txn.amount) || 0);
  const at = txn.at && Number.isFinite(Date.parse(txn.at)) ? new Date(txn.at).toISOString() : entry.at;
  if (Math.abs(amount - (Number(entry.amount) || 0)) < 0.005 && at === entry.at) return entry;
  const next = { ...entry, amount, at };
  if ('litres' in entry && amount > 0) {
    if (entry.litresAuto && Number(entry.price) > 0) next.litres = round(amount / Number(entry.price), 3);
    else if (Number(entry.litres) > 0) next.price = round(amount / Number(entry.litres));
  }
  return next;
}

/* ---------- services ---------- */

/**
 * Logs a service. The next due km and date default to the vehicle's interval from this service. Returns
 * { state, entry, txn } or { error }.
 */
export function addService(state, { vehicleId, at, odometer, work, garage, amount, nextDueKm, nextDueAt } = {}, { toExpenses = true, mode, account } = {}) {
  const s = normalize(state);
  const vehicle = vehicleIn(s, vehicleId);
  if (!vehicle) return { error: 'Pick a vehicle first.' };
  const when = ms(at ?? Date.now());
  if (!Number.isFinite(when)) return { error: 'Pick the date of the service.' };
  const o = num(odometer), a = amount === '' || amount == null ? 0 : num(amount);
  if (!(o >= 0)) return { error: 'Enter the odometer reading in km.' };
  if (!(a >= 0)) return { error: 'The amount must be a number.' };
  const odoErr = odometerProblem(s, vehicleId, when, o);
  if (odoErr) return { error: odoErr };
  let dueKm = nextDueKm === '' || nextDueKm == null ? NaN : num(nextDueKm);
  if (!Number.isFinite(dueKm) && vehicle.serviceEveryKm > 0) dueKm = o + vehicle.serviceEveryKm;
  if (Number.isFinite(dueKm) && dueKm <= o) return { error: 'The next service km must be more than today\'s reading.' };
  let dueAt = ms(nextDueAt);
  if (!Number.isFinite(dueAt) && vehicle.serviceEveryMonths > 0) dueAt = addMonths(when, vehicle.serviceEveryMonths).getTime();
  if (Number.isFinite(dueAt) && startOfDay(dueAt) <= startOfDay(when)) return { error: 'The next service date must be after this service.' };
  const w = String(work || '').trim() || 'General service';
  const g = String(garage || '').trim();
  const txn = toExpenses && a > 0
    ? expenseRow(vehicle, { at: when, amount: a, party: g || 'Vehicle service', category: SERVICE_CATEGORY, mode, account, note: `${vehicle.name}: ${w} at ${o.toLocaleString('en-IN')} km` })
    : null;
  const entry = {
    id: newId('s'), vehicleId, at: new Date(when).toISOString(), odometer: o, work: w, garage: g, amount: round(a),
    nextDueKm: Number.isFinite(dueKm) ? Math.round(dueKm) : null,
    nextDueAt: Number.isFinite(dueAt) ? new Date(dueAt).toISOString() : null,
    txnId: txn?.id || null,
  };
  return { state: { ...s, services: [...s.services, entry].sort(byDate) }, entry, txn };
}

/** The state without one fuel or service entry, plus the Daily Expenses id it was linked to (or null). */
export function removeEntry(state, list, id) {
  const s = normalize(state);
  const key = list === 'services' ? 'services' : 'fuel';
  const gone = s[key].find((x) => x.id === id);
  return { state: { ...s, [key]: s[key].filter((x) => x.id !== id) }, txnId: gone?.txnId || null };
}

/**
 * Edits a saved fuel or service entry: the same checks as adding one, and the entry keeps its id and its link to
 * Daily Expenses. Returns { state, entry, txn, txnPatch } - txn is a new expense row (only when the entry had none
 * and `toExpenses` asks for one), txnPatch { id, amount, at } updates the linked row - or { error }.
 */
export function updateEntry(state, list, id, draft = {}, { toExpenses = false, mode, account } = {}) {
  const s = normalize(state);
  const key = list === 'services' ? 'services' : 'fuel';
  const old = s[key].find((x) => x.id === id);
  if (!old) return { error: 'This entry could not be found.' };
  const base = { ...s, [key]: s[key].filter((x) => x.id !== id) };
  const add = key === 'services' ? addService : addFuel;
  const wantTxn = !old.txnId && !!toExpenses;
  const r = add(base, { ...draft, vehicleId: old.vehicleId }, { toExpenses: wantTxn, mode, account });
  if (r.error) return r;
  const entry = { ...r.entry, id, txnId: old.txnId || r.txn?.id || null };
  const next = { ...r.state, [key]: r.state[key].map((x) => (x.id === r.entry.id ? entry : x)) };
  const txnPatch = old.txnId && entry.amount > 0 ? { id: old.txnId, amount: entry.amount, at: entry.at } : null;
  return { state: next, entry, txn: wantTxn ? r.txn : null, txnPatch };
}

/** A saved entry as the add/edit sheet's draft (numbers as text). */
export function entryDraft(entry = {}) {
  const txt = (v) => (v == null || v === '' ? '' : String(v));
  return {
    id: entry.id, at: entry.at, odometer: txt(entry.odometer), litres: txt(entry.litres), amount: entry.amount ? String(entry.amount) : '',
    full: entry.full !== false, station: entry.station || '', work: entry.work || '', garage: entry.garage || '',
    nextDueKm: txt(entry.nextDueKm), nextDueAt: entry.nextDueAt || null, linked: !!entry.txnId, toExpenses: false,
    price: txt(entry.price), litresAuto: !!entry.litresAuto,
  };
}

/** The entry put back after an undo: the list with it re-added in date order (nothing changes if it is there). */
export function restoreEntry(state, list, entry) {
  const s = normalize(state);
  const key = list === 'services' ? 'services' : 'fuel';
  if (!entry || s[key].some((x) => x.id === entry.id)) return s;
  return { ...s, [key]: [...s[key], entry].sort(byDate) };
}

/* ---------- mileage and cost ---------- */

/**
 * Mileage by the full-tank-to-full-tank method: from one full fill to the next, the km driven over every litre
 * put in after the first (part fills in between included). Fills before the first full one cannot be measured.
 * Returns { fills: [{ id, at, km, litres, kmpl }], average, km, litres } - average is total km / total litres
 * over the measured stretches, or null when there is not yet a pair of full fills.
 */
export function mileage(state, vehicleId) {
  const fuel = forVehicle(normalize(state).fuel, vehicleId).filter((f) => num(f.odometer) >= 0 && num(f.litres) > 0).sort(byOdo);
  const fills = [];
  let anchor = null, litres = 0;
  for (const f of fuel) {
    if (!anchor) { if (f.full) { anchor = f; litres = 0; } continue; }
    litres += num(f.litres);
    if (!f.full) continue;
    const km = num(f.odometer) - num(anchor.odometer);
    if (km > 0 && litres > 0) fills.push({ id: f.id, at: f.at, km, litres: round(litres, 3), kmpl: round(km / litres) });
    anchor = f; litres = 0;
  }
  const km = fills.reduce((a, f) => a + f.km, 0);
  const total = fills.reduce((a, f) => a + f.litres, 0);
  return { fills, average: total > 0 ? round(km / total) : null, km, litres: round(total, 3) };
}

/**
 * Running cost per km over the whole log: what was spent on fuel (every fill except the first, whose fuel was
 * burnt after it) plus services, over the km between the lowest and highest reading. Returns
 * { fuel, total, km } in ₹ per km (null while under one km has been logged).
 */
export function costPerKm(state, vehicleId) {
  const s = normalize(state);
  const fuel = forVehicle(s.fuel, vehicleId).sort(byOdo);
  const services = forVehicle(s.services, vehicleId);
  const odos = [...fuel, ...services].map((x) => num(x.odometer)).filter((n) => n >= 0);
  const km = odos.length ? Math.max(...odos) - Math.min(...odos) : 0;
  if (!(km >= 1)) return { fuel: null, total: null, km: Math.max(0, km) };
  const fuelCost = fuel.slice(1).reduce((a, f) => a + (num(f.amount) || 0), 0);
  const serviceCost = services.reduce((a, x) => a + (num(x.amount) || 0), 0);
  return { fuel: round(fuelCost / km), total: round((fuelCost + serviceCost) / km), km };
}

/** What a month cost: { fuel, service, total, fills }. `month` is a date or 'YYYY-MM'; no vehicleId means all. */
export function monthlyCost(state, vehicleId, month = new Date()) {
  const s = normalize(state);
  const key = typeof month === 'string' && /^\d{4}-\d{2}$/.test(month) ? month : monthOf(month);
  const inMonth = (x) => Number.isFinite(ms(x.at)) && monthOf(x.at) === key;
  const fuel = forVehicle(s.fuel, vehicleId).filter(inMonth);
  const fuelCost = round(fuel.reduce((a, f) => a + (num(f.amount) || 0), 0));
  const service = round(forVehicle(s.services, vehicleId).filter(inMonth).reduce((a, x) => a + (num(x.amount) || 0), 0));
  return { fuel: fuelCost, service, total: round(fuelCost + service), fills: fuel.length };
}

/* ---------- service due ---------- */

/**
 * When the next service is due, from the last service: its own "next due" km and date, or else the vehicle's
 * interval from it. With no service logged yet, the km interval counts from the first reading.
 * Returns { dueKm, dueAt, kmLeft, daysLeft, overdue, soon, last } or null when nothing is known.
 */
export function serviceDue(state, vehicleId, today = new Date()) {
  const s = normalize(state);
  const vehicle = vehicleIn(s, vehicleId);
  if (!vehicle) return null;
  const last = forVehicle(s.services, vehicleId).sort(byDate).pop() || null;
  let dueKm = null, dueAt = null;
  if (last) {
    dueKm = num(last.nextDueKm) > 0 ? num(last.nextDueKm) : (vehicle.serviceEveryKm > 0 ? num(last.odometer) + vehicle.serviceEveryKm : null);
    const at = ms(last.nextDueAt);
    dueAt = Number.isFinite(at) ? new Date(at).toISOString() : (vehicle.serviceEveryMonths > 0 ? addMonths(last.at, vehicle.serviceEveryMonths).toISOString() : null);
  } else if (vehicle.serviceEveryKm > 0) {
    const first = forVehicle(s.fuel, vehicleId).map((f) => num(f.odometer)).filter((n) => n >= 0);
    if (first.length) dueKm = Math.min(...first) + vehicle.serviceEveryKm;
  }
  if (dueKm == null && dueAt == null) return null;
  const odo = latestOdometer(s, vehicleId);
  const kmLeft = dueKm != null ? dueKm - odo : null;
  const daysLeft = dueAt != null ? Math.round((startOfDay(dueAt) - startOfDay(today)) / DAY) : null;
  const overdue = (kmLeft != null && kmLeft <= 0) || (daysLeft != null && daysLeft < 0);
  const soon = !overdue && ((kmLeft != null && kmLeft <= SOON_KM) || (daysLeft != null && daysLeft <= SOON_DAYS));
  return { dueKm, dueAt, kmLeft, daysLeft, overdue, soon, last };
}

/** "Due in 320 km or 12 days" / "Overdue by 150 km" - the summary's line for a serviceDue() result. */
export function dueText(due) {
  if (!due) return 'No service plan yet';
  if (due.overdue) {
    const parts = [];
    if (due.kmLeft != null && due.kmLeft <= 0) parts.push(`${Math.abs(due.kmLeft).toLocaleString('en-IN')} km`);
    if (due.daysLeft != null && due.daysLeft < 0) parts.push(`${-due.daysLeft} day${due.daysLeft === -1 ? '' : 's'}`);
    return `Overdue by ${parts.join(' / ')}`;
  }
  const parts = [];
  if (due.kmLeft != null) parts.push(`${due.kmLeft.toLocaleString('en-IN')} km`);
  if (due.daysLeft != null) parts.push(due.daysLeft === 0 ? 'today' : `${due.daysLeft} day${due.daysLeft === 1 ? '' : 's'}`);
  return `Due in ${parts.join(' or ')}`;
}

/**
 * The service reminders to book: 09:00 a week before and on the day of each active vehicle's next service date,
 * the ones still ahead of `now`. Returns [{ at: Date, vehicleId, daysBefore, title, body }], soonest first.
 */
export function reminderTimes(state, now = new Date()) {
  const s = normalize(state);
  const out = [];
  for (const v of s.items) {
    if (v.active === false) continue;
    const due = serviceDue(s, v.id, now);
    if (!due?.dueAt) continue;
    for (const d of REMIND_DAYS) {
      const at = new Date(due.dueAt); at.setDate(at.getDate() - d); at.setHours(REMIND_HOUR, 0, 0, 0);
      if (at.getTime() <= new Date(now).getTime() + 60000) continue;
      const label = [v.name, v.number].filter(Boolean).join(' · ');
      const km = due.dueKm != null ? ` or at ${due.dueKm.toLocaleString('en-IN')} km` : '';
      out.push({
        at, vehicleId: v.id, daysBefore: d,
        title: `${kindOf(v.kind).icon} ${d ? `Service due in ${d} days` : 'Service due today'}`,
        body: `${label} is due for a service ${d ? `on ${new Date(due.dueAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : 'today'}${km}. Book the garage.`,
      });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** One line for the home tile: the active vehicles and the most pressing service. */
export function summaryLine(state, today = new Date()) {
  const s = normalize(state);
  const active = s.items.filter((v) => v.active !== false);
  if (!active.length) return null;
  const pressing = active.map((v) => ({ v, due: serviceDue(s, v.id, today) })).filter((x) => x.due && (x.due.overdue || x.due.soon));
  if (pressing.length) return `${pressing[0].v.name}: service ${pressing[0].due.overdue ? 'overdue' : 'due soon'}`;
  return `${active.length} vehicle${active.length === 1 ? '' : 's'} · ₹${Math.round(monthlyCost(s, null, today).total).toLocaleString('en-IN')} this month`;
}

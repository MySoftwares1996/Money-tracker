/**
 * Cards: the statement day and the due day of a credit card, and which card to spend on. Pure (tested in tests/suites/card-plan.mjs).
 * Only two day numbers per card are kept (inside the locked card record): no amounts, no reminders, nothing read from another tool.
 *
 *   A purchase made on or before a card's statement day is billed on that month's statement; the money is due on the next
 *   occurrence of the due day after that statement. A day that a short month lacks (31 in February) is the month's last day.
 */
const DAY_MS = 86400000;

const midnight = (d) => { const x = new Date(d); return new Date(x.getFullYear(), x.getMonth(), x.getDate()); };
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
/** The date of `day` in month `m` of year `y` (m may run past 11 or below 0), clamped to the month's last day. */
const dateIn = (y, m, day) => new Date(y, m, Math.min(day, daysIn(y, m)));

/** A whole day number 1 to 31, or 0 when it is not one. */
export const cleanDay = (v) => { const n = Number(String(v ?? '').trim()); return Number.isInteger(n) && n >= 1 && n <= 31 ? n : 0; };

/** 1 -> "1st", 2 -> "2nd", 11 -> "11th", 22 -> "22nd". */
export function ordinal(n) {
  const k = Math.abs(Number(n)) % 100;
  if (k >= 11 && k <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' })[k % 10] || 'th'}`;
}

/** Whole days from `from` to `to` (dates only, so the time of day does not matter). */
export const daysBetween = (from, to) => Math.round((midnight(to) - midnight(from)) / DAY_MS);

/** The first statement date on or after `today`. */
export function nextStatementDate(statementDay, today = new Date()) {
  const t = midnight(today);
  const here = dateIn(t.getFullYear(), t.getMonth(), statementDay);
  return here >= t ? here : dateIn(t.getFullYear(), t.getMonth() + 1, statementDay);
}

/** The due date that belongs to a statement dated `statement`: the next `dueDay` strictly after it. */
export function dueAfter(statement, dueDay) {
  const s = midnight(statement);
  const same = dateIn(s.getFullYear(), s.getMonth(), dueDay);
  return same > s ? same : dateIn(s.getFullYear(), s.getMonth() + 1, dueDay);
}

/** The statement a purchase made on `purchase` is billed on. */
export const statementFor = (purchase, statementDay) => nextStatementDate(statementDay, purchase);

/** The date the money for a purchase made on `purchase` is due. */
export const dueDateFor = (purchase, statementDay, dueDay) => dueAfter(statementFor(purchase, statementDay), dueDay);

/** How many days pass between a purchase and the day its money is due. */
export const daysFree = (purchase, statementDay, dueDay) => daysBetween(purchase, dueDateFor(purchase, statementDay, dueDay));

/** The next due date that is today or later: the bill of the last statement if it is still to be paid, else the one of the coming statement. */
export function nextDueDate(statementDay, dueDay, today = new Date()) {
  const t = midnight(today);
  const next = nextStatementDate(statementDay, t);
  const last = dateIn(next.getFullYear(), next.getMonth() - 1, statementDay);
  const lastDue = dueAfter(last, dueDay);
  return lastDue >= t ? lastDue : dueAfter(next, dueDay);
}

/** Does this card have what the planner needs: a credit card with both days set? */
export const hasDates = (c) => !!c && c.type === 'credit' && cleanDay(c.statementDay) > 0 && cleanDay(c.dueDay) > 0;

const nameOf = (c) => String(c?.bank ?? '');
const keyOf = (c) => String(c?.id ?? c?.number ?? '');

/**
 * The credit cards for a purchase on `purchase`, the most days before the money is due first. ONLY the days decide: cards with the same
 * days keep the order they were saved in (and are all "best", see topCards).
 * `missing` are the credit cards still without both days. Debit cards are left out.
 */
export function rankCards(cards, purchase = new Date()) {
  const ranked = []; const missing = [];
  for (const card of cards || []) {
    if (!card || card.type !== 'credit') continue;
    if (!hasDates(card)) { missing.push(card); continue; }
    const sd = cleanDay(card.statementDay); const dd = cleanDay(card.dueDay);
    ranked.push({ card, statement: statementFor(purchase, sd), due: dueDateFor(purchase, sd, dd), days: daysFree(purchase, sd, dd) });
  }
  ranked.sort((a, b) => b.days - a.days);
  missing.sort((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { sensitivity: 'base' }));
  return { ranked, missing };
}

/** Every card that ties for the most days (a one-card list has no \"best\": nothing to compare). */
export const topCards = (ranked) => (ranked && ranked.length > 1 ? ranked.filter((x) => x.days === ranked[0].days) : []);

/** Bank names for a sentence: "Axis Bank Myzone or Yes Bank". */
export const bankNames = (items) => {
  const n = (items || []).map((x) => nameOf(x.card));
  return n.length < 2 ? (n[0] || '') : `${n.slice(0, -1).join(', ')} or ${n[n.length - 1]}`;
};

/**
 * The cards in the order the wallet stacks them: the credit cards with dates by days (most first, ties as saved), then every other
 * card (credit without dates, debit) as saved.
 */
export function walletOrder(cards, ranked) {
  const list = (cards || []).filter(Boolean);
  const dated = [];
  for (const x of ranked || []) { const c = list.find((k) => keyOf(k) === keyOf(x.card)); if (c) dated.push(c); }
  const taken = new Set(dated.map(keyOf));
  return [...dated, ...list.filter((c) => !taken.has(keyOf(c)))];
}

/** The best card for a purchase on `date`, or null. */
export const bestCard = (cards, date = new Date()) => rankCards(cards, date).ranked[0] || null;

/**
 * The first day after `from` on which the set of best cards (the cards tied for the most days) changes: { date, item } (item as in rankCards), or
 * null when the best card stays the same for `horizon` days or there is only one card to compare.
 */
export function bestStartAfter(cards, from = new Date(), horizon = 62) {
  const start = midnight(from);
  const topKey = (r) => topCards(r).map((x) => keyOf(x.card)).sort().join();
  const first = rankCards(cards, start).ranked;
  if (first.length < 2) return null;
  const nowKey = topKey(first);
  for (let i = 1; i <= horizon; i += 1) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const r = rankCards(cards, d).ranked;
    if (r.length && topKey(r) !== nowKey) return { date: d, item: r[0], tops: topCards(r) };
  }
  return null;
}

/** For the card page: { statement, due, daysToStatement, daysToDue, soon: {…} (spend until the coming statement), later: {…} (after it) } or null. */
export function cardDates(card, today = new Date()) {
  if (!hasDates(card)) return null;
  const sd = cleanDay(card.statementDay); const dd = cleanDay(card.dueDay);
  const t = midnight(today);
  const statement = nextStatementDate(sd, t);
  const due = nextDueDate(sd, dd, t);
  const after = new Date(statement.getFullYear(), statement.getMonth(), statement.getDate() + 1);
  return {
    statement, due,
    dueNext: dueAfter(statement, dd), daysToDueNext: daysBetween(t, dueAfter(statement, dd)),   // the due date of the coming statement
    // `due` is the bill of the statement already issued (while it is still ahead); the tiles show the next statement with ITS due date (dueNext)
    dueThen: due < dueAfter(statement, dd) ? dueAfter(statement, dd) : dueAfter(dateIn(statement.getFullYear(), statement.getMonth() + 1, sd), dd),
    daysToStatement: daysBetween(t, statement), daysToDue: daysBetween(t, due),
    until: { due: dueDateFor(t, sd, dd), days: daysFree(t, sd, dd) },
    after: { due: dueDateFor(after, sd, dd), days: daysFree(after, sd, dd), from: after },
  };
}

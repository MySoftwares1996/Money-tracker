import { scrubText } from './scrubCore';
/**
 * A short list of the app's recent errors, kept on the phone so a problem can be sent on as text instead of
 * described. Pure, so it is tested; errorLog.js stores it and hooks the app's error handlers.
 */
export const MAX_LOG = 40;
const MAX_STACK = 2500;      // the full trace is what makes a crash fixable

/** An error (or anything thrown) as one log entry. */
export function toEntry(source, error, at = Date.now()) {
  // Nothing that looks like a secret (a card number, a password, a recovery key) is ever written to the log.
  const message = scrubText(String(error?.message ?? error ?? 'Unknown error')).slice(0, 600);
  const stack = scrubText(String(error?.stack || '').split('\n').slice(0, 30).join('\n')).slice(0, MAX_STACK);
  return { at: new Date(at).toISOString(), source: String(source || 'app'), message, stack };
}

/** Adds an entry, newest first, keeping the last MAX_LOG. The same error repeating moves up with a count instead of filling the list. */
export function pushEntry(list = [], entry) {
  const [top, ...rest] = list;
  if (top && top.source === entry.source && top.message === entry.message) {
    return [{ ...entry, count: (top.count || 1) + 1 }, ...rest].slice(0, MAX_LOG);
  }
  return [entry, ...list].slice(0, MAX_LOG);
}

/** Errors that only mean "no connection right now": not worth a line in the problem log. */
export const isNoise = (error) => /network request failed|network error|offline|unavailable|timed out|timeout|failed to fetch|no internet|no such file|not found|does not exist|enoent|cancell?ed|aborted|is not a function|undefined is not|cannot read propert|null is not an object|native module|not available|not supported/i.test(String(error?.message ?? error ?? '')) || /unavailable|network/.test(String(error?.code || ''));

/**
 * What to do with an error nobody caught (a timer, a listener, a callback): once the app is up, such an error is written to the problem log and the
 * app carries on, instead of closing by itself with no message. Before the app is up (loading the saved data, first screens) the normal crash handling
 * stays, because carrying on from a broken start would leave a blank screen. `kind` names what the log entry should say.
 */
export function uncaughtPlan(isFatal, appUp) {
  if (!isFatal) return { kind: 'error', carryOn: true };
  return appUp ? { kind: 'kept-alive', carryOn: true } : { kind: 'crash', carryOn: false };
}

/** The whole log as text to send, with the app version on top. */
export function formatLog(list = [], { version = '', build = '' } = {}) {
  const head = `Monthly Expenses ${version}${build ? ` (build ${build})` : ''} - ${list.length} recent problem${list.length === 1 ? '' : 's'}`;
  if (!list.length) return `${head}\nNothing has gone wrong.`;
  return [head, ...list.map((e) => `\n[${e.at}] ${e.source}${e.count > 1 ? ` x${e.count}` : ''}\n${scrubText(e.message)}${e.stack ? `\n${scrubText(e.stack)}` : ''}`)].join('\n');    // old lines written before the scrub are cleaned here too
}

/**
 * Removes secrets from text before it is written to the problem log or a diagnostics report (pure, tested in tests/suites/secure-vaults.mjs):
 * long digit runs (card numbers, with or without spaces and dashes), "password: ..." / "cvv=..." style values, and any exact value
 * you hand in. Short numbers (an error code, a count) stay.
 */
const DIGITS = /\d(?:[ \-.]?\d){7,}/g;                        // 8 or more digits, with single spaces, dashes or dots between them
const FIELD = /\b(password|passphrase|passwd|pwd|pin|cvv|cvc|otp|secret|token|username|login|card ?number|number|expiry|recovery ?key)\b(["']?\s*[:=]\s*)(["']?)[^\s,;"'}\]]+/gi;
const KEYISH = /\b[A-Z0-9]{4}(?:-[A-Z0-9]{4}){5}\b/g;          // a recovery key

export function scrubText(text, secrets = []) {
  let s = String(text ?? '');
  for (const v of secrets || []) { const x = String(v ?? ''); if (x.length >= 3) s = s.split(x).join('[hidden]'); }
  return s.replace(KEYISH, '[hidden]').replace(DIGITS, '[number]').replace(FIELD, (_m, name, sep, q) => `${name}${sep}${q}[hidden]`);
}

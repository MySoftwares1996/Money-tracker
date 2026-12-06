'use strict';
/*
 * One entry point for screenshot imports. With a known kind ('stocks' or 'mf') only that
 * reader runs. With no kind both run and the one that makes more sense of the page wins,
 * so a single "Import from a broker screenshot" action can handle either.
 */
const { analyzeHoldingScreenshot } = require('./holdingScreenshot');
const { analyzeFundScreenshot } = require('./fundScreenshot');
const { analyzeMetalScreenshot, looksLikeMetal } = require('./goldScreenshot');

const rank = (a) => (a.ok ? 1000 : 0) + a.checks.filter((c) => c.ok).length * 10 - a.checks.filter((c) => !c.ok).length * 5;

/** Returns { kind: 'stocks' | 'mf' | 'metals', analysis }. */
function analyzeScreenshot(lines, kind) {
  if (kind === 'metals') return { kind, analysis: analyzeMetalScreenshot(lines) };
  if (!kind && looksLikeMetal(lines)) return { kind: 'metals', analysis: analyzeMetalScreenshot(lines) };
  if (kind === 'stocks') return { kind, analysis: analyzeHoldingScreenshot(lines) };
  if (kind === 'mf') return { kind, analysis: analyzeFundScreenshot(lines) };
  const stock = analyzeHoldingScreenshot(lines);
  const fund = analyzeFundScreenshot(lines);
  return rank(fund) > rank(stock) ? { kind: 'mf', analysis: fund } : { kind: 'stocks', analysis: stock };
}

module.exports = { analyzeScreenshot };

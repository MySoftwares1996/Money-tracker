const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../../src/investments/format.js');

test('Indian digit grouping', () => {
  assert.equal(F.groupIN(1234567.891, 2), '12,34,567.89');
  assert.equal(F.groupIN(999), '999');
  assert.equal(F.groupIN(100000), '1,00,000');
  assert.equal(F.groupIN(-1234.5, 1), '-1,234.5');
});

test('money keeps two decimals when precise', () => {
  assert.equal(F.money(4809.5, true), '₹4,809.50');
  assert.equal(F.money(6351.2, true), '₹6,351.20');
  assert.equal(F.money(1234567), '₹12,34,567');
  assert.equal(F.money(-0.5, true), '-₹0.50');
});

test('compact lakh / crore notation', () => {
  assert.equal(F.moneyShort(250000), '₹2.50 L');
  assert.equal(F.moneyShort(12345678), '₹1.23 Cr');
  assert.equal(F.moneyShort(-250000), '−₹2.50 L');
  assert.equal(F.moneyShort(6351.2), '₹6,351');
});

test('percent, signed amounts and dates', () => {
  assert.equal(F.pct(0.3206), '+32.06%');
  assert.equal(F.pct(null), '—');
  assert.equal(F.signed(-1541.73), '−₹1,542');
  assert.equal(F.fmtDate('2026-03-04'), '04 Mar 2026');
  assert.equal(F.isoDate(new Date(2026, 2, 4)), '2026-03-04');
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { CATEGORIES, TAB_ICONS } = require('../../src/investments/categories.js');

test('every category has a short bottom-tab label and a known icon', () => {
  CATEGORIES.forEach((c) => {
    assert.ok(c.tab && c.tab.length <= 8, `${c.id}: tab label "${c.tab}" must fit one seventh of a phone screen`);
    assert.ok(TAB_ICONS.includes(c.icon), `${c.id}: unknown icon "${c.icon}"`);
  });
  assert.equal(new Set(CATEGORIES.map((c) => c.icon)).size, CATEGORIES.length, 'icons should be distinct');
});

test('TabIcon draws every icon name the tab bar can ask for', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../src/investments/components/TabIcon.js'), 'utf8');
  TAB_ICONS.filter((n) => n !== 'others').forEach((n) => assert.ok(src.includes(`case '${n}'`), `TabIcon is missing "${n}"`));
});

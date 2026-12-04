#!/usr/bin/env node
/**
 * Accessibility checks for the screens (TalkBack, text size, contrast). Fails on:
 *   - a Pressable with onPress and no accessibilityRole;
 *   - an icon-only Pressable (✕ ‹ › ⋯ ...) with no accessibilityLabel;
 *   - a Switch, BigSwitch or TextInput with no accessibilityLabel / label;
 *   - a text `color` of t.danger / t.warn / t.ok / t.accent (too pale to read as text in some themes): use t.dangerText etc.;
 *   - a fixed `fontSize` number where the theme (t.fs) is at hand, which would ignore the Text size setting.
 * Pure syntax work (no device needed), so it runs in CI next to the other checks.
 */
let parse; let traverse;
try { ({ parse } = require('@babel/parser')); traverse = require('@babel/traverse').default; } catch { console.error('Dependencies are not installed yet. Run:\n\n  npm install\n'); process.exit(2); }
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SKIP = new Set(['node_modules', '.git', 'android', 'ios', 'assets', 'vendor', '.claude', 'tests', 'scripts', 'modules', 'plugins', 'apps-script', 'docs', 'dist', 'investments']);
// Drawn without the app's theme on purpose: Android widgets (fixed sizes the launcher draws), the crash screen.
const FONT_EXEMPT = new Set(['src/widgets.js', 'src/ErrorBoundary.js', 'src/screens/Onboarding.js', 'src/WidgetConfigScreen.js']);
const files = [];
(function walk(d) { for (const n of fs.readdirSync(d)) { if (SKIP.has(n)) continue; const p = path.join(d, n); if (fs.statSync(p).isDirectory()) walk(p); else if (n.endsWith('.js')) files.push(p); } })(ROOT);

const problems = [];
const attr = (el, name) => el.openingElement.attributes.find((a) => a.type === 'JSXAttribute' && a.name.name === name);
for (const f of files) {
  const rel = path.relative(ROOT, f);
  let ast; try { ast = parse(fs.readFileSync(f, 'utf8'), { sourceType: 'module', plugins: ['jsx'] }); } catch (e) { problems.push(`PARSE     ${rel} cannot be read by the checker: ${String(e.message).split('\n')[0]}`); continue; }
  traverse(ast, {
    JSXElement(p) {
      const el = p.node; const nm = el.openingElement.name.type === 'JSXIdentifier' ? el.openingElement.name.name : '';
      const at = `${rel}:${el.loc.start.line}`;
      if (nm === 'Pressable' && (attr(el, 'onPress') || attr(el, 'onLongPress'))) {
        if (!attr(el, 'accessibilityRole')) problems.push(`ROLE      ${at} <Pressable> with onPress needs accessibilityRole`);
        if (!attr(el, 'accessibilityLabel')) {
          let s = ''; let dyn = false;
          (function rec(n) { if (n.type === 'JSXText') s += n.value; else if (n.type === 'JSXExpressionContainer') { const e = n.expression; if (e.type === 'StringLiteral') s += e.value; else if (e.type === 'TemplateLiteral') { s += e.quasis.map((q) => q.value.cooked).join(''); if (e.expressions.length) dyn = true; } else if (e.type !== 'JSXEmptyExpression') dyn = true; } else if (n.type === 'JSXElement') n.children.forEach(rec); })(el);
          if (!dyn && !/[\p{L}\p{N}]/u.test(s.trim())) problems.push(`LABEL     ${at} icon-only <Pressable> "${s.trim()}" needs accessibilityLabel`);
        }
      }
      if ((nm === 'Switch' || nm === 'TextInput') && !attr(el, 'accessibilityLabel')) problems.push(`LABEL     ${at} <${nm}> needs accessibilityLabel`);
      if (nm === 'BigSwitch' && !attr(el, 'label')) problems.push(`LABEL     ${at} <BigSwitch> needs a label (its spoken name)`);
    },
    ObjectProperty(p) {
      const k = p.node.key; const v = p.node.value; if (!k || p.node.computed) return;
      const key = k.name || k.value;
      const binding = p.scope.getBinding('t'); const init = binding && binding.path.node && binding.path.node.init;
      const themed = init && init.type === 'CallExpression' && init.callee.name === 'useTheme';
      if (key === 'color' && themed && v.type === 'MemberExpression' && v.object.name === 't' && ['danger', 'warn', 'ok', 'accent'].includes(v.property.name)) {
        problems.push(`CONTRAST  ${rel}:${p.node.loc.start.line} text colour t.${v.property.name} is too pale in some themes: use t.${v.property.name}Text`);
      }
      if (key === 'fontSize' && themed && v.type === 'NumericLiteral' && !FONT_EXEMPT.has(rel)) {
        problems.push(`FONTSIZE  ${rel}:${p.node.loc.start.line} fontSize ${v.value} ignores the Text size setting: use t.fs(${v.value})`);
      }
    },
  });
}
if (problems.length) { console.error(problems.join('\n')); console.error(`\n${problems.length} accessibility problem(s).`); process.exit(1); }
console.log(`Checked ${files.length} files for accessibility. No problems found.`);

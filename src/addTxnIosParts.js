/**
 * The iOS-style pieces of the Add transaction screen (src/screens/AddTransaction.js), used only there: a picker row that opens the
 * same lists as the OptionPicker (src/optionSources.js) in a sheet, an input that sits at the right of a row, the quick-entry tile
 * and the line icons the kit does not have. Every colour is a token of the iOS look (t.iosTok); sizes go through t.fs.
 */
import React from 'react';
import { View, Text, Pressable, TextInput, ActivityIndicator, useWindowDimensions } from 'react-native';
import Svg, { Path, Rect, Circle } from 'react-native-svg';
import { useTheme, keyboardLook } from './theme';
import { useStore } from './store';
import { tr, trf } from './i18n';
import { alertTr } from './alertTr';
import { Sheet } from './ui';
import { IosGroup, IosRow, IosSegmented, IosButton } from './iosKit';
import { UiGlyph } from './uiIcons';
import { ChipPop } from './ExpensesMotion';
import ParentAsk from './ParentAsk';
import { filterMains, filterSubs, filterSupers, setMainParent, setSubParents, setSuperParents } from './categoryTree';

const ACCOUNT_KINDS = ['bank', 'credit card', 'cash', 'wallet'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** A line icon drawn like src/uiIcons.js: the two the kit lacks (keyboard, camera); the rest come from UiGlyph. */
export function TileIcon({ name, size, color }) {
  const S = { stroke: color, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' };
  if (name === 'keyboard') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Rect x={2.6} y={6} width={18.8} height={12} rx={2.4} {...S} />
        <Path d="M6.2 9.6h.1M9.4 9.6h.1M12.6 9.6h.1M15.8 9.6h.1M18 9.6h.1M6.8 14.6h10.4" {...S} />
      </Svg>
    );
  }
  if (name === 'camera') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d="M3.6 8.4a1.8 1.8 0 0 1 1.8-1.8h2l1.4-2h6.4l1.4 2h2a1.8 1.8 0 0 1 1.8 1.8v9a1.8 1.8 0 0 1-1.8 1.8H5.4a1.8 1.8 0 0 1-1.8-1.8z" {...S} />
        <Circle cx={12} cy={12.6} r={3.4} {...S} />
      </Svg>
    );
  }
  return <UiGlyph name={name} size={size} color={color} />;
}

/** One quick-entry tile: a flat rounded tile, a blue line icon over a small label. */
export function QuickTile({ icon, label, a11yLabel, onPress, disabled, busy }) {
  const t = useTheme();
  const k = t.iosTok;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11yLabel || tr(label)} accessibilityState={{ disabled: !!disabled, busy: !!busy }} onPress={onPress} disabled={disabled}
      style={({ pressed }) => ({ flex: 1, minHeight: 72, borderRadius: k.radius, backgroundColor: pressed ? k.pressed : k.group, alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 4 })}>
      {busy ? <ActivityIndicator size="small" color={k.blue} /> : <TileIcon name={icon} size={t.fs(24)} color={k.blue} />}
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ color: k.label, fontSize: t.fs(12), textAlign: 'center' }}>{tr(label)}</Text>
    </Pressable>
  );
}

/** A small square quick-entry tile (icon only) that sits beside the Notes box. */
export function MiniTile({ icon, label, a11yLabel, onPress, disabled, busy }) {
  const t = useTheme();
  const k = t.iosTok;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11yLabel || tr(label)} accessibilityState={{ disabled: !!disabled, busy: !!busy }} onPress={onPress} disabled={disabled}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 12, backgroundColor: pressed ? k.pressed : k.group, alignItems: 'center', justifyContent: 'center' })}>
      {busy ? <ActivityIndicator size="small" color={k.blue} /> : <TileIcon name={icon} size={t.fs(20)} color={k.blue} />}
    </Pressable>
  );
}

/** A text input for the right-hand side of a row (the row title stays at the left). */
export function InlineInput({ value, onChangeText, placeholder, label, ...rest }) {
  const t = useTheme();
  const k = t.iosTok;
  const { width } = useWindowDimensions();
  return (
    <TextInput keyboardAppearance={keyboardLook()} accessibilityLabel={label} value={value} onChangeText={onChangeText}
      placeholder={placeholder ? tr(placeholder) : undefined} placeholderTextColor={k.secondary} {...rest}
      style={{ width: Math.max(120, Math.round((width - 2 * k.inset) * 0.55)), color: k.label, fontSize: t.fs(k.valueText), textAlign: 'right', paddingVertical: 10, paddingHorizontal: 0 }} />
  );
}

/**
 * A row that shows the chosen value at the right with a chevron and opens the list of a source (optionSources.js) in a sheet:
 * search, add a new name, tick to choose, Edit to delete. The same lists and rules as the OptionPicker, drawn as iOS rows.
 */
export function IosPickRow({ title, source, value, onChange, multi = false, placeholder = 'Choose', subtitle, subtitleColor, chip = false, parents = null, ctx = null }) {
  const t = useTheme();
  const k = t.iosTok;
  const { data, update } = useStore();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [kind, setKind] = React.useState('bank');
  const [editing, setEditing] = React.useState(false);

  // `parents` ('main' | 'sub'): a new name asks which category / main category it belongs to (src/ParentAsk.js), and the list offers what fits `ctx` ({ category, main }).
  const [ask, setAsk] = React.useState(null);
  const options = React.useMemo(() => {
    const all = source ? source.read(data) : [];
    if (parents === 'main' && ctx) return filterMains(data.expenses, all, ctx.category);
    if (parents === 'sub' && ctx) return filterSubs(data.expenses, all, ctx);
    if (parents === 'super' && ctx) return filterSupers(data.expenses, all, ctx);
    return all;
  }, [source, data, parents, ctx && ctx.category, ctx && ctx.main, ctx && ctx.sub]); // eslint-disable-line react-hooks/exhaustive-deps
  const selected = multi ? (Array.isArray(value) ? value : []) : value;
  const labelOf = (v) => options.find((o) => o.value === v)?.label ?? v;
  const q = query.trim().toLowerCase();
  const named = (o) => [String(o.label).toLowerCase(), String(o.value ?? '').toLowerCase()];
  const visible = q ? options.filter((o) => named(o).some((n) => n.includes(q))) : options;
  const exact = options.some((o) => named(o).includes(q));
  const canCreate = !!q && !exact && !source?.fixed;
  const close = () => { setOpen(false); setQuery(''); setEditing(false); };

  const pick = (v) => {
    if (multi) onChange?.(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);
    else { onChange?.(v); close(); }
  };
  const create = (parentsGiven) => {
    const name = query.trim();
    const extra = source.id === 'account' ? { kind } : {};
    const probe = source.add(data, name, extra);
    if (probe.error) { alertTr('Cannot add', probe.error); return; }
    if (parents && !probe.existed && !parentsGiven) { setAsk({ name }); return; }
    const fixed = source.id === 'account' ? { ...extra, id: probe.value } : extra;
    update((db) => {
      const added = source.add(db, name, fixed).db;
      if (!parentsGiven || parentsGiven.skip) return added;
      return parents === 'main' ? setMainParent(added, name, parentsGiven.category) : parents === 'super' ? setSuperParents(added, name, parentsGiven.sub, parentsGiven.main, parentsGiven.category) : setSubParents(added, name, parentsGiven.main, parentsGiven.category);
    });
    setQuery('');
    setAsk(null);
    pick(probe.value);
  };
  const submit = () => {
    if (!q) return;
    const match = options.find((o) => named(o).includes(q));
    if (match) { setQuery(''); pick(match.value); return; }
    if (canCreate) { create(); return; }
    if (visible.length === 1) { setQuery(''); pick(visible[0].value); }
  };
  const remove = (o) => {
    const used = source.usage ? source.usage(data, o.value) : 0;
    const probe = source.remove(data, o.value);
    if (probe.error) { alertTr('Cannot delete', probe.error); return; }
    alertTr(
      trf('Delete "{name}"?', { name: o.label }),
      used
        ? trf(used > 1 ? '{n} existing records use it. They keep "{name}" - it just stops being offered here.' : '{n} existing record uses it. It keeps "{name}" - it just stops being offered here.', { n: used, name: o.label })
        : 'It will be removed from this list everywhere in the app.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive',
          onPress: () => {
            update((db) => source.remove(db, o.value).db);
            if (multi && selected.includes(o.value)) onChange?.(selected.filter((x) => x !== o.value));
            if (!multi && selected === o.value) onChange?.(null);
          },
        },
      ],
    );
  };

  const shown = multi
    ? (selected.length ? selected.map(labelOf).join(', ') : '')
    : (selected != null && selected !== '' ? labelOf(selected) : '');

  return (
    <>
      {chip ? (
        <ChipPop on={!!shown} style={{ flex: 1 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${tr(title)}, ${shown || tr(placeholder)}`} onPress={() => { setEditing(false); setOpen(true); }}
          style={({ pressed }) => ({ flex: 1, minHeight: 44, borderRadius: 10, backgroundColor: pressed ? k.pressed : k.fill, paddingHorizontal: 8, paddingVertical: 4, justifyContent: 'center' })}>
          <Text numberOfLines={1} style={{ color: k.secondary, fontSize: t.fs(11) }}>{tr(title)}</Text>
          <Text numberOfLines={1} style={{ color: shown ? k.label : k.blue, fontSize: t.fs(13), fontWeight: '600' }}>{shown || `${tr(placeholder)} ›`}</Text>
        </Pressable>
        </ChipPop>
      ) : (
        <IosRow title={title} subtitle={subtitle} subtitleColor={subtitleColor} value={shown || tr(placeholder)} onPress={() => { setEditing(false); setOpen(true); }}
          a11y={{ label: `${tr(title)}, ${shown || tr(placeholder)}` }} />
      )}
      {!!parents && (
        <ParentAsk visible={!!ask} kind={parents} name={ask ? ask.name : ''} ex={data.expenses} categories={data.expenses?.spendCategories || []} mains={data.expenses?.mainCategories || []} subs={data.expenses?.subCategoryList || []} initial={ctx}
          onSave={(p) => create(p)} onSkip={() => create({ skip: true })} onClose={() => setAsk(null)} />
      )}
      <Sheet visible={open} onClose={close} title={title}>
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 40, backgroundColor: k.fill, borderRadius: k.searchRadius, paddingHorizontal: 10 }}>
              <UiGlyph name="search" size={t.fs(18)} color={k.secondary} />
              <TextInput keyboardAppearance={keyboardLook()} accessibilityLabel={tr(source?.fixed ? 'Search' : 'Search or add new')} value={query} onChangeText={setQuery}
                placeholder={tr(source?.fixed ? 'Search' : 'Search or add new')} placeholderTextColor={k.secondary} autoCapitalize="words" returnKeyType="done" blurOnSubmit={false} onSubmitEditing={submit}
                style={{ flex: 1, color: k.label, fontSize: t.fs(k.rowText), paddingVertical: 8, marginLeft: 6 }} />
              {!!query && <Pressable accessibilityRole="button" accessibilityLabel={tr('Clear')} onPress={() => setQuery('')} hitSlop={10}><UiGlyph name="close" size={t.fs(16)} color={k.secondary} /></Pressable>}
            </View>
            {!source?.fixed && !!options.length && (
              <Pressable accessibilityRole="button" onPress={() => setEditing((e) => !e)} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}>
                <Text style={{ color: k.blue, fontSize: t.fs(k.rowText), fontWeight: editing ? '600' : '400' }}>{tr(editing ? 'Done' : 'Edit')}</Text>
              </Pressable>
            )}
          </View>
          {canCreate && source.id === 'account' && (
            <IosSegmented accessibilityLabel="Account kind" options={ACCOUNT_KINDS.map((x) => [x, cap(x)])} value={kind} onChange={setKind} style={{ marginBottom: 12 }} />
          )}
          <IosGroup style={{ marginBottom: 12 }}>
            {canCreate && <IosRow key="__create" title={`+ Add "${query.trim()}"`} onPress={() => create()} chevron={false} />}
            {visible.map((o) => {
              const on = multi ? selected.includes(o.value) : selected === o.value;
              return (
                <IosRow key={String(o.value)} title={`${o.label}${o.kind ? `  ·  ${o.kind}` : ''}`} tick={on && !editing} onPress={editing ? undefined : () => pick(o.value)}
                  right={editing && !source?.fixed ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={`${tr('Delete')} ${o.label}`} onPress={() => remove(o)} hitSlop={10}><Text style={{ color: k.red, fontSize: t.fs(k.rowText) }}>{tr('Delete')}</Text></Pressable>
                  ) : undefined} />
              );
            })}
          </IosGroup>
          {!options.length && !q && <Text style={{ color: k.secondary, fontSize: t.fs(k.subText), textAlign: 'center', paddingVertical: 12 }}>{tr(source?.fixed ? 'Nothing to choose.' : 'Nothing here yet. Type a name above to add the first one.')}</Text>}
          {!!options.length && !visible.length && !canCreate && <Text style={{ color: k.secondary, fontSize: t.fs(k.subText), textAlign: 'center', paddingVertical: 12 }}>{tr('No match.')}</Text>}
          {editing && <Text style={{ color: k.secondary, fontSize: t.fs(k.subText), marginBottom: 8 }}>{tr('Records that use it keep their value.')}</Text>}
          {multi && <IosButton title={`${tr('Done')}${selected.length ? ` (${selected.length})` : ''}`} onPress={close} />}
        </View>
      </Sheet>
    </>
  );
}

/** A tappable row in the link colour (blue), with an optional line icon: "Split into categories", "Spread", "Add part". */
export function BlueRow({ title, icon, onPress, last = false, hint }) {
  const t = useTheme();
  const k = t.iosTok;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={tr(title)} accessibilityHint={hint} onPress={onPress}>
      {({ pressed }) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: k.rowMin, paddingHorizontal: k.inset, gap: 10, backgroundColor: pressed ? k.pressed : 'transparent' }}>
          {!!icon && <TileIcon name={icon} size={t.fs(20)} color={k.blue} />}
          <Text style={{ flex: 1, color: k.blue, fontSize: t.fs(k.rowText) }}>{tr(title)}</Text>
          {!last && <View pointerEvents="none" style={{ position: 'absolute', left: k.sepInset, right: 0, bottom: 0, height: k.sepWidth, backgroundColor: k.sep }} />}
        </View>
      )}
    </Pressable>
  );
}

const MODE_OPTIONS = [{ key: 'equal', label: 'Equal' }, { key: 'manual', label: 'Manual ₹' }, { key: 'percent', label: 'Percent %' }, { key: 'shares', label: 'Shares' }];
const UNIT = { manual: '₹', percent: '%', shares: '×' };

/**
 * "Split how": Equal | Manual ₹ | Percent % | Shares, a box for each person (you and the people shared with) and the live check that the
 * parts add up (billSplit.js splitShares). `res` is its result for the typed total; the rows show the computed rupees for percent and shares.
 */
export function SplitHow({ people, mode, onMode, values, onValue, res, total, onAddPerson }) {
  const t = useTheme();
  const k = t.iosTok;
  const [name, setName] = React.useState('');
  const heads = ['me', ...people];
  const last = heads[heads.length - 1];
  const money = (n) => `₹${(Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-IN')}`;
  const fillLast = () => onValue(last, String(Math.max(0, Math.round(((Number(values[last]) || 0) + res.left) * 100) / 100)));
  let status = null;
  if (mode === 'manual') {
    const ok = Math.abs(res.left) < 0.005;
    status = { color: ok ? k.green : k.red, text: ok ? trf('{a} of {b} shared ✓', { a: money(total), b: money(total) }) : res.left > 0 ? trf('{amt} left', { amt: money(res.left) }) : trf('{amt} too much', { amt: money(-res.left) }) };
  } else if (mode === 'percent') {
    const ok = Math.abs(res.entered - 100) < 0.005;
    status = { color: ok ? k.green : k.red, text: ok ? tr('100% shared ✓') : trf('{n}% of 100% added', { n: Math.round(res.entered * 100) / 100 }) };
  }
  return (
    <View style={{ paddingHorizontal: k.inset, paddingVertical: 10 }}>
      <Text style={{ color: k.secondary, fontSize: t.fs(13), marginBottom: 6 }}>{tr('Split how')}</Text>
      <IosSegmented accessibilityLabel="Split how" value={mode} onChange={onMode} options={MODE_OPTIONS} />
      {mode !== 'equal' && heads.map((h) => (
        <View key={h} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, marginTop: 4 }}>
          <Text style={{ flex: 1, color: k.label, fontSize: t.fs(k.rowText) }} numberOfLines={1}>{h === 'me' ? tr('Me') : h}</Text>
          {mode !== 'manual' && <Text style={{ color: k.secondary, fontSize: t.fs(13), marginRight: 10 }}>{money(res.shares[h])}</Text>}
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: k.fill, borderRadius: 9, paddingHorizontal: 10, width: 108 }}>
            <Text style={{ color: k.secondary, fontSize: t.fs(14) }}>{UNIT[mode]}</Text>
            <TextInput keyboardAppearance={keyboardLook()} accessibilityLabel={`${h === 'me' ? tr('Me') : h}, ${tr(mode === 'manual' ? 'Amount' : mode === 'percent' ? 'Percent' : 'Shares')}`}
              value={String(values[h] ?? '')} onChangeText={(v) => onValue(h, v)} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={k.secondary}
              style={{ flex: 1, color: k.label, fontSize: t.fs(k.valueText), textAlign: 'right', paddingVertical: 8, paddingHorizontal: 0 }} />
          </View>
        </View>
      ))}
      {mode === 'equal' && <Text style={{ color: k.secondary, fontSize: t.fs(13), marginTop: 6 }}>{trf('Equal split between {n} people: {amt} each.', { n: heads.length, amt: money(res.shares.me) })}</Text>}
      {!!status && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
          <Text style={{ color: status.color, fontSize: t.fs(14), fontWeight: '700' }}>{status.text}</Text>
          {mode === 'manual' && res.left > 0.004 && (
            <Pressable accessibilityRole="button" accessibilityLabel={trf('Put {amt} on {name}', { amt: money(res.left), name: last === 'me' ? tr('Me') : last })} onPress={fillLast}
              style={{ minHeight: 36, paddingHorizontal: 12, borderRadius: 99, justifyContent: 'center', backgroundColor: k.fill }}>
              <Text style={{ color: k.blue, fontSize: t.fs(12.5), fontWeight: '600' }}>{trf('Put {amt} on {name}', { amt: money(res.left), name: last === 'me' ? tr('Me') : last })}</Text>
            </Pressable>
          )}
        </View>
      )}
      {mode === 'shares' && <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginTop: 6 }}>{tr('Give each person a number, like 2 : 1 : 1. The bill is shared in that proportion.')}</Text>}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }}>
        <TextInput keyboardAppearance={keyboardLook()} accessibilityLabel={tr('Type a name to add a person…')} value={name} onChangeText={setName} placeholder={tr('Type a name to add a person…')} placeholderTextColor={k.secondary}
          autoCapitalize="words" onSubmitEditing={() => { if (name.trim()) { onAddPerson(name.trim()); setName(''); } }}
          style={{ flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: k.fill, color: k.label, fontSize: t.fs(14), paddingHorizontal: 12 }} />
        <Pressable accessibilityRole="button" accessibilityLabel={tr('Add')} onPress={() => { if (name.trim()) { onAddPerson(name.trim()); setName(''); } }}
          style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: 99, justifyContent: 'center', backgroundColor: k.blue }}>
          <Text style={{ color: k.onBlue, fontWeight: '700', fontSize: t.fs(14) }}>{tr('Add')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

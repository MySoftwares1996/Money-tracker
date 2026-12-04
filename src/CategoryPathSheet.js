/**
 * One field for the whole category path on a new entry: "House Expenses › Needs › Oil". Tapping it opens this sheet, which asks step by step - category,
 * then main category, then sub-category, then super sub-category - and at each step offers only what belongs under the choice above it (src/categoryTree.js).
 * A name typed and added at a step is saved under the path already chosen, so nothing else has to be asked. A step can be skipped, and Done may be tapped at any step.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable } from 'react-native';
import { Sheet } from './ui';
import { IosGroup, IosRow, IosButton } from './iosKit';
import { Chip, ChipRow } from './kit/Chip';
import { useTheme } from './theme';
import { useStore } from './store';
import { tr, trf } from './i18n';
import { SOURCES } from './optionSources';
import { filterMains, filterSubs, filterSupers, setMainParent, setSubParents, setSuperParents } from './categoryTree';

const LEVELS = [
  { key: 'category', title: 'Category' },
  { key: 'main', title: 'Main category' },
  { key: 'sub', title: 'Sub-category' },
  { key: 'superSub', title: 'Super sub-category' },
];

/** "House Expenses › Needs › Oil" from a value { category, main, sub, superSub }; '' when nothing is chosen. */
export const pathText = (v) => [v && v.category, v && v.main, v && v.sub, v && v.superSub].filter(Boolean).join(' › ');

/**
 * `value`: { category, main, sub, superSub }; `onChange(value)` when the sheet is done; `categorySource`: the category list for this kind of entry;
 * `levels`: how many levels are asked (1 for an income: its category only).
 */
export default function CategoryPathSheet({ visible, onClose, value, onChange, categorySource, levels = 4 }) {
  const t = useTheme();
  const k = t.iosTok;
  const { data, update } = useStore();
  const ex = data.expenses;
  const [draft, setDraft] = useState(value || {});
  const [step, setStep] = useState(0);
  const [q, setQ] = useState('');
  useEffect(() => { if (visible) { setDraft(value || {}); setQ(''); const v = value || {}; setStep(!v.category ? 0 : !v.main && levels > 1 ? 1 : !v.sub && levels > 2 ? 2 : Math.min(levels - 1, 3)); } }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const level = LEVELS[step];
  const source = step === 0 ? categorySource : step === 1 ? SOURCES.mainCategory : step === 2 ? SOURCES.subCategoryList : SOURCES.superSubList;
  const options = useMemo(() => {
    const all = source ? source.read(data) : [];
    if (step === 1) return filterMains(ex, all, draft.category);
    if (step === 2) return filterSubs(ex, all, { main: draft.main, category: draft.category });
    if (step === 3) return filterSupers(ex, all, { sub: draft.sub, main: draft.main, category: draft.category });
    return all;
  }, [source, data, step, draft.category, draft.main, draft.sub]); // eslint-disable-line react-hooks/exhaustive-deps
  const needle = q.trim().toLowerCase();
  const shown = needle ? options.filter((o) => `${o.label} ${o.value}`.toLowerCase().includes(needle)) : options;
  const exact = options.some((o) => String(o.value).toLowerCase() === needle);
  const canAdd = !!needle && !exact && !(source && source.fixed);
  const current = draft[level.key] || '';

  const choose = (v) => {
    const next = { ...draft, [level.key]: v };
    // A new choice at one level clears the levels below it.
    for (let i = step + 1; i < LEVELS.length; i++) next[LEVELS[i].key] = '';
    setDraft(next); setQ('');
    if (step < levels - 1) setStep(step + 1);
  };
  const add = () => {
    const name = q.trim();
    if (!name || !source) return;
    update((db) => {
      let out = source.add(db, name).db;
      if (step === 1) out = setMainParent(out, name, draft.category);
      if (step === 2) out = setSubParents(out, name, draft.main, draft.category);
      if (step === 3) out = setSuperParents(out, name, draft.sub, draft.main, draft.category);
      return out;
    });
    choose(name);
  };
  const skip = () => {
    const next = { ...draft };
    for (let i = step; i < LEVELS.length; i++) next[LEVELS[i].key] = '';
    setDraft(next); setQ('');
    if (step < levels - 1) setStep(step + 1);
  };
  const done = () => { onChange({ category: draft.category || '', main: draft.main || '', sub: draft.sub || '', superSub: draft.superSub || '' }); onClose(); };
  const crumbs = LEVELS.slice(0, levels).map((l, i) => ({ ...l, i, text: draft[l.key] }));

  return (
    <Sheet visible={visible} onClose={onClose} title="Category" full>
      <View>
        <ChipRow wrap style={{ marginBottom: 6 }}>
          {crumbs.map((c) => <Chip key={c.key} label={c.text ? c.text : tr(c.title)} selected={c.i === step} tone={c.text ? 'blue' : 'plain'} onPress={() => { setStep(c.i); setQ(''); }} />)}
        </ChipRow>
        <Text accessibilityRole="header" style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{trf('Choose the {what}', { what: tr(level.title).toLowerCase() })}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 40, backgroundColor: k.fill, borderRadius: 10, paddingHorizontal: 10, marginBottom: 10 }}>
          <Text style={{ marginRight: 6 }}>🔍</Text>
          <TextInput accessibilityLabel={tr('Search or add new')} value={q} onChangeText={setQ} placeholder={tr('Search or add new')} placeholderTextColor={k.secondary} autoCapitalize="words" autoCorrect={false} returnKeyType="done" onSubmitEditing={() => (canAdd ? add() : shown.length === 1 ? choose(shown[0].value) : undefined)}
            style={{ flex: 1, color: k.label, fontSize: t.fs(15), paddingVertical: 8 }} />
        </View>
        <IosGroup style={{ marginBottom: 10 }}>
          {canAdd && <IosRow key="__add" compact icon="➕" tint="blue" title={`${tr('Add')} "${q.trim()}"`} onPress={add} chevron={false} />}
          {shown.map((o) => <IosRow key={String(o.value)} compact title={o.label} tick={current === o.value} onPress={() => choose(o.value)} />)}
          {step > 0 && <IosRow key="__skip" compact icon="⏭️" tint="gray" title={trf('No {what}', { what: tr(level.title).toLowerCase() })} onPress={skip} chevron={false} />}
        </IosGroup>
        {!options.length && !needle && <Text style={{ color: k.secondary, fontSize: t.fs(12.5), textAlign: 'center', marginBottom: 10 }}>{tr('Nothing here yet. Type a name above to add the first one.')}</Text>}
        <IosButton title={pathText(draft) ? `${tr('Done')}: ${pathText(draft)}` : 'Done'} onPress={done} />
      </View>
    </Sheet>
  );
}

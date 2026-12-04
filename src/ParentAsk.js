/**
 * Asked when a new main category or sub-category is created: which category a main category belongs to, and which main category and category a
 * sub-category belongs to (src/categoryTree.js keeps the answer). Starts from what is already chosen on the entry. "Skip" saves it with no parent.
 */
import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { Sheet } from './ui';
import { IosButton } from './iosKit';
import { Chip, ChipRow } from './kit/Chip';
import { useTheme } from './theme';
import { tr, trf } from './i18n';
import { withIcon } from './categoryIcons';
import { filterMains, filterSubs } from './categoryTree';

/** kind: 'main' | 'sub'; categories / mains: the names to choose from; initial: { category, main }; onSave({ category, main }); onSkip(). */
export default function ParentAsk({ visible, kind, name, categories, mains, subs, ex, initial, onSave, onSkip, onClose }) {
  const t = useTheme();
  const k = t.iosTok;
  const [category, setCategory] = useState('');
  const [main, setMain] = useState('');
  const [sub, setSub] = useState('');
  useEffect(() => { if (visible) { setCategory((initial && initial.category) || ''); setMain((initial && initial.main) || ''); setSub((initial && initial.sub) || ''); } }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const needMain = (kind === 'sub' || kind === 'super') && (mains || []).length > 0;
  const needSub = kind === 'super' && (subs || []).length > 0;
  // Only what belongs to the chosen category is offered (and, for a super sub-category, only the sub-categories of the chosen main category).
  const mainList = category ? filterMains(ex, (mains || []).map((value) => ({ value })), category).map((o) => o.value) : [];
  const subList = category ? filterSubs(ex, (subs || []).map((value) => ({ value })), { main, category }).map((o) => o.value) : [];
  const ready = !!category && (!needMain || mainList.length === 0 || !!main) && (!needSub || subList.length === 0 || !!sub);
  return (
    <Sheet visible={visible} onClose={onClose} title={kind === 'super' ? 'Where does this super sub-category belong?' : kind === 'sub' ? 'Where does this sub-category belong?' : 'Where does this main category belong?'}>
      <View>
        <Text style={{ color: k.label, fontSize: t.fs(15), fontWeight: '700', marginBottom: 8 }}>{name}</Text>
        <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{tr('Category')}</Text>
        <ChipRow wrap style={{ marginBottom: 10 }}>{(categories || []).map((c) => <Chip key={c} label={withIcon(c)} selected={category === c} onPress={() => { setCategory(c); setMain(''); setSub(''); }} />)}</ChipRow>
        {needMain && !!category && (
          <>
            <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{tr('Main category')}</Text>
            {!mainList.length && <Text style={{ color: k.secondary, fontSize: t.fs(12), marginBottom: 8 }}>{tr('Nothing is saved under this category yet.')}</Text>}
            <ChipRow wrap style={{ marginBottom: 10 }}>{mainList.map((m) => <Chip key={m} label={withIcon(m)} selected={main === m} onPress={() => { setMain(m); setSub(''); }} />)}</ChipRow>
          </>
        )}
        {needSub && !!category && (
          <>
            <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{tr('Sub-category')}</Text>
            <ChipRow wrap style={{ marginBottom: 10 }}>{subList.map((m) => <Chip key={m} label={withIcon(m)} selected={sub === m} onPress={() => setSub(m)} />)}</ChipRow>
          </>
        )}
        {!(categories || []).length && <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 10 }}>{tr('You have no categories yet. Add one first, or skip.')}</Text>}
        <IosButton title="Save" disabled={!ready} onPress={() => onSave({ category, main, sub })} />
        <ChipRow style={{ justifyContent: 'center', marginTop: 10 }}><Chip label={trf('Skip: no {what}', { what: tr(kind === 'main' ? 'category' : 'parent') })} onPress={onSkip} /></ChipRow>
      </View>
    </Sheet>
  );
}

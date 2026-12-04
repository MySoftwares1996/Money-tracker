/**
 * Daily Expenses > Settings > Reset Daily Expenses. Lists what goes and what stays, makes a backup first (into the folders chosen in Backup & restore) (or, if that
 * cannot be done, offers "Reset without a backup" as a separate choice), asks for the word RESET, then writes the fresh-install
 * Daily Expenses data back (resetExpenses in src/expensesStageBCore.js). It never runs by itself.
 */
import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { Sheet, P, Small, Field } from './ui';
import { Btn } from './iosMoney';
import { useTheme } from './theme';
import { useStore } from './store';
import { DEFAULT_DB } from './storeCore';
import { tr, trf } from './i18n';
import { quiet } from './errorLog';
import { backUpNow } from './autoBackup';
import { syncExpenseReview } from './expenseReview';
import { syncRecurringReminders } from './expenseChores';
import { useExpensesLook } from './expensesLook';
import { RESET_GOES, RESET_STAYS, resetWordOk, resetExpenses } from './expensesStageBCore';

export default function ResetExpensesSheet({ visible, onClose, smsOn, smsFromText, onReadAgain }) {
  const t = useTheme();
  const L = useExpensesLook();
  const { data, update } = useStore();
  const [step, setStep] = useState('list');     // list | backing | failed | type | done
  const [why, setWhy] = useState('');
  const [typed, setTyped] = useState('');
  const close = () => { setStep('list'); setTyped(''); setWhy(''); onClose(); };

  const backUp = async () => {
    setStep('backing');
    const r = await backUpNow(data, { interactive: true });
    if (r.ok) setStep('type'); else { setWhy(r.error || ''); setStep('failed'); }
  };
  const doReset = () => {
    update((db) => resetExpenses(db, DEFAULT_DB.expenses));
    syncExpenseReview([], { enabled: false }).catch(quiet('ResetExpenses'));
    syncRecurringReminders([]).catch(quiet('ResetExpenses'));
    setStep('done');
  };

  const bullet = (s, k, color) => <Text key={s} style={{ color: color || L.ink, fontSize: t.fs(14.5), marginBottom: 6 }}>{`• ${tr(s)}`}</Text>;
  return (
    <Sheet visible={visible} onClose={close} title="Reset Daily Expenses" full>
      {step === 'list' && (
        <View>
          <Text accessibilityRole="header" style={{ color: L.danger, fontSize: t.fs(16), fontWeight: '800', marginBottom: 8 }}>{tr('This deletes')}</Text>
          {RESET_GOES.map((s) => bullet(s, 'g', L.ink))}
          <Text accessibilityRole="header" style={{ color: L.moneyIn, fontSize: t.fs(16), fontWeight: '800', marginTop: 12, marginBottom: 8 }}>{tr('This stays')}</Text>
          {RESET_STAYS.map((s) => bullet(s, 's', L.ink))}
          <P dim style={{ marginTop: 10, marginBottom: 14 }}>A backup is made first, into the folders you chose in Backup & restore. You will type RESET to confirm.</P>
          <Btn kind="danger" title="Back up, then continue" onPress={backUp} />
          <Btn kind="plain" title="Cancel" onPress={close} />
        </View>
      )}
      {step === 'backing' && <P dim style={{ marginVertical: 24, textAlign: 'center' }}>Backing up…</P>}
      {step === 'failed' && (
        <View>
          <Text style={{ color: L.danger, fontSize: t.fs(16), fontWeight: '800', marginBottom: 6 }}>{tr('The backup did not finish')}</Text>
          {!!why && <Small style={{ marginBottom: 10 }}>{why}</Small>}
          <P dim style={{ marginBottom: 14 }}>Nothing has been deleted. Try the backup again, or reset without one if you are sure.</P>
          <Btn title="Try the backup again" onPress={backUp} />
          <Btn kind="danger" title="Reset without a backup" onPress={() => setStep('type')} style={{ marginTop: 10 }} />
          <Btn kind="plain" title="Cancel" onPress={close} />
        </View>
      )}
      {step === 'type' && (
        <View>
          <P style={{ marginBottom: 10 }}>Type RESET to delete the Daily Expenses data.</P>
          <Field label="Type RESET" value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} placeholder="RESET" />
          <Btn kind="danger" title="Reset Daily Expenses" disabled={!resetWordOk(typed)} onPress={doReset} />
          <Btn kind="plain" title="Cancel" onPress={close} />
        </View>
      )}
      {step === 'done' && (
        <View>
          <Text style={{ color: L.moneyIn, fontSize: t.fs(16), fontWeight: '800', marginBottom: 8 }}>{tr('Daily Expenses is reset')}</Text>
          <P dim style={{ marginBottom: 14 }}>Bank messages can be read again.</P>
          {smsOn && <Btn title={trf('Read messages again from {date}', { date: smsFromText })} onPress={() => { close(); onReadAgain && onReadAgain(); }} />}
          <Btn kind="plain" title="Done" onPress={close} />
        </View>
      )}
    </Sheet>
  );
}

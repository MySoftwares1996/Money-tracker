/**
 * "Update balance" for a bank or credit card account in Daily Expenses > Manage: ask the bank by SMS banking or a missed call
 * (the app only opens Messages / the dialler), then bring the reply here (copied or pasted) or type the figure. See src/balanceCore.js.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Linking } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Sheet, Field, Small } from './ui';
import { Btn } from './iosMoney';
import { IosGroup, IosRow } from './iosKit';
import { alertTr } from './alertTr';
import { quiet } from './errorLog';
import { useTheme } from './theme';
import { inr } from './store';
import { tr, trf } from './i18n';
import { helpFor, smsUrl, telUrl, balanceFromReply, typedAmount, targetFor, withBalance, withHelp } from './balanceCore';

export default function BalanceSheet({ account, current = 0, update, onClose, onEdit }) {
  const t = useTheme();
  const [step, setStep] = useState('menu');     // menu | paste | type | numbers | found
  const [text, setText] = useState('');
  const [found, setFound] = useState(null);     // { amount, asOf, from }
  const [nums, setNums] = useState({ smsNumber: '', smsText: '', callNumber: '' });
  useEffect(() => { setStep('menu'); setText(''); setFound(null); }, [account?.id]);
  if (!account) return null;
  const help = helpFor(account);
  const credit = /credit/i.test(account.kind || '');
  const open = (url) => Linking.openURL(url).catch((e) => { quiet('BalanceSheet')(e); alertTr('Could not open', 'This phone could not open that. Check the number and try again.'); });

  const askSms = () => (help.smsNumber ? open(smsUrl(help.smsNumber, help.smsText)) : setStep('numbers'));
  const askCall = () => (help.callNumber ? open(telUrl(help.callNumber)) : setStep('numbers'));
  const read = (raw, from) => {
    const r = balanceFromReply(raw);
    if (!r) return alertTr('No balance found', 'That message has no balance in it. Copy the bank\'s reply (the one with the balance) and try again.');
    setFound({ amount: r.amount, asOf: r.asOf, from }); setStep('found');
  };
  const useCopied = async () => {
    try {
      const s = await Clipboard.getStringAsync();
      if (!s || !s.trim()) return alertTr('Nothing copied', 'Copy the bank\'s reply first, then come back and tap this.');
      read(s, 'message');
    } catch (e) { quiet('BalanceSheet')(e); }
  };
  const readTyped = () => {
    const n = typedAmount(text);
    if (n == null) return alertTr('Check the amount', 'Type the balance as a number, for example 18642.55');
    setFound({ amount: n, asOf: '', from: 'typed' }); setStep('found');
  };
  const apply = () => {
    const target = targetFor(account, found.amount);
    update((db) => withBalance(db, account.id, current, target, found.from));
    onClose();
  };
  const saveNums = () => {
    update((db) => withHelp(db, account.id, nums));
    setStep('menu');
  };

  const title = account.name;
  return (
    <Sheet visible onClose={onClose} title={title}>
      {step === 'menu' && (
        <View>
          <Small style={{ marginBottom: 10 }}>{`${tr(credit ? 'Owed now' : 'Balance now')}: ${inr(credit ? Math.abs(Math.min(0, current)) : current)}`}</Small>
          <IosGroup title="Ask the bank">
            <IosRow icon="chat" tint="green" title="Send an SMS to the bank" subtitle={help.smsNumber ? `${help.smsNumber} · “${help.smsText}”` : 'Add the bank\'s SMS banking number'} onPress={askSms} />
            <IosRow icon="call" tint="teal" title="Give a missed call" subtitle={help.callNumber || 'Add the bank\'s missed call number'} onPress={askCall} />
          </IosGroup>
          <IosGroup title="Then bring the reply here" footer="The app never reads your messages. You copy or paste the one you choose.">
            <IosRow icon="doc" tint="blue" title="Use the copied message" subtitle="Copy the bank's reply, come back, tap" onPress={useCopied} />
            <IosRow icon="pencil" tint="indigo" title="Paste a message" onPress={() => { setText(''); setStep('paste'); }} />
            <IosRow icon="keypad" tint="gray" title="Type the balance" onPress={() => { setText(''); setStep('type'); }} />
          </IosGroup>
          {!!help.register && <Small style={{ marginBottom: 10 }}>{`${tr('If SMS banking is not on yet, send this first to')} ${help.registerNumber}: ${help.register}`}</Small>}
          <IosGroup>
            <IosRow title="Bank numbers" subtitle="Change the number or the text" onPress={() => { setNums({ smsNumber: help.smsNumber, smsText: help.smsText, callNumber: help.callNumber }); setStep('numbers'); }} />
            <IosRow title="Edit account" onPress={() => onEdit(account)} />
          </IosGroup>
        </View>
      )}

      {step === 'paste' && (
        <View>
          <Field label="Paste the bank's reply here" value={text} onChangeText={setText} multiline placeholder="Avl Bal in A/c XX1234 is INR 18,642.55" />
          <Btn title="Read the balance" onPress={() => read(text, 'message')} disabled={!text.trim()} />
          <Btn title="Back" kind="plain" onPress={() => setStep('menu')} />
        </View>
      )}

      {step === 'type' && (
        <View>
          <Field label="Balance" value={text} onChangeText={setText} keyboardType="decimal-pad" placeholder="18642.55" />
          <Btn title="Continue" onPress={readTyped} disabled={!text.trim()} />
          <Btn title="Back" kind="plain" onPress={() => setStep('menu')} />
        </View>
      )}

      {step === 'numbers' && (
        <View>
          <Small style={{ marginBottom: 8 }}>Saved for this account. Check them with your bank: numbers can change.</Small>
          <Field label="SMS banking number" value={nums.smsNumber} onChangeText={(v) => setNums({ ...nums, smsNumber: v })} keyboardType="phone-pad" />
          <Field label="SMS text" value={nums.smsText} onChangeText={(v) => setNums({ ...nums, smsText: v })} autoCapitalize="none" />
          <Field label="Missed call number" value={nums.callNumber} onChangeText={(v) => setNums({ ...nums, callNumber: v })} keyboardType="phone-pad" />
          <Btn title="Save" onPress={saveNums} />
          <Btn title="Back" kind="plain" onPress={() => setStep('menu')} />
        </View>
      )}

      {step === 'found' && !!found && (
        <View>
          <IosGroup title="Balance found">
            <IosRow title="Account" value={account.name} chevron={false} />
            <IosRow title={credit ? 'Owed' : 'Balance'} value={inr(found.amount)} chevron={false} />
            {!!found.asOf && <IosRow title="As of" value={found.asOf} chevron={false} />}
            <IosRow title="Change" value={`${found.amount - (credit ? Math.abs(Math.min(0, current)) : current) >= 0 ? '+' : '−'}${inr(Math.abs(found.amount - (credit ? Math.abs(Math.min(0, current)) : current)))}`} chevron={false} />
          </IosGroup>
          <Btn title={trf('Set balance to {amount}', { amount: inr(found.amount) })} onPress={apply} />
          <Btn title="Cancel" kind="plain" onPress={() => setStep('menu')} />
          <Small style={{ textAlign: 'center' }}>Your entries stay as they are; only the starting figure moves so the balance matches.</Small>
        </View>
      )}
    </Sheet>
  );
}

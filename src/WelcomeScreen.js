/**
 * The first screen of a fresh install: "Start fresh" or "Restore from backup". Shown over the whole app until one is chosen
 * (src/welcomeCore.js says when). A restore here replaces the empty app with the backup: entries, accounts, loans, Investments
 * and every setting, the same restore as Settings > Backup, without the "add what is missing" choice (there is nothing to keep).
 */
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from './store';
import { useTheme } from './theme';
import { useExpensesLook } from './expensesLook';
import { tr } from './i18n';
import { alertTr } from './alertTr';
import { quiet } from './errorLog';
import { pickJsonBackupText, withPhotosRestored } from './jsonBackup';
import { parseBackupText, backupSummary, restoreBackup } from './jsonBackupCore';
import { checkIntegrity } from './backupSchedule';
import { restorePhoneLocal, cardsRestoreResult } from './autoBackup';
import { restoreCardsWords } from './cardsBackupCore';
import { restoreLine } from './welcomeCore';

function Choice({ icon, title, text, onPress, disabled }) {
  const t = useTheme();
  const L = useExpensesLook();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${text}`} onPress={onPress} disabled={disabled}
      style={({ pressed }) => ({ backgroundColor: L.card, borderRadius: 28, paddingHorizontal: 22, paddingVertical: 20, marginBottom: 18, opacity: disabled ? 0.5 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
        <Text style={{ fontSize: t.fs(24), marginRight: 12 }}>{icon}</Text>
        <Text style={{ color: L.ink, fontSize: t.fs(22), fontWeight: '500', flexShrink: 1 }}>{title}</Text>
      </View>
      <Text style={{ color: L.secondary, fontSize: t.fs(15.5), lineHeight: t.fs(22) }}>{text}</Text>
    </Pressable>
  );
}

export default function WelcomeScreen() {
  const t = useTheme();
  const L = useExpensesLook();
  const insets = useSafeAreaInsets();
  const { update } = useStore();
  const [busy, setBusy] = useState(false);

  const done = () => update({ settings: { welcomeDone: true } });

  const restore = async () => {
    let text;
    try { text = await pickJsonBackupText(); } catch (e) { quiet('Welcome')(e); return alertTr('Could not open the file', e?.message || 'Try again.'); }
    if (text == null) return undefined;
    const parsed = parseBackupText(text);
    if (parsed.error) return alertTr('Cannot restore', parsed.error);
    if (parsed.backup.portfolioOnly) {   // an Investment Tracker file: only Investments comes back
      setBusy(true);
      try { await restorePhoneLocal(parsed.backup.local, 'replace'); done(); alertTr('Restored', 'Your investments are back. Open Investments to see them.'); }
      catch (e) { alertTr('Restore failed', e?.message || 'Try again.'); } finally { setBusy(false); }
      return undefined;
    }
    const sound = checkIntegrity(parsed.backup);
    if (!sound.ok) return alertTr('Cannot restore', `This backup file is damaged (${sound.problem}). Nothing was changed. Try an earlier backup.`);
    const sum = backupSummary(parsed.backup);
    return alertTr('Restore this backup?', `${restoreLine(sum)}\n\n${tr('Everything in it comes back as it was.')}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Restore',
        onPress: async () => {
          setBusy(true);
          try {
            const restored = await withPhotosRestored(parsed.backup);
            update((db) => restoreBackup(db, restored, 'replace'));
            if (restored.full) await restorePhoneLocal(restored.local, 'replace');
            const cardWords = restored.full ? restoreCardsWords(cardsRestoreResult()) : '';
            done();
            alertTr('Restored', `${restoreLine(sum)}${cardWords ? `\n\n${tr(cardWords)}` : ''}\n\n${tr('Allow SMS reading and notifications again in Settings: Android never restores permissions from a backup.')}`);
          } catch (e) { quiet('Welcome')(e); alertTr('Restore failed', e?.message || 'Try again.'); } finally { setBusy(false); }
        },
      },
    ]);
  };

  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: L.bg, zIndex: 50, elevation: 50 }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 64, paddingBottom: insets.bottom + 32, paddingHorizontal: 24 }}>
        <Text accessibilityRole="header" style={{ color: L.ink, fontSize: t.fs(40), fontWeight: '600', marginBottom: 14 }}>{tr('Welcome')} 👋</Text>
        <Text style={{ color: L.secondary, fontSize: t.fs(19), lineHeight: t.fs(27), marginBottom: 44 }}>
          {tr('Your expenses, accounts, loans, cards and investments in one place. How would you like to begin?')}
        </Text>
        <Choice icon="✨" title={tr('Start fresh')} disabled={busy} onPress={done}
          text={tr('New setup: add your accounts, then your expenses. You can still restore a backup later in Settings > Backup.')} />
        <Choice icon="♻️" title={tr('Restore from backup')} disabled={busy} onPress={restore}
          text={tr('Pick your backup file (e.g. monthly-expenses-auto-….json on Google Drive or this phone). Your entries, accounts, loans, investments and all settings come back exactly as they were.')} />
        {busy ? <ActivityIndicator style={{ marginBottom: 12 }} color={t.iosTok.blue} accessibilityLabel={tr('Restoring')} /> : null}
        <Text style={{ color: L.secondary, fontSize: t.fs(14), lineHeight: t.fs(20) }}>
          {tr("You'll still be asked to allow SMS reading and notifications afterwards — Android never restores permissions from a backup.")}
        </Text>
      </ScrollView>
    </View>
  );
}

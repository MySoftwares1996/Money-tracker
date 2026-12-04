/**
 * Ringtone registry.
 *
 * Android fixes a notification channel's sound at creation time and refuses to
 * change it afterwards, so "let the user pick a ringtone" really means "create
 * one channel per (group, ringtone) pair and schedule onto the right one".
 * ensureChannel() does that lazily and returns the channel id to schedule with.
 *
 * The .wav files live in assets/sounds and are copied into res/raw at prebuild
 * by the expo-notifications plugin entry in app.json. Android only accepts
 * lowercase a-z, 0-9 and underscore in res/raw file names - keep it that way.
 */
import { Platform } from 'react-native';
import { quiet } from './errorLog';
import * as Notifications from 'expo-notifications';
import { CHANNEL_GROUPS, groupOf } from './channelCore';

export const RINGTONES = [
  // 'default' is the app's own gentle Calm (1.2.2; it was the Bell), for notifications and alarms alike (AlarmRingService);
  // 'system' is the explicit way back to the phone's own sound.
  { id: 'default', label: 'App default (Calm)', file: 'calm.wav', asset: require('../assets/sounds/calm.wav') },
  { id: 'calm',    label: 'Calm',           file: 'calm.wav',   asset: require('../assets/sounds/calm.wav') },
  { id: 'dawn',    label: 'Dawn',           file: 'dawn.wav',   asset: require('../assets/sounds/dawn.wav') },
  { id: 'system',  label: "Phone's sound",  file: null,         asset: null },
  { id: 'chime',   label: 'Chime',          file: 'chime.wav',  asset: require('../assets/sounds/chime.wav') },
  { id: 'bell',    label: 'Bell',           file: 'bell.wav',   asset: require('../assets/sounds/bell.wav') },
  { id: 'ping',    label: 'Ping',           file: 'ping.wav',   asset: require('../assets/sounds/ping.wav') },
  { id: 'drop',    label: 'Water drop',     file: 'drop.wav',   asset: require('../assets/sounds/drop.wav') },
  { id: 'alarm',   label: 'Alarm',          file: 'alarm.wav',  asset: require('../assets/sounds/alarm.wav') },
  { id: 'silent',  label: 'Silent',         file: null,         asset: null, silent: true },
];

export const ringtoneById = (id) => RINGTONES.find((r) => r.id === id) || RINGTONES[0];
export const ringtoneLabel = (id) => ringtoneById(id).label;

/** Importance and vibration differ per group (src/channelCore.js), the sound is what the user picks. */
const IMPORTANCE = { MAX: Notifications.AndroidImportance.MAX, HIGH: Notifications.AndroidImportance.HIGH, DEFAULT: Notifications.AndroidImportance.DEFAULT };

/**
 * The "System default" channels got a _v2 id: Android never lets a channel change its sound,
 * and the first ones were created with sound: 'default', which expo-notifications reads as a
 * file named "default" (logging "Custom sound 'default' not found"). A new id makes a clean channel.
 */
/**
 * Android never changes a channel's sound, so a new sound needs a new channel id: 'default' is on _v5 (it became the gentle Calm in
 * 1.2.2; _v4 had the Bell), 'system' on _v4, every other tone on _v3.
 */
const toneVersion = (ringtoneId) => (ringtoneId === 'default' ? 'v5' : ringtoneId === 'system' ? 'v4' : 'v3');
export const channelIdFor = (group, ringtoneId = 'default') => `${groupOf(group)}__${ringtoneId}_${toneVersion(ringtoneId)}`;     // _v3: clean channels that no longer go through Do Not Disturb (Android keeps a channel's old settings)     // _v3: clean channels that no longer go through Do Not Disturb (Android keeps a channel's old settings)

const created = new Set();

/**
 * Create (once) and return the channel id carrying this ringtone.
 * Safe to call on every schedule - it short-circuits after the first time.
 */
export async function ensureChannel(group, ringtoneId = 'default') {
  const id = channelIdFor(group, ringtoneId);
  if (Platform.OS !== 'android') return id;
  if (created.has(id)) return id;

  const g = CHANNEL_GROUPS[groupOf(group)];
  const tone = ringtoneById(ringtoneId);
  // The phone-sound channels this app default used to ride on (_v3) are removed, so only the Bell ones remain.
  if (ringtoneId === 'default') {
    // The older app-default channels (the phone sound _v3, the Bell _v4) are removed, so only the gentle Calm ones remain.
    await Notifications.deleteNotificationChannelAsync(`${groupOf(group)}__default_v3`).catch(quiet('ringtones'));
    await Notifications.deleteNotificationChannelAsync(`${groupOf(group)}__default_v4`).catch(quiet('ringtones'));
  }

  try {
    const channel = {
      name: `${g.name} - ${tone.label}`,
      importance: tone.silent ? Notifications.AndroidImportance.LOW : IMPORTANCE[g.importance],
      vibrationPattern: g.vibrationPattern,
      enableVibrate: !tone.silent,
      bypassDnd: g.bypassDnd && !tone.silent,
    };
    // null = silent, a file name = that bundled sound, and no `sound` key at all = the phone's default.
    if (tone.silent) channel.sound = null;
    else if (tone.file) channel.sound = tone.file;
    await Notifications.setNotificationChannelAsync(id, channel);
    created.add(id);
  } catch (e) {
    console.warn('channel create failed', id, e?.message);
  }
  return id;
}

/** Warm the channels the user has actually chosen, so the first alert is instant. */
export async function ensureSelectedChannels(settings = {}) {
  const r = settings.ringtones || {};
  await ensureChannel('reminders', r.task || 'default');
  await ensureChannel('digests', r.task || 'default');
  await ensureChannel('alarms', r.attendance || 'default');
  await ensureChannel('attendance', r.attendance || 'default');
}

/* ---------- in-app preview ---------- */

let player = null;

/** Play a ringtone through the speaker so the user can audition it in Settings. */
export async function previewRingtone(ringtoneId, { loop = false } = {}) {
  const tone = ringtoneById(ringtoneId);
  await stopPreview();
  if (!tone.asset) return false;               // the phone's sound / silent: nothing to preview
  try {
    const { createAudioPlayer, setAudioModeAsync } = require('expo-audio');
    await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false }).catch(quiet('ringtones'));
    player = createAudioPlayer(tone.asset);
    player.loop = loop;
    player.play();
    return true;
  } catch (e) {
    console.warn('preview failed', e?.message);
    player = null;
    return false;
  }
}

export async function stopPreview() {
  if (!player) return;
  try { player.pause?.(); player.remove?.(); } catch (e) { quiet('ringtones')(e);}
  player = null;
}

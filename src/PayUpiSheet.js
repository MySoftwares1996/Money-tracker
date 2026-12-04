/**
 * "Pay with UPI": who gets the money, four ways: a UPI id, a mobile number (and the UPI app they use), a contact of this phone, or a payment
 * QR scanned with the camera (or a QR photo from the gallery). The answer is a UPI id (and the name) handed to `onChoose(upi, name)`.
 * Contacts and the camera need the newer app version; on an older one those two tabs say so. Nothing is read or stored without a tap.
 */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Sheet, Field, Small, P } from './ui';
import { Btn } from './iosMoney';
import { IosSegmented, IosGroup, IosRow } from './iosKit';
import { alertTr } from './alertTr';
import { quiet } from './errorLog';
import { useTheme } from './theme';
import { tr, trf } from './i18n';
import { inr } from './store';
import { PHONE_HANDLES, cleanMobile, phoneToUpi, parseUpiQr } from './txnUpiCore';
import { isValidUpi } from './shopCore';

// The camera and the contacts are added natively: an app version without them still opens this sheet (those tabs then explain).
let CameraMod = null; let ContactsMod = null;
try { CameraMod = require('expo-camera'); } catch (e) { CameraMod = null; }
try { ContactsMod = require('expo-contacts'); } catch (e) { ContactsMod = null; }

export default function PayUpiSheet({ visible, name, amount, initialUpi = '', onClose, onChoose }) {
  const t = useTheme();
  const k = t.iosTok;
  const [tab, setTab] = useState('id');
  const [upi, setUpi] = useState(initialUpi);
  const [mobile, setMobile] = useState('');
  const [app, setApp] = useState('phonepe');
  const [other, setOther] = useState('');
  const [scanned, setScanned] = useState(null);         // what the last QR said
  const [cameraOn, setCameraOn] = useState(false);
  const seen = useRef('');
  useEffect(() => { if (visible) { setTab('id'); setUpi(initialUpi); setScanned(null); setCameraOn(false); seen.current = ''; } }, [visible]);   // eslint-disable-line react-hooks/exhaustive-deps

  const camPerm = CameraMod?.useCameraPermissions ? CameraMod.useCameraPermissions() : [null, async () => null];
  const [perm, askPerm] = camPerm;
  const hasCamera = !!CameraMod?.CameraView;
  const hasContacts = !!ContactsMod?.presentContactPickerAsync;

  const handle = app === 'other' ? other : PHONE_HANDLES.find((x) => x.key === app)?.handle;
  const fromPhone = phoneToUpi(mobile, handle);

  // The phone's own contact picker: the app is given only the one contact the person taps (no permission to read all contacts is asked or held).
  const pickContact = async () => {
    if (!hasContacts) return;
    try {
      const c = await ContactsMod.presentContactPickerAsync();
      if (!c) return;
      const num = (c.phoneNumbers || []).map((x) => cleanMobile(x.number || x.digits)).find(Boolean);
      if (!num) return alertTr('No mobile number', 'That contact has no mobile number. Pick another, or type the number.');
      setMobile(num); setTab('phone');
    } catch (e) { quiet('PayUpiSheet')(e); alertTr('Could not open contacts'); }
  };

  const gotQr = (text) => {
    const r = parseUpiQr(text);
    if (!r) return alertTr('Not a payment QR', 'This QR is not a UPI payment code. Point at the shop\'s payment QR.');
    setScanned(r); setCameraOn(false);
  };
  const onScan = ({ data }) => { if (seen.current === data) return; seen.current = data; gotQr(data); };
  const fromGallery = async () => {
    if (!CameraMod?.scanFromURLAsync && !CameraMod?.Camera?.scanFromURLAsync) return alertTr('Needs the newer app version');
    try {
      const pick = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (pick.canceled || !pick.assets?.[0]?.uri) return;
      const scan = CameraMod.scanFromURLAsync || CameraMod.Camera.scanFromURLAsync;
      const found = await scan(pick.assets[0].uri, ['qr']);
      if (!found || !found.length) return alertTr('No QR found', 'No QR code was found in that photo.');
      gotQr(found[0].data);
    } catch (e) { quiet('PayUpiSheet')(e); alertTr('Could not read that photo'); }
  };

  const go = (id, who) => { if (isValidUpi(id)) onChoose(id, who || ''); };
  const needNew = (what) => <P dim>{trf('{what} needs the newer version of the app. Install the latest update, or use the UPI id or phone number.', { what: tr(what) })}</P>;

  return (
    <Sheet visible={visible} onClose={onClose} title="Pay with UPI" full>
      <Small style={{ marginBottom: 8 }}>{`${name} · ${inr(amount)}`}</Small>
      <IosSegmented style={{ marginBottom: 12 }} value={tab} onChange={setTab} options={[['id', 'UPI id'], ['phone', 'Phone'], ['contacts', 'Contacts'], ['scan', 'Scan QR']]} />

      {tab === 'id' && (
        <View>
          <Field label="UPI id" value={upi} onChangeText={(v) => setUpi(v.trim())} autoCapitalize="none" autoCorrect={false} placeholder="name@bank" keyboardType="email-address" />
          <Small style={{ marginBottom: 10 }}>The id is on the shop's QR code. It is remembered for next time.</Small>
          <Btn title="Choose a UPI app" onPress={() => (isValidUpi(upi) ? go(upi) : alertTr('Check the UPI id', 'It looks like name@bank.'))} disabled={!upi} />
        </View>
      )}

      {tab === 'phone' && (
        <View>
          <Field label="Mobile number" value={mobile} onChangeText={setMobile} keyboardType="phone-pad" placeholder="98765 43210" maxLength={16} />
          <Small style={{ marginBottom: 6 }}>They use:</Small>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            {[...PHONE_HANDLES, { key: 'other', label: 'Other' }].map((x) => (
              <Pressable key={x.key} accessibilityRole="button" accessibilityState={{ selected: app === x.key }} onPress={() => setApp(x.key)}
                style={{ minHeight: 38, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, backgroundColor: app === x.key ? k.blue : k.fill }}>
                <Text style={{ color: app === x.key ? k.onBlue : k.label, fontWeight: '600', fontSize: t.fs(14) }}>{tr(x.label)}</Text>
              </Pressable>
            ))}
          </View>
          {app === 'other' && <Field label="After the @ (for example ybl)" value={other} onChangeText={setOther} autoCapitalize="none" autoCorrect={false} />}
          <IosGroup><IosRow title="Pays to" value={fromPhone || '—'} chevron={false} /></IosGroup>
          <Small style={{ color: t.dangerText, marginBottom: 10 }}>Check the name your UPI app shows before you enter your PIN. If it is not who you meant, stop.</Small>
          <Btn title="Choose a UPI app" onPress={() => go(fromPhone)} disabled={!fromPhone} />
        </View>
      )}

      {tab === 'contacts' && (
        <View>
          {!hasContacts ? needNew('Contacts') : (
            <>
              <Btn title="Pick a contact" onPress={pickContact} />
              <Small style={{ marginTop: 4 }}>Your phone's own contact list opens. Only the contact you tap is given to the app: it does not read your contacts, and nothing is stored or sent.</Small>
            </>
          )}
        </View>
      )}

      {tab === 'scan' && (
        <View>
          {!hasCamera ? needNew('The QR scanner') : (
            <>
              {cameraOn && perm?.granted ? (
                <View style={{ height: 320, borderRadius: 16, overflow: 'hidden', marginBottom: 10 }}>
                  <CameraMod.CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={onScan} />
                  <View pointerEvents="none" style={{ position: 'absolute', left: '50%', top: '50%', width: 190, height: 190, marginLeft: -95, marginTop: -95, borderWidth: 3, borderColor: k.green, borderRadius: 18 }} />
                </View>
              ) : (
                <Btn title={perm && !perm.granted && perm.canAskAgain === false ? 'Camera is not allowed' : 'Open the camera'} onPress={async () => {
                  if (perm?.granted) return setCameraOn(true);
                  const r = await askPerm();
                  if (r?.granted) setCameraOn(true); else alertTr('Camera is not allowed', 'Allow the camera in the phone settings to scan a QR, or use the gallery photo.');
                }} />
              )}
              {!!scanned && (
                <IosGroup title="Found">
                  <IosRow title={scanned.name || tr('UPI id')} value={scanned.upi} chevron={false} />
                  {scanned.amount > 0 && <IosRow title="Amount in the QR" value={inr(scanned.amount)} chevron={false} />}
                </IosGroup>
              )}
              {!!scanned && <Btn title="Choose a UPI app" onPress={() => go(scanned.upi, scanned.name)} />}
              <Btn title="Pick a QR photo from the gallery" kind="soft" onPress={fromGallery} />
            </>
          )}
        </View>
      )}
      <Btn title="Cancel" kind="soft" onPress={onClose} />
    </Sheet>
  );
}

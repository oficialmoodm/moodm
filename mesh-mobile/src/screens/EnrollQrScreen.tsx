import React, { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { generateMobileKeyPair, parseEnrollmentQrUri } from '../lib/crypto';
import { MeshMobileClient } from '../lib/mesh-mobile-client';
import { saveAuthenticatorVault, type MobileAuthenticatorIdentity } from '../lib/secure-vault';
import { EDITORIAL } from '../theme/editorial';

export function EnrollQrScreen({
  initialQrUri,
  onEnrolled,
  onBack,
}: {
  initialQrUri?: string | null;
  onEnrolled: (identity: MobileAuthenticatorIdentity) => void;
  onBack: () => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [showCamera, setShowCamera] = useState(false);
  const [qrUri, setQrUri] = useState(initialQrUri || '');
  const [accountEmail, setAccountEmail] = useState('');
  const [userId, setUserId] = useState('');
  const [deviceName, setDeviceName] = useState(Platform.OS === 'ios' ? 'iPhone de Moodm' : 'Android de Moodm');
  const [apiUrl, setApiUrl] = useState('https://moodm-accounts.societext.workers.dev');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationCode, setConfirmationCode] = useState<string | null>(null);

  const handleCompleteEnrollment = async () => {
    setError(null);
    const parsed = parseEnrollmentQrUri(qrUri);
    if (!parsed) {
      setError('URI inválida. Escanea un código QR generado por MESH Web (mesh://enroll?ticket=…&secret=…).');
      return;
    }
    if (!userId.trim() || !accountEmail.trim()) {
      setError('Introduce tu correo de Moodm y el ID de usuario de la cuenta.');
      return;
    }

    setBusy(true);
    try {
      const kp = generateMobileKeyPair();
      const platform: 'ios' | 'android' = Platform.OS === 'android' ? 'android' : 'ios';
      const client = new MeshMobileClient(apiUrl);
      const res = await client.completeEnrollment({
        privateKeyHex: kp.privateKeyHex,
        publicKeySpki: kp.publicKeySpkiBase64Url,
        ticketId: parsed.ticketId,
        ephemeralSecret: parsed.ephemeralSecret,
        userId: userId.trim(),
        deviceName: deviceName.trim() || 'Teléfono MESH',
        platform,
      });

      const identity: MobileAuthenticatorIdentity = {
        deviceId: `pending_${parsed.ticketId}`,
        userId: userId.trim(),
        accountEmail: accountEmail.trim().toLowerCase(),
        deviceName: deviceName.trim() || 'Teléfono MESH',
        platform,
        publicKeySpki: kp.publicKeySpkiBase64Url,
        signCounter: 0,
        apiBaseUrl: apiUrl.trim().replace(/\/+$/, ''),
        enrolledAt: new Date().toISOString(),
      };
      await saveAuthenticatorVault(identity, kp.privateKeyHex);
      setConfirmationCode(res.confirmationCode);
      onEnrolled(identity);
    } catch (err) {
      setError((err as Error).message || 'No se pudo completar la vinculación.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.scroll}>
      <View style={styles.topRow}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={20} color={EDITORIAL.ink} />
        </TouchableOpacity>
        <Text style={styles.badge}>VINCULACIÓN CRIPTOGRÁFICA (ECDSA P-256)</Text>
      </View>

      <Text style={styles.title}>Vincular este teléfono</Text>
      <Text style={styles.sub}>
        Genera un par de claves único en almacenamiento seguro y firma la prueba de posesión (PoP) sobre el ticket efímero de MESH Web.
      </Text>

      {confirmationCode ? (
        <View style={styles.confirmCard}>
          <Text style={styles.confirmLabel}>CÓDIGO DE CONFIRMACIÓN</Text>
          <Text style={styles.confirmDigits}>{confirmationCode.split('').join(' ')}</Text>
          <Text style={styles.confirmDesc}>
            Introduce estos 6 dígitos en MESH Web para finalizar el alta y generar tus 8 códigos de recuperación de 100 bits.
          </Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={onBack}>
            <Text style={styles.primaryBtnText}>Volver al inicio</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          {Platform.OS !== 'web' && (
            <View style={{ marginBottom: 16 }}>
              {showCamera && permission?.granted ? (
                <View style={styles.cameraWrap}>
                  <CameraView
                    style={styles.camera}
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onBarcodeScanned={({ data }) => {
                      if (data && parseEnrollmentQrUri(data)) {
                        setQrUri(data);
                        setShowCamera(false);
                      }
                    }}
                  />
                  <TouchableOpacity style={styles.closeCamBtn} onPress={() => setShowCamera(false)}>
                    <Text style={{ color: '#fff', fontWeight: '600', fontSize: 12 }}>Cerrar cámara</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.outlineBtn}
                  onPress={async () => {
                    if (!permission?.granted) {
                      const res = await requestPermission();
                      if (!res.granted) return;
                    }
                    setShowCamera(true);
                  }}
                >
                  <Ionicons name="qr-code-outline" size={18} color={EDITORIAL.ink} />
                  <Text style={styles.outlineBtnText}>Abrir cámara para escanear QR</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          <Text style={styles.fieldLabel}>URI del QR (mesh://enroll?ticket=…&secret=…)</Text>
          <TextInput
            style={[styles.input, { fontFamily: EDITORIAL.mono, fontSize: 12 }]}
            placeholder="mesh://enroll?ticket=met_...&secret=..."
            placeholderTextColor={EDITORIAL.inkSubtle}
            value={qrUri}
            onChangeText={setQrUri}
            autoCapitalize="none"
          />

          <Text style={styles.fieldLabel}>Correo de tu cuenta Moodm</Text>
          <TextInput
            style={styles.input}
            placeholder="tu@moodm.app"
            placeholderTextColor={EDITORIAL.inkSubtle}
            value={accountEmail}
            onChangeText={setAccountEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />

          <Text style={styles.fieldLabel}>ID de usuario (userId)</Text>
          <TextInput
            style={[styles.input, { fontFamily: EDITORIAL.mono, fontSize: 12 }]}
            placeholder="usr_..."
            placeholderTextColor={EDITORIAL.inkSubtle}
            value={userId}
            onChangeText={setUserId}
            autoCapitalize="none"
          />

          <Text style={styles.fieldLabel}>Nombre de este dispositivo</Text>
          <TextInput
            style={styles.input}
            value={deviceName}
            onChangeText={setDeviceName}
          />

          <Text style={styles.fieldLabel}>Autoridad MESH</Text>
          <TextInput
            style={[styles.input, { fontFamily: EDITORIAL.mono, fontSize: 12 }]}
            value={apiUrl}
            onChangeText={setApiUrl}
            autoCapitalize="none"
          />

          {error && <Text style={styles.errorText}>{error}</Text>}

          <TouchableOpacity
            style={[styles.primaryBtn, busy && { opacity: 0.5 }]}
            disabled={busy}
            onPress={handleCompleteEnrollment}
          >
            <Text style={styles.primaryBtnText}>
              {busy ? 'Generando clave y firmando PoP…' : 'Vincular con clave P-256  →'}
            </Text>
          </TouchableOpacity>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: EDITORIAL.paper },
  scroll: { paddingTop: 56, paddingHorizontal: 22, paddingBottom: 40 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: EDITORIAL.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: EDITORIAL.paperCard,
  },
  badge: { fontSize: 10, letterSpacing: 1.3, color: EDITORIAL.inkMuted, fontWeight: '600' },
  title: { fontFamily: EDITORIAL.serif, fontSize: 32, color: EDITORIAL.ink, marginBottom: 8 },
  sub: { fontSize: 13.5, lineHeight: 20, color: EDITORIAL.inkMuted, marginBottom: 20 },
  cameraWrap: { height: 240, borderRadius: 16, overflow: 'hidden', position: 'relative' },
  camera: { flex: 1 },
  closeCamBtn: {
    position: 'absolute',
    bottom: 12,
    alignSelf: 'center',
    backgroundColor: 'rgba(18,18,18,0.8)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: EDITORIAL.borderStrong,
    backgroundColor: EDITORIAL.paperCard,
  },
  outlineBtnText: { fontSize: 13.5, fontWeight: '600', color: EDITORIAL.ink },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: EDITORIAL.ink, marginBottom: 6, marginTop: 10 },
  input: {
    backgroundColor: EDITORIAL.paperElevated,
    borderWidth: 1,
    borderColor: EDITORIAL.borderStrong,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    color: EDITORIAL.ink,
  },
  errorText: {
    marginTop: 14,
    backgroundColor: EDITORIAL.dangerBg,
    color: EDITORIAL.danger,
    padding: 12,
    borderRadius: 10,
    fontSize: 12.5,
  },
  primaryBtn: {
    marginTop: 20,
    backgroundColor: EDITORIAL.obsidian,
    paddingVertical: 15,
    borderRadius: 999,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '600', fontSize: 14 },
  confirmCard: {
    backgroundColor: EDITORIAL.paperCard,
    borderWidth: 1,
    borderColor: EDITORIAL.borderStrong,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
  },
  confirmLabel: { fontSize: 11, letterSpacing: 1.5, color: EDITORIAL.inkMuted, fontWeight: '600' },
  confirmDigits: {
    fontFamily: EDITORIAL.mono,
    fontSize: 34,
    fontWeight: '700',
    color: EDITORIAL.ink,
    marginVertical: 16,
  },
  confirmDesc: { fontSize: 13, textAlign: 'center', color: EDITORIAL.inkMuted, lineHeight: 19 },
});

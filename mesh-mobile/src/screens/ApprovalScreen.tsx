import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { MobilePendingChallenge } from '../lib/mesh-mobile-client';
import { EDITORIAL } from '../theme/editorial';

export function ApprovalScreen({
  challenge,
  onApprove,
  onDeny,
  onBack,
  busy,
  error,
}: {
  challenge: MobilePendingChallenge;
  onApprove: (matchCode: string) => Promise<void>;
  onDeny: () => Promise<void>;
  onBack: () => void;
  busy: boolean;
  error: string | null;
}) {
  const [code, setCode] = useState(challenge.demoMatchCode || '');
  const digits = Array.from({ length: 6 }, (_, i) => code[i] || '');

  return (
    <View style={styles.root}>
      <View style={styles.topRow}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={20} color={EDITORIAL.ink} />
        </TouchableOpacity>
        <View style={styles.pill}>
          <View style={styles.dot} />
          <Text style={styles.pillText}>Solicitud de inicio de sesión</Text>
        </View>
      </View>

      <Text style={styles.title}>¿Aprobar este dispositivo?</Text>
      <Text style={styles.sub}>
        Introduce el código de 6 dígitos que aparece en la pantalla del equipo solicitante y autoriza con biometría.
      </Text>

      <View style={styles.darkDeviceCard}>
        <Ionicons name="desktop-outline" size={26} color="#FFFFFF" />
        <View style={{ flex: 1 }}>
          <Text style={styles.deviceTitle}>{challenge.requestingDeviceLabel}</Text>
          <Text style={styles.deviceSub}>
            {challenge.requestingPlatform.toUpperCase()} · {challenge.locationHint}
          </Text>
        </View>
      </View>

      <Text style={styles.label}>CÓDIGO DE VERIFICACIÓN (6 DÍGITOS)</Text>
      <View style={styles.digitRow}>
        {digits.map((d, idx) => (
          <View key={idx} style={styles.digitBox}>
            <Text style={styles.digitText}>{d || '·'}</Text>
          </View>
        ))}
      </View>

      <TextInput
        style={styles.input}
        keyboardType="number-pad"
        maxLength={6}
        placeholder="748291"
        placeholderTextColor={EDITORIAL.inkSubtle}
        value={code}
        onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
      />

      {error && <Text style={styles.errorText}>{error}</Text>}

      <View style={styles.btnRow}>
        <TouchableOpacity
          style={[styles.primaryBtn, (busy || code.length !== 6) && { opacity: 0.45 }]}
          disabled={busy || code.length !== 6}
          onPress={() => onApprove(code)}
        >
          <Ionicons name="finger-print-outline" size={18} color="#FFFFFF" />
          <Text style={styles.primaryBtnText}>{busy ? 'Firmando…' : 'Aprobar  →'}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.secondaryBtn} disabled={busy} onPress={onDeny}>
          <Text style={styles.secondaryBtnText}>Rechazar</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity style={styles.notMeBtn} disabled={busy} onPress={onDeny}>
        <Text style={styles.notMeText}>← No es mi dispositivo</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: EDITORIAL.paper,
    paddingTop: 56,
    paddingHorizontal: 22,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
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
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: EDITORIAL.paperSoft,
    borderWidth: 1,
    borderColor: EDITORIAL.borderStrong,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: EDITORIAL.obsidian,
  },
  pillText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: EDITORIAL.ink,
  },
  title: {
    fontFamily: EDITORIAL.serif,
    fontSize: 32,
    color: EDITORIAL.ink,
    marginBottom: 8,
  },
  sub: {
    fontSize: 13.5,
    lineHeight: 20,
    color: EDITORIAL.inkMuted,
    marginBottom: 22,
  },
  darkDeviceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: EDITORIAL.obsidian,
    borderRadius: 16,
    padding: 18,
    marginBottom: 24,
  },
  deviceTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  deviceSub: {
    color: '#B2ADA4',
    fontSize: 12.5,
    marginTop: 2,
  },
  label: {
    fontSize: 11,
    letterSpacing: 1.4,
    color: EDITORIAL.inkMuted,
    textAlign: 'center',
    marginBottom: 10,
    fontWeight: '600',
  },
  digitRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 14,
  },
  digitBox: {
    width: 44,
    height: 54,
    borderRadius: 10,
    backgroundColor: EDITORIAL.paperElevated,
    borderWidth: 1,
    borderColor: EDITORIAL.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  digitText: {
    fontFamily: EDITORIAL.mono,
    fontSize: 22,
    fontWeight: '700',
    color: EDITORIAL.ink,
  },
  input: {
    backgroundColor: EDITORIAL.paperElevated,
    borderWidth: 1,
    borderColor: EDITORIAL.borderStrong,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    fontFamily: EDITORIAL.mono,
    fontSize: 18,
    letterSpacing: 6,
    textAlign: 'center',
    color: EDITORIAL.ink,
    marginBottom: 18,
  },
  errorText: {
    color: EDITORIAL.danger,
    backgroundColor: EDITORIAL.dangerBg,
    padding: 12,
    borderRadius: 10,
    fontSize: 12.5,
    marginBottom: 16,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryBtn: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: EDITORIAL.obsidian,
    paddingVertical: 15,
    borderRadius: 999,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
  secondaryBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: EDITORIAL.paperCard,
    borderWidth: 1,
    borderColor: EDITORIAL.borderStrong,
    paddingVertical: 15,
    borderRadius: 999,
  },
  secondaryBtnText: {
    color: EDITORIAL.ink,
    fontWeight: '600',
    fontSize: 14,
  },
  notMeBtn: {
    marginTop: 18,
    alignItems: 'center',
    paddingVertical: 10,
  },
  notMeText: {
    color: EDITORIAL.inkMuted,
    fontSize: 13,
  },
});

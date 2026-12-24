import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { MobileAuthenticatorIdentity } from '../lib/secure-vault';
import { EDITORIAL } from '../theme/editorial';

function SubHeader({ title, subtitle, onBack }: { title: string; subtitle: string; onBack: () => void }) {
  return (
    <View style={{ marginBottom: 20 }}>
      <TouchableOpacity onPress={onBack} style={styles.backBtn}>
        <Ionicons name="arrow-back" size={20} color={EDITORIAL.ink} />
      </TouchableOpacity>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.sub}>{subtitle}</Text>
    </View>
  );
}

export function DevicesScreen({
  identity,
  onEnrollNew,
  onBack,
}: {
  identity: MobileAuthenticatorIdentity | null;
  onEnrollNew: () => void;
  onBack: () => void;
}) {
  const rows = [
    {
      name: identity?.deviceName || 'iPhone 15 Pro',
      meta: `${(identity?.platform || 'ios').toUpperCase()} · Clave P-256 · Contador ${identity?.signCounter ?? 0}`,
      badge: 'En uso',
    },
    { name: 'MacBook Pro', meta: 'macOS · Passkey Touch ID', badge: 'Activo' },
    { name: 'PC principal', meta: 'Windows 11 · Moodm Desktop', badge: 'Confiable' },
  ];

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.scroll}>
      <SubHeader
        title="Dispositivos de confianza"
        subtitle="Gestiona los equipos autorizados para acceder a tu cuenta de Moodm."
        onBack={onBack}
      />

      {rows.map((r) => (
        <View key={r.name} style={styles.rowCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>{r.name}</Text>
            <Text style={styles.rowMeta}>{r.meta}</Text>
          </View>
          <View style={styles.pill}>
            <Text style={styles.pillText}>{r.badge}</Text>
          </View>
        </View>
      ))}

      <TouchableOpacity style={styles.primaryBtn} onPress={onEnrollNew}>
        <Text style={styles.primaryBtnText}>Agregar dispositivo vía QR  +</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

export function RecoveryScreen({ onBack }: { onBack: () => void }) {
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.scroll}>
      <SubHeader
        title="Recuperación de cuenta"
        subtitle="Tus 8 códigos NIST de 100 bits se administran desde MESH Web con verificación reforzada."
        onBack={onBack}
      />

      <View style={styles.rowCard}>
        <View style={{ flex: 1 }}>
          <Text style={styles.rowTitle}>Códigos de recuperación (100 bits)</Text>
          <Text style={styles.rowMeta}>Formato MESH-XXXX-XXXX-XXXX-XXXX-XXXX · Un solo uso · HMAC-SHA-256 con sal CSPRNG.</Text>
        </View>
        <Ionicons name="shield-checkmark-outline" size={20} color={EDITORIAL.ok} />
      </View>

      <View style={styles.rowCard}>
        <View style={{ flex: 1 }}>
          <Text style={styles.rowTitle}>Protección contra bypass por correo</Text>
          <Text style={styles.rowMeta}>Un enlace de correo por sí solo nunca puede restablecer una cuenta protegida por MESH.</Text>
        </View>
        <Ionicons name="lock-closed-outline" size={20} color={EDITORIAL.ink} />
      </View>
    </ScrollView>
  );
}

export function ActivityScreen({
  events,
  onBack,
}: {
  events: Array<{ id: string; title: string; detail: string; time: string }>;
  onBack: () => void;
}) {
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.scroll}>
      <SubHeader
        title="Actividad de seguridad"
        subtitle="Eventos recientes relacionados con tu identidad en Moodm."
        onBack={onBack}
      />

      {events.map((ev) => (
        <View key={ev.id} style={styles.rowCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>{ev.title}</Text>
            <Text style={styles.rowMeta}>{ev.detail}</Text>
          </View>
          <Text style={styles.timeText}>{ev.time}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: EDITORIAL.paper },
  scroll: { paddingTop: 56, paddingHorizontal: 22, paddingBottom: 40 },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: EDITORIAL.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: EDITORIAL.paperCard,
    marginBottom: 16,
  },
  title: { fontFamily: EDITORIAL.serif, fontSize: 32, color: EDITORIAL.ink, marginBottom: 6 },
  sub: { fontSize: 13.5, lineHeight: 20, color: EDITORIAL.inkMuted },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: EDITORIAL.paperCard,
    borderWidth: 1,
    borderColor: EDITORIAL.border,
    borderRadius: 16,
    padding: 16,
    marginBottom: 10,
  },
  rowTitle: { fontSize: 14, fontWeight: '600', color: EDITORIAL.ink },
  rowMeta: { fontSize: 12, color: EDITORIAL.inkMuted, marginTop: 3, lineHeight: 17 },
  pill: {
    backgroundColor: EDITORIAL.paperSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  pillText: { fontSize: 11, fontWeight: '600', color: EDITORIAL.ink },
  timeText: { fontSize: 11.5, color: EDITORIAL.inkSubtle },
  primaryBtn: {
    marginTop: 14,
    backgroundColor: EDITORIAL.obsidian,
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '600', fontSize: 13.5 },
});

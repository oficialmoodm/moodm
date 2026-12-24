import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BrutalistMobileHeroSvg, MountainFooterSvg } from '../components/MobileArtwork';
import type { MobilePendingChallenge } from '../lib/mesh-mobile-client';
import type { MobileAuthenticatorIdentity } from '../lib/secure-vault';
import { EDITORIAL } from '../theme/editorial';

export type MobileRoute = 'home' | 'approval' | 'enroll' | 'devices' | 'recovery' | 'activity';

export function HomeScreen({
  identity,
  challenges,
  trustedCount,
  onNavigate,
  onOpenApproval,
  onQuickDeny,
  onRefresh,
  refreshing,
}: {
  identity: MobileAuthenticatorIdentity | null;
  challenges: MobilePendingChallenge[];
  trustedCount: number;
  onNavigate: (route: MobileRoute) => void;
  onOpenApproval: (ch: MobilePendingChallenge) => void;
  onQuickDeny: (ch: MobilePendingChallenge) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const activeChallenge = challenges[0] || null;

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Header: mesh. by moodm + profile/refresh */}
        <View style={styles.header}>
          <View>
            <Text style={styles.wordmark}>mesh.</Text>
            <Text style={styles.submark}>by moodm</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <TouchableOpacity style={styles.iconBtn} onPress={onRefresh} disabled={refreshing}>
              <Ionicons name="refresh-outline" size={18} color={EDITORIAL.ink} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.avatarBtn} onPress={() => onNavigate('enroll')}>
              <Ionicons name="qr-code-outline" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Hero with editorial serif + brutalist concrete monochrome art */}
        <View style={styles.heroRow}>
          <View style={styles.heroCopy}>
            <Text style={styles.heroTitle}>Centro de{'\n'}identidad{'\n'}y seguridad</Text>
            <Text style={styles.heroDesc}>
              Gestiona tu acceso, dispositivos y métodos de verificación en el ecosistema Moodm.
            </Text>
            <View style={styles.heroRule} />
          </View>
          <View style={styles.heroArt}>
            <BrutalistMobileHeroSvg width={155} height={155} />
          </View>
        </View>

        {/* Obsidian Status Banner */}
        <View style={styles.statusBanner}>
          <View style={styles.statusIconWrap}>
            <Ionicons name="checkmark" size={20} color="#EFECE6" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.statusTitle}>
              {identity ? 'Tu cuenta está protegida' : 'Autenticador en espera de vinculación'}
            </Text>
            <Text style={styles.statusSub}>
              {identity
                ? `Verificación en dos pasos activa · ${trustedCount} dispositivos confiables`
                : 'Escanea el código QR desde MESH Web para vincular este teléfono'}
            </Text>
          </View>
        </View>

        {/* Pending Login Approval Card (Exact mockup fidelity) */}
        {activeChallenge ? (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={styles.deviceIconBox}>
                  <Ionicons name="laptop-outline" size={20} color={EDITORIAL.ink} />
                </View>
                <View>
                  <Text style={styles.cardTitle}>Solicitud de acceso</Text>
                  <Text style={styles.cardSub}>Nuevo dispositivo detectado</Text>
                </View>
              </View>
              <Text style={styles.timeText}>Hace 1 min</Text>
            </View>

            <View style={styles.challengeSplit}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={styles.deviceName}>{activeChallenge.requestingDeviceLabel}</Text>
                <Text style={styles.deviceMeta}>
                  {activeChallenge.requestingPlatform.toUpperCase()} · {activeChallenge.locationHint}
                </Text>
              </View>

              <View style={styles.codeBoxWrap}>
                <Text style={styles.codeLabel}>Código de verificación</Text>
                <View style={styles.codePill}>
                  <Text style={styles.codeDigits}>
                    {activeChallenge.demoMatchCode
                      ? activeChallenge.demoMatchCode.split('').join(' ')
                      : '• • • • • •'}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.actionRow}>
              <TouchableOpacity
                style={styles.approveBtn}
                onPress={() => onOpenApproval(activeChallenge)}
              >
                <Text style={styles.approveBtnText}>Aprobar  →</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.rejectBtn}
                onPress={() => onQuickDeny(activeChallenge)}
              >
                <Text style={styles.rejectBtnText}>Rechazar</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Sin solicitudes activas</Text>
            <Text style={[styles.cardSub, { marginTop: 4, marginBottom: 14 }]}>
              Cuando alguien intente iniciar sesión en Moodm desde un equipo nuevo, aparecerá aquí con coincidencia numérica de 6 dígitos.
            </Text>
            <TouchableOpacity style={styles.approveBtn} onPress={() => onNavigate('enroll')}>
              <Text style={styles.approveBtnText}>Vincular por QR  →</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Dispositivos Confiables Preview */}
        <TouchableOpacity style={styles.card} activeOpacity={0.85} onPress={() => onNavigate('devices')}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Dispositivos confiables</Text>
            <Text style={styles.seeAll}>Ver todos →</Text>
          </View>
          <View style={styles.deviceMiniGrid}>
            <View style={styles.deviceMiniItem}>
              <Ionicons name="laptop-outline" size={18} color={EDITORIAL.ink} />
              <View style={{ flex: 1 }}>
                <Text style={styles.miniName}>MacBook Pro</Text>
                <Text style={styles.miniMeta}>Último acceso: hoy</Text>
              </View>
            </View>
            <View style={styles.vDivider} />
            <View style={styles.deviceMiniItem}>
              <Ionicons name="phone-portrait-outline" size={18} color={EDITORIAL.ink} />
              <View style={{ flex: 1 }}>
                <Text style={styles.miniName}>{identity?.deviceName || 'Este teléfono'}</Text>
                <Text style={styles.miniMeta}>Autenticador primario</Text>
              </View>
            </View>
          </View>
        </TouchableOpacity>

        {/* Bottom 3 Editorial Action Tiles */}
        <View style={styles.tileRow}>
          <TouchableOpacity style={styles.tileDark} onPress={() => onNavigate('enroll')}>
            <Ionicons name="key-outline" size={20} color="#EFECE6" />
            <View>
              <Text style={styles.tileTitleDark}>Passkeys</Text>
              <Text style={styles.tileSubDark}>Acceso sin contraseña.</Text>
            </View>
            <Text style={{ color: '#EFECE6', fontSize: 15 }}>→</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.tileLight} onPress={() => onNavigate('recovery')}>
            <Ionicons name="shield-checkmark-outline" size={20} color={EDITORIAL.ink} />
            <View>
              <Text style={styles.tileTitleLight}>Recuperación</Text>
              <Text style={styles.tileSubLight}>Códigos NIST 100 bits.</Text>
            </View>
            <Text style={{ color: EDITORIAL.ink, fontSize: 15 }}>→</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.tileLight} onPress={() => onNavigate('activity')}>
            <Ionicons name="bar-chart-outline" size={20} color={EDITORIAL.ink} />
            <View>
              <Text style={styles.tileTitleLight}>Actividad</Text>
              <Text style={styles.tileSubLight}>Auditoría de seguridad.</Text>
            </View>
            <Text style={{ color: EDITORIAL.ink, fontSize: 15 }}>→</Text>
          </TouchableOpacity>
        </View>

        <View style={{ marginTop: 18 }}>
          <MountainFooterSvg height={72} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: EDITORIAL.paper,
  },
  scroll: {
    paddingTop: 52,
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  wordmark: {
    fontFamily: EDITORIAL.serif,
    fontStyle: 'italic',
    fontSize: 34,
    fontWeight: '600',
    color: EDITORIAL.ink,
    lineHeight: 36,
  },
  submark: {
    fontSize: 11,
    color: EDITORIAL.inkMuted,
    letterSpacing: 0.8,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: EDITORIAL.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: EDITORIAL.paperCard,
  },
  avatarBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: EDITORIAL.obsidian,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  heroCopy: {
    flex: 1,
    paddingRight: 8,
  },
  heroTitle: {
    fontFamily: EDITORIAL.serif,
    fontSize: 32,
    lineHeight: 34,
    color: EDITORIAL.ink,
  },
  heroDesc: {
    marginTop: 10,
    fontSize: 12.5,
    lineHeight: 18,
    color: EDITORIAL.inkMuted,
  },
  heroRule: {
    width: 34,
    height: 1.5,
    backgroundColor: EDITORIAL.ink,
    marginTop: 12,
  },
  heroArt: {
    width: 148,
    height: 148,
    overflow: 'hidden',
    borderRadius: 14,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: EDITORIAL.obsidian,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  statusIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: '#7A766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusTitle: {
    fontFamily: EDITORIAL.serif,
    fontSize: 21,
    color: '#FFFFFF',
  },
  statusSub: {
    fontSize: 11.5,
    color: '#B5B0A8',
    marginTop: 2,
  },
  card: {
    backgroundColor: EDITORIAL.paperCard,
    borderWidth: 1,
    borderColor: EDITORIAL.border,
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  deviceIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: EDITORIAL.paperSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontFamily: EDITORIAL.serif,
    fontSize: 21,
    color: EDITORIAL.ink,
  },
  cardSub: {
    fontSize: 12,
    color: EDITORIAL.inkMuted,
  },
  timeText: {
    fontSize: 11,
    color: EDITORIAL.inkSubtle,
  },
  challengeSplit: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: EDITORIAL.border,
    marginBottom: 14,
  },
  deviceName: {
    fontSize: 13.5,
    fontWeight: '600',
    color: EDITORIAL.ink,
  },
  deviceMeta: {
    fontSize: 11.5,
    color: EDITORIAL.inkMuted,
    marginTop: 2,
  },
  codeBoxWrap: {
    alignItems: 'flex-end',
  },
  codeLabel: {
    fontSize: 10.5,
    color: EDITORIAL.inkMuted,
    marginBottom: 4,
  },
  codePill: {
    backgroundColor: EDITORIAL.paperSoft,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  codeDigits: {
    fontFamily: EDITORIAL.serif,
    fontSize: 17,
    fontWeight: '600',
    color: EDITORIAL.ink,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  approveBtn: {
    flex: 1,
    backgroundColor: EDITORIAL.obsidian,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  approveBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 13.5,
  },
  rejectBtn: {
    flex: 1,
    backgroundColor: EDITORIAL.paperElevated,
    borderWidth: 1,
    borderColor: EDITORIAL.borderStrong,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  rejectBtnText: {
    color: EDITORIAL.ink,
    fontWeight: '600',
    fontSize: 13.5,
  },
  seeAll: {
    fontSize: 12,
    fontWeight: '600',
    color: EDITORIAL.ink,
  },
  deviceMiniGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  deviceMiniItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  vDivider: {
    width: 1,
    height: 30,
    backgroundColor: EDITORIAL.border,
  },
  miniName: {
    fontSize: 12.5,
    fontWeight: '600',
    color: EDITORIAL.ink,
  },
  miniMeta: {
    fontSize: 10.5,
    color: EDITORIAL.inkMuted,
  },
  tileRow: {
    flexDirection: 'row',
    gap: 10,
  },
  tileDark: {
    flex: 1,
    backgroundColor: EDITORIAL.obsidian,
    borderRadius: 16,
    padding: 14,
    minHeight: 130,
    justifyContent: 'space-between',
  },
  tileLight: {
    flex: 1,
    backgroundColor: EDITORIAL.paperCard,
    borderWidth: 1,
    borderColor: EDITORIAL.border,
    borderRadius: 16,
    padding: 14,
    minHeight: 130,
    justifyContent: 'space-between',
  },
  tileTitleDark: {
    fontFamily: EDITORIAL.serif,
    fontSize: 17,
    color: '#FFFFFF',
    marginTop: 8,
  },
  tileSubDark: {
    fontSize: 10.5,
    color: '#ABA69D',
    marginTop: 3,
  },
  tileTitleLight: {
    fontFamily: EDITORIAL.serif,
    fontSize: 17,
    color: EDITORIAL.ink,
    marginTop: 8,
  },
  tileSubLight: {
    fontSize: 10.5,
    color: EDITORIAL.inkMuted,
    marginTop: 3,
  },
});

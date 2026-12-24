import React, { useCallback, useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as auth from "../auth";

type MeshStatus = {
  rpId: string;
  policy: { protectionEnabled: boolean };
  counts: {
    trustedDevices: number;
    pendingRequests: number;
    passkeys: number;
    activity24h: number;
    unusedRecoveryCodes: number;
  };
};
type MeshDevice = {
  id: string;
  displayName: string;
  platform: string;
  lastSeenAt: string;
  revokedAt: string | null;
};
type MeshChallenge = {
  id: string;
  requestingDeviceLabel: string;
  locationHint: string;
  createdAt: string;
};
type MeshEvent = { id: string; topic: string; createdAt: string; riskLevel: string };

const API = (path: string, method = "GET") => auth.api(path, undefined, true, method);

function relativeTime(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60_000));
  if (minutes < 1) return "Ahora";
  if (minutes < 60) return `Hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Hace ${hours} h`;
  return `Hace ${Math.floor(hours / 24)} d`;
}

export function MeshSecurityCenter({ onClose }: { onClose: () => void }) {
  const [status, setStatus] = useState<MeshStatus | null>(null);
  const [devices, setDevices] = useState<MeshDevice[]>([]);
  const [challenges, setChallenges] = useState<MeshChallenge[]>([]);
  const [events, setEvents] = useState<MeshEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [summary, deviceList, pending, audit] = await Promise.all([
        API("v1/mesh/status"),
        API("v1/mesh/devices"),
        API("v1/mesh/challenges/pending"),
        API("v1/mesh/audit"),
      ]);
      setStatus(summary as MeshStatus);
      setDevices((deviceList as { devices?: MeshDevice[] }).devices || []);
      setChallenges((pending as { challenges?: MeshChallenge[] }).challenges || []);
      setEvents((audit as { events?: MeshEvent[] }).events || []);
    } catch (err) {
      setError((err as Error).message || "No se pudo conectar con MESH Identity.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      API("v1/mesh/status"),
      API("v1/mesh/devices"),
      API("v1/mesh/challenges/pending"),
      API("v1/mesh/audit"),
    ]).then(([summary, deviceList, pending, audit]) => {
      if (cancelled) return;
      setStatus(summary as MeshStatus);
      setDevices((deviceList as { devices?: MeshDevice[] }).devices || []);
      setChallenges((pending as { challenges?: MeshChallenge[] }).challenges || []);
      setEvents((audit as { events?: MeshEvent[] }).events || []);
    }).catch((err: unknown) => {
      if (!cancelled) setError((err as Error).message || "No se pudo conectar con MESH Identity.");
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  const activeDevices = devices.filter((item) => !item.revokedAt);

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.topbar}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Volver a Moodm" style={styles.back}>
            <Ionicons name="arrow-back" size={20} color="#151515" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.brand}>mesh.</Text>
            <Text style={styles.byline}>BY MOODM</Text>
          </View>
          <Pressable onPress={() => void refresh()} accessibilityRole="button" accessibilityLabel="Actualizar datos" style={styles.refresh}>
            <Ionicons name="refresh-outline" size={20} color="#151515" />
          </Pressable>
        </View>

        <View style={styles.hero}>
          <View style={styles.heroArt}>
            <View style={styles.buildingBack} />
            <View style={styles.buildingFace} />
            <View style={styles.buildingShadow} />
          </View>
          <Text style={styles.eyebrow}>CENTRO DE IDENTIDAD Y SEGURIDAD</Text>
          <Text style={styles.title}>Tu identidad,{"\n"}siempre protegida.</Text>
          <Text style={styles.intro}>Controla el acceso a tu cuenta, los dispositivos de confianza y tus métodos de recuperación.</Text>
          <View style={styles.protectedPill}>
            <Ionicons name="checkmark-circle" size={17} color="#fff" />
            <Text style={styles.protectedText}>{status?.policy.protectionEnabled ? "Protección MESH activa" : "Cuenta conectada a MESH"}</Text>
          </View>
        </View>

        {error ? <View style={styles.error}><Text style={styles.errorTitle}>No se pudo actualizar MESH</Text><Text style={styles.body}>{error}</Text><Pressable onPress={() => void refresh()}><Text style={styles.link}>Reintentar →</Text></Pressable></View> : null}

        {challenges.length > 0 ? (
          <View style={styles.darkCard}>
            <View style={styles.row}>
              <Ionicons name="log-in-outline" size={25} color="#f4f0e9" />
              <View style={{ flex: 1 }}><Text style={styles.darkTitle}>Solicitud de inicio de sesión</Text><Text style={styles.darkBody}>Confirma cualquier acceso nuevo desde un autenticador de confianza.</Text></View>
              <View style={styles.pendingDot} />
            </View>
            {challenges.slice(0, 2).map((item) => <View key={item.id} style={styles.challengeRow}><Text style={styles.challengeName}>{item.requestingDeviceLabel}</Text><Text style={styles.darkBody}>{item.locationHint} · {relativeTime(item.createdAt)}</Text></View>)}
            <Text style={styles.darkHint}>Las solicitudes se aprueban con passkey en un dispositivo MESH vinculado.</Text>
          </View>
        ) : (
          <View style={styles.darkCard}>
            <View style={styles.row}><Ionicons name="shield-checkmark-outline" size={26} color="#f4f0e9" /><View style={{ flex: 1 }}><Text style={styles.darkTitle}>Tu cuenta está protegida</Text><Text style={styles.darkBody}>{loading ? "Sincronizando el estado de seguridad…" : "No hay solicitudes de acceso pendientes."}</Text></View></View>
          </View>
        )}

        <View style={styles.card}>
          <View style={styles.sectionHead}><View><Text style={styles.cardTitle}>Dispositivos de confianza</Text><Text style={styles.body}>Equipos conectados a tu identidad.</Text></View><Text style={styles.count}>{status?.counts.trustedDevices ?? (loading ? "—" : activeDevices.length)}</Text></View>
          {activeDevices.slice(0, 4).map((device) => (
            <View key={device.id} style={styles.deviceRow}>
              <View style={styles.deviceIcon}><Ionicons name={device.platform === "ios" || device.platform === "android" ? "phone-portrait-outline" : "laptop-outline"} size={19} color="#171717" /></View>
              <View style={{ flex: 1 }}><Text style={styles.deviceName}>{device.displayName}</Text><Text style={styles.body}>{device.platform.toUpperCase()} · {relativeTime(device.lastSeenAt)}</Text></View>
              <Ionicons name="checkmark-circle-outline" size={19} color="#285a3f" />
            </View>
          ))}
          {!loading && activeDevices.length === 0 ? <Text style={styles.empty}>Aún no hay dispositivos de confianza vinculados.</Text> : null}
        </View>

        <View style={styles.metrics}>
          <View style={styles.metricCard}><Ionicons name="key-outline" size={22} color="#151515" /><Text style={styles.metricValue}>{status?.counts.passkeys ?? "—"}</Text><Text style={styles.metricLabel}>Passkeys</Text></View>
          <View style={styles.metricCard}><Ionicons name="sync-outline" size={22} color="#151515" /><Text style={styles.metricValue}>{status?.counts.unusedRecoveryCodes ?? "—"}</Text><Text style={styles.metricLabel}>Códigos disponibles</Text></View>
          <View style={styles.metricCard}><Ionicons name="pulse-outline" size={22} color="#151515" /><Text style={styles.metricValue}>{status?.counts.activity24h ?? "—"}</Text><Text style={styles.metricLabel}>Eventos · 24 h</Text></View>
        </View>

        <View style={styles.card}>
          <View style={styles.sectionHead}><View><Text style={styles.cardTitle}>Actividad reciente</Text><Text style={styles.body}>Registro de seguridad de tu cuenta.</Text></View><Ionicons name="time-outline" size={20} color="#151515" /></View>
          {events.slice(0, 4).map((event) => <View key={event.id} style={styles.activityRow}><View style={styles.eventMark} /><View style={{ flex: 1 }}><Text style={styles.deviceName}>{event.topic.replaceAll(".", " · ")}</Text><Text style={styles.body}>{relativeTime(event.createdAt)}</Text></View><Text style={[styles.risk, event.riskLevel === "high" || event.riskLevel === "critical" ? styles.riskHigh : null]}>{event.riskLevel}</Text></View>)}
          {!loading && events.length === 0 ? <Text style={styles.empty}>La actividad aparecerá aquí cuando MESH registre eventos.</Text> : null}
        </View>

        <Text style={styles.footer}>MESH Identity · {status?.rpId || "moodm.app"} · Datos sincronizados con tu cuenta.</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, zIndex: 30, backgroundColor: "#f2efe9" },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 36, gap: 14 },
  topbar: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 2 },
  back: { width: 38, height: 38, borderRadius: 20, backgroundColor: "#e7e2d9", alignItems: "center", justifyContent: "center" },
  refresh: { width: 38, height: 38, borderRadius: 20, borderWidth: 1, borderColor: "#d5cfc5", alignItems: "center", justifyContent: "center" },
  brand: { color: "#151515", fontFamily: "Georgia", fontStyle: "italic", fontSize: 27, lineHeight: 29 },
  byline: { color: "#5e5a53", fontSize: 8, letterSpacing: 2.1, fontWeight: "700" },
  hero: { minHeight: 258, justifyContent: "center", paddingVertical: 24, paddingHorizontal: 2, overflow: "hidden" },
  heroArt: { position: "absolute", right: -55, top: 0, bottom: 0, width: "70%" },
  buildingBack: { position: "absolute", right: 8, top: 18, width: "85%", height: "82%", backgroundColor: "#7b7975", transform: [{ skewY: "-23deg" }] },
  buildingFace: { position: "absolute", right: -3, top: 36, width: "71%", height: "88%", backgroundColor: "#aaa69e", transform: [{ skewY: "28deg" }] },
  buildingShadow: { position: "absolute", right: 44, top: 85, width: "62%", height: 105, backgroundColor: "#222", transform: [{ skewY: "-27deg" }], opacity: 0.95 },
  eyebrow: { color: "#68635b", fontSize: 9, letterSpacing: 1.7, fontWeight: "700", marginBottom: 12 },
  title: { color: "#111", fontFamily: "Georgia", fontSize: 38, lineHeight: 40, letterSpacing: -1.2, maxWidth: 300 },
  intro: { color: "#4c4943", fontSize: 14, lineHeight: 21, maxWidth: 286, marginTop: 11 },
  protectedPill: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 30, backgroundColor: "#171717", marginTop: 15 },
  protectedText: { color: "#fff", fontSize: 11, fontWeight: "600" },
  darkCard: { backgroundColor: "#151515", borderRadius: 15, padding: 18, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 13 },
  darkTitle: { color: "#f7f4ef", fontFamily: "Georgia", fontSize: 21, lineHeight: 24 },
  darkBody: { color: "#c7c1b8", fontSize: 12, lineHeight: 18, marginTop: 4 },
  pendingDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: "#ce9c49" },
  challengeRow: { borderTopWidth: 1, borderColor: "#393735", paddingTop: 10 },
  challengeName: { color: "#f5f1ea", fontSize: 13, fontWeight: "700" },
  darkHint: { color: "#aaa49b", fontSize: 11, lineHeight: 16 },
  card: { borderWidth: 1, borderColor: "#d9d3c9", borderRadius: 15, padding: 16, backgroundColor: "rgba(250,248,244,0.72)", gap: 12 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  cardTitle: { color: "#171717", fontFamily: "Georgia", fontSize: 21 },
  body: { color: "#68635c", fontSize: 11, lineHeight: 16, marginTop: 3 },
  count: { color: "#171717", fontFamily: "Georgia", fontSize: 28 },
  deviceRow: { flexDirection: "row", alignItems: "center", gap: 11, borderTopWidth: 1, borderColor: "#e2ddd4", paddingTop: 11 },
  deviceIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: "#e8e3da", alignItems: "center", justifyContent: "center" },
  deviceName: { color: "#1a1a1a", fontSize: 12, fontWeight: "700" },
  empty: { color: "#716c64", fontSize: 12, lineHeight: 18 },
  metrics: { flexDirection: "row", gap: 8 },
  metricCard: { flex: 1, minHeight: 100, borderWidth: 1, borderColor: "#d9d3c9", borderRadius: 13, padding: 11, backgroundColor: "#f8f5f0", justifyContent: "space-between" },
  metricValue: { color: "#151515", fontFamily: "Georgia", fontSize: 25 },
  metricLabel: { color: "#625d55", fontSize: 10, lineHeight: 13 },
  activityRow: { flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: 1, borderColor: "#e2ddd4", paddingTop: 10 },
  eventMark: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#363633" },
  risk: { color: "#477256", fontSize: 9, textTransform: "uppercase", fontWeight: "700" },
  riskHigh: { color: "#a33d32" },
  error: { borderRadius: 12, borderWidth: 1, borderColor: "#d7aaa1", backgroundColor: "#f5e7e2", padding: 14, gap: 6 },
  errorTitle: { color: "#6d2723", fontWeight: "700", fontSize: 13 },
  link: { color: "#181818", fontSize: 12, fontWeight: "700", marginTop: 4 },
  footer: { textAlign: "center", color: "#827c73", fontSize: 9, letterSpacing: 0.4, marginTop: 4 },
});

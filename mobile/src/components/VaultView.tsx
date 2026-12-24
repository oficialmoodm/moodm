import React from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Image,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Theme } from "../theme";
import { VaultFile, deleteVaultFile } from "../vault";
import { usePlayer } from "../playerContext";
import { Track } from "../catalogue";

interface Props {
  vaultFiles: VaultFile[];
  theme: Theme;
  onRefresh: () => void;
}

export const VaultView: React.FC<Props> = ({
  vaultFiles,
  theme,
  onRefresh,
}) => {
  const { playTrack } = usePlayer();

  const totalBytes = vaultFiles.reduce((acc, f) => acc + f.sizeBytes, 0);
  const totalMb = (totalBytes / (1024 * 1024)).toFixed(1);

  const handlePlayVaulted = async (file: VaultFile) => {
    const track: Track = {
      id: file.id,
      title: file.title,
      artist: file.artist,
      album: file.album,
      durationMs: file.durationMs,
      coverUrl: file.coverUrl,
      audioUrl: file.audioUrl,
      lyrics: file.lyrics,
      genre: "Bóveda Cifrada",
      year: new Date(file.encryptedAt).getFullYear(),
      bitrate: "AES-256 Descifrado",
      isVaulted: true,
    };
    await playTrack(track);
  };

  const handleDelete = (id: string, title: string) => {
    Alert.alert(
      "Eliminar archivo .moodm",
      `¿Deseas purgar el archivo cifrado de "${title}"?`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Eliminar",
          style: "destructive",
          onPress: async () => {
            await deleteVaultFile(id);
            onRefresh();
          },
        },
      ],
    );
  };

  return (
    <View style={styles.container}>
      {/* Vault Security Card Banner */}
      <View
        style={[
          styles.banner,
          {
            backgroundColor: theme.surfaceElevated,
            borderColor: theme.border,
          },
        ]}
      >
        <View style={styles.bannerHeader}>
          <View
            style={[
              styles.shieldIconWrap,
              { backgroundColor: theme.accentMuted },
            ]}
          >
            <Ionicons name="shield-checkmark" size={24} color={theme.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.bannerTitle, { color: theme.text }]}>
              Bóveda Cifrada .moodm
            </Text>
            <Text style={[styles.bannerSub, { color: theme.textSecondary }]}>
              Cifrado autenticado AES-256-GCM (Keychain / SecureStore)
            </Text>
          </View>
        </View>

        <View style={styles.statsGrid}>
          <View style={styles.statCol}>
            <Text style={[styles.statNum, { color: theme.accent }]}>
              {vaultFiles.length}
            </Text>
            <Text style={[styles.statLabel, { color: theme.muted }]}>
              Archivos .moodm
            </Text>
          </View>
          <View style={styles.statCol}>
            <Text style={[styles.statNum, { color: theme.accent }]}>
              {totalMb} MB
            </Text>
            <Text style={[styles.statLabel, { color: theme.muted }]}>
              Almacenamiento
            </Text>
          </View>
          <View style={styles.statCol}>
            <Text style={[styles.statNum, { color: theme.accent }]}>Local</Text>
            <Text style={[styles.statLabel, { color: theme.muted }]}>
              Sandbox iOS
            </Text>
          </View>
        </View>

        <Text style={[styles.bannerFootnote, { color: theme.muted }]}>
          Cada canción reproducida se comprime y encripta en un archivo único
          con portada, letra y audio. Al reproducirse se descifra al instante y
          al finalizar vuelve a asegurarse.
        </Text>
      </View>

      {/* Files List */}
      <Text style={[styles.listHeader, { color: theme.text }]}>
        Archivos guardados en tu dispositivo
      </Text>

      {vaultFiles.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Ionicons name="archive-outline" size={36} color={theme.muted} />
          <Text style={[styles.emptyTitle, { color: theme.text }]}>
            Bóveda vacía
          </Text>
          <Text style={[styles.emptySub, { color: theme.muted }]}>
            Cualquier canción que reproduzcas desde el catálogo o importes se
            archivará aquí automáticamente como archivo .moodm cifrado.
          </Text>
        </View>
      ) : (
        vaultFiles.map((file) => (
          <View
            key={file.id}
            style={[
              styles.fileCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <View style={styles.fileArtWrap}>
              <Image
                source={{ uri: file.coverUrl }}
                style={styles.fileArt}
              />
              <View
                style={[
                  styles.cipherPill,
                  { backgroundColor: theme.surfaceElevated },
                ]}
              >
                <Ionicons name="lock-closed" size={9} color={theme.accent} />
              </View>
            </View>

            <View style={styles.fileMeta}>
              <Text
                numberOfLines={1}
                style={[styles.fileName, { color: theme.text }]}
              >
                {file.title}
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.fileArtist, { color: theme.textSecondary }]}
              >
                {file.artist} · {file.album}
              </Text>
              <Text style={[styles.fileTech, { color: theme.muted }]}>
                {file.filename} · {(file.sizeBytes / 1024 / 1024).toFixed(1)} MB
              </Text>
            </View>

            <Pressable
              onPress={() => handlePlayVaulted(file)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Descifrar y reproducir ${file.title}`}
              style={({ pressed }) => [
                styles.playVaultBtn,
                {
                  backgroundColor: theme.accent,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <Ionicons
                name="play"
                size={16}
                color={theme.background}
              />
            </Pressable>

            <Pressable
              onPress={() => handleDelete(file.id, file.title)}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Eliminar archivo"
              style={styles.deleteVaultBtn}
            >
              <Ionicons
                name="trash-outline"
                size={18}
                color={theme.muted}
              />
            </Pressable>
          </View>
        ))
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingVertical: 12,
  },
  banner: {
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 20,
    gap: 14,
  },
  bannerHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  shieldIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  bannerTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  bannerSub: {
    fontSize: 12.5,
    marginTop: 2,
  },
  statsGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
  },
  statCol: {
    alignItems: "center",
    flex: 1,
  },
  statNum: {
    fontSize: 16,
    fontWeight: "800",
  },
  statLabel: {
    fontSize: 10.5,
    marginTop: 2,
    textTransform: "uppercase",
  },
  bannerFootnote: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  listHeader: {
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 10,
    letterSpacing: -0.2,
  },
  emptyCard: {
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  emptySub: {
    fontSize: 12.5,
    textAlign: "center",
    lineHeight: 18,
  },
  fileCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
    gap: 10,
  },
  fileArtWrap: {
    position: "relative",
  },
  fileArt: {
    width: 46,
    height: 46,
    borderRadius: 8,
  },
  cipherPill: {
    position: "absolute",
    bottom: -3,
    right: -3,
    padding: 2.5,
    borderRadius: 5,
  },
  fileMeta: {
    flex: 1,
  },
  fileName: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  fileArtist: {
    fontSize: 12,
    marginTop: 2,
  },
  fileTech: {
    fontSize: 10.5,
    marginTop: 3,
  },
  playVaultBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  deleteVaultBtn: {
    padding: 6,
  },
});

import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  AppState,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  Switch,
  Dimensions,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as auth from "./src/auth";
import { styles } from "./src/styles/appStyles";
import { duration, library, Listen, parseHistory } from "./src/history";
import { THEMES, DEFAULT_THEME_ID, Theme } from "./src/theme";
import { CATALOGUE, searchCatalogue, Track } from "./src/catalogue";
import { PlayerProvider, usePlayer } from "./src/playerContext";
import { MiniPlayer } from "./src/components/MiniPlayer";
import { NowPlayingModal } from "./src/components/NowPlayingModal";
import { VaultView } from "./src/components/VaultView";
import { SpinningVinyl } from "./src/components/SpinningVinyl";
import { AudioVisualizer } from "./src/components/AudioVisualizer";
import { MeshSecurityCenter } from "./src/components/MeshSecurityCenter";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

type Mode =
  | "welcome"
  | "login"
  | "register"
  | "password"
  | "onboarding"
  | "recover"
  | "reset_code"
  | "recover_key";

type Tab =
  | "Música"
  | "Inicio"
  | "Actividad"
  | "Biblioteca"
  | "Estadísticas"
  | "Perfil";

function Icon({
  name,
  size = 20,
  color,
}: {
  name: React.ComponentProps<typeof Ionicons>["name"];
  size?: number;
  color?: string;
}) {
  return <Ionicons name={name} size={size} color={color} />;
}

function MainScreen() {
  const [themeId, setThemeId] = useState<string>(DEFAULT_THEME_ID);
  const theme = THEMES[themeId] || THEMES[DEFAULT_THEME_ID];

  const [mode, setMode] = useState<Mode>("welcome");
  const [user, setUser] = useState<auth.User | null>(null);
  const [guest, setGuest] = useState(false);
  const [tab, setTab] = useState<Tab>("Música");
  const [musicSubTab, setMusicSubTab] = useState<"catalogo" | "boveda">(
    "catalogo",
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [biometric, setBiometric] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [inactive, setInactive] = useState(false);
  const [meshCenterOpen, setMeshCenterOpen] = useState(false);

  // Form states
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [current, setCurrent] = useState("");
  const [confirm, setConfirm] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [rotatedKey, setRotatedKey] = useState<string | null>(null);
  const [recoveryStatus, setRecoveryStatus] = useState<{
    configured: boolean;
    key: string | null;
    message?: string;
  } | null>(null);
  const [reveal, setReveal] = useState(false);
  const [consent, setConsent] = useState(false);

  // History & Filter states
  const [listens, setListens] = useState<Listen[]>([]);
  const [query, setQuery] = useState("");
  const [musicSearchQuery, setMusicSearchQuery] = useState("");
  const [category, setCategory] = useState<"title" | "artist" | "album">(
    "title",
  );
  const [period, setPeriod] = useState("Todo");
  const [detail, setDetail] = useState<
    ReturnType<typeof library>[number] | null
  >(null);

  const {
    currentTrack,
    isPlaying,
    playTrack,
    vaultFiles,
    refreshVault,
  } = usePlayer();

  const accountRef = useRef(false);
  useEffect(() => {
    accountRef.current = !!user;
  }, [user]);

  useEffect(() => {
    auth
      .biometricType()
      .then(setBiometric)
      .catch(() => {});
    auth
      .hasBiometric()
      .then(setSaved)
      .catch(() => {});

    if (Platform.OS !== "web") {
      try {
        const file = new File(Paths.document, "history.json");
        if (file.exists) {
          file
            .text()
            .then((v) => setListens(JSON.parse(v)))
            .catch(() => {});
        }
      } catch {}
    }

    const sub = AppState.addEventListener("change", (state) => {
      setInactive(state !== "active");
      if (state === "background" && accountRef.current) {
        auth.lock();
        setUser(null);
        setGuest(false);
        setMode("welcome");
        setPassword("");
        setCurrent("");
        setRecoveryStatus(null);
        setRotatedKey(null);
      }
    });
    return () => sub.remove();
  }, []);

  const switchMode = (next: Mode) => {
    setMode(next);
    setMessage("");
    setPassword("");
    setConfirm("");
    setCurrent("");
    if (next !== "recover_key") {
      setRotatedKey(null);
    }
  };

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "No se pudo completar la acción.",
      );
    } finally {
      setBusy(false);
    }
  };

  const submit = () =>
    run(async () => {
      if (mode === "recover") {
        if (!/^\S+@\S+\.\S+$/.test(email.trim()))
          throw Error("Introduce un correo válido.");
        const res = await auth.requestReset(email.trim());
        switchMode("reset_code");
        setMessage(
          res.message || "Revisa tu correo e ingresa el código recibido.",
        );
        return;
      }
      if (mode === "reset_code") {
        if (!/^\S+@\S+\.\S+$/.test(email.trim()))
          throw Error("Introduce un correo válido.");
        if (!/^[A-Z0-9]{6}$/.test(resetCode.trim().toUpperCase()))
          throw Error("Introduce el código temporal de 6 caracteres.");
        const pwErr = auth.validatePasswordInput(password, email);
        if (pwErr) throw Error(pwErr);
        if (password !== confirm) throw Error("Las contraseñas no coinciden.");
        const msg = await auth.resetPasswordWithCode(
          email.trim(),
          resetCode.trim(),
          password,
        );
        setResetCode("");
        switchMode("login");
        setMessage(msg || "Contraseña restablecida. Inicia sesión.");
        return;
      }
      if (mode === "recover_key") {
        if (!/^\S+@\S+\.\S+$/.test(email.trim()))
          throw Error("Introduce un correo válido.");
        if (!recoveryKey.trim())
          throw Error("Introduce tu clave de recuperación de emergencia.");
        const pwErr = auth.validatePasswordInput(password, email);
        if (pwErr) throw Error(pwErr);
        if (password !== confirm) throw Error("Las contraseñas no coinciden.");
        const res = await auth.recoverWithKey(
          email.trim(),
          recoveryKey.trim(),
          password,
        );
        setRecoveryKey("");
        setPassword("");
        setConfirm("");
        if (res.rotatedRecoveryKey) {
          setRotatedKey(res.rotatedRecoveryKey);
          setMessage(
            "Contraseña restablecida. Guarda tu nueva clave de emergencia antes de iniciar sesión.",
          );
        } else {
          switchMode("login");
          setMessage(res.message || "Contraseña restablecida. Inicia sesión.");
        }
        return;
      }

      if (mode !== "password" && !/^\S+@\S+\.\S+$/.test(email.trim()))
        throw Error("Introduce un correo válido.");
      if (mode === "login") {
        if (!password) throw Error("Introduce tu contraseña.");
      } else {
        if (mode === "password" && !current)
          throw Error("Introduce tu contraseña actual.");
        const pwErr = auth.validatePasswordInput(
          password,
          mode === "password" ? user?.email : email,
        );
        if (pwErr) throw Error(pwErr);
      }
      if ((mode === "register" || mode === "password") && password !== confirm)
        throw Error("Las contraseñas no coinciden.");
      if (mode === "register" && (!name.trim() || !consent))
        throw Error("Escribe tu nombre y revisa la privacidad.");
      if (mode === "password") {
        await auth.changePassword(current, password);
        switchMode("welcome");
        setMessage(
          "Contraseña actualizada. Las otras sesiones se han cerrado.",
        );
      } else {
        const result = await auth.signIn(
          email.trim(),
          password,
          mode === "register" ? name.trim() : undefined,
        );
        setUser(result);
        setGuest(false);
        if (mode === "register") switchMode("onboarding");
        else switchMode("welcome");
      }
      setPassword("");
      setConfirm("");
      setCurrent("");
    });

  const importHistory = () =>
    run(async () => {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          "text/csv",
          "text/comma-separated-values",
          "application/csv",
          "text/plain",
        ],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if ((asset.size || 0) > 15_000_000) throw Error("Máximo 15 MB.");
      const csv =
        Platform.OS === "web"
          ? await fetch(asset.uri).then((r) => r.text())
          : await new File(asset.uri).text();
      const imported = parseHistory(csv);
      if (!imported.length) throw Error("No se encontraron escuchas válidas.");
      const combined = [
        ...new Map([...listens, ...imported].map((r) => [r.id, r])).values(),
      ].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
      if (Platform.OS !== "web") {
        const file = new File(Paths.document, "history.json");
        file.write(JSON.stringify(combined));
      }
      setListens(combined);
      setMessage(`${imported.length} escuchas importadas en este iPhone.`);
    });

  const valid = listens.filter((l) => !l.excluded);
  const total = valid.reduce((a, b) => a + b.ms, 0);
  const tracks = library(valid, "title");
  const artists = library(valid, "artist");
  const albums = library(valid, "album");

  const filteredCatalogue = searchCatalogue(musicSearchQuery);

  const isRecoveryMode =
    mode === "recover" || mode === "reset_code" || mode === "recover_key";
  const authVisible =
    (!user && !guest) ||
    mode === "password" ||
    mode === "onboarding" ||
    isRecoveryMode;

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: theme.background }]}
    >
      <StatusBar style={meshCenterOpen ? "dark" : "light"} />

      {authVisible ? (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.authScroll}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.authArt}>
              <SpinningVinyl
                isPlaying={true}
                theme={theme}
                size={300}
              />
            </View>

            <View style={styles.authPanel}>
              {mode !== "welcome" && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Volver"
                  onPress={() =>
                    switchMode(isRecoveryMode ? "login" : "welcome")
                  }
                  style={styles.back}
                >
                  <Icon name="chevron-back" color={theme.text} />
                </Pressable>
              )}

              <Image
                source={require("./assets/icon.png")}
                style={styles.brandIcon}
              />
              <Text style={[styles.wordmark, { color: theme.text }]}>
                moodm.
              </Text>
              <Text style={[styles.tagline, { color: theme.textSecondary }]}>
                {mode === "welcome"
                  ? "Tu música, con contexto."
                  : mode === "login"
                    ? "Bienvenido de nuevo."
                    : mode === "register"
                      ? "Crea tu cuenta."
                      : mode === "password"
                        ? "Cambia tu contraseña."
                        : mode === "recover"
                          ? "Recupera tu cuenta."
                          : mode === "reset_code"
                            ? "Restablece con código."
                            : mode === "recover_key"
                              ? "Clave de emergencia."
                              : "Bienvenido a moodm."}
              </Text>

              {mode === "welcome" ? (
                <View style={styles.authButtonsStack}>
                  {saved && (
                    <Pressable
                      style={({ pressed }) => [
                        styles.primaryBtn,
                        {
                          backgroundColor: theme.accent,
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}
                      onPress={() =>
                        run(async () => {
                          const u = await auth.unlock();
                          setUser(u);
                        })
                      }
                    >
                      <Icon
                        name="scan-outline"
                        color={theme.background}
                        size={20}
                      />
                      <Text
                        style={[
                          styles.primaryBtnText,
                          { color: theme.background },
                        ]}
                      >
                        Desbloquear con {biometric || "Face ID"}
                      </Text>
                    </Pressable>
                  )}

                  <Pressable
                    style={({ pressed }) => [
                      styles.primaryBtn,
                      {
                        backgroundColor: theme.accent,
                        opacity: pressed ? 0.75 : 1,
                      },
                    ]}
                    onPress={() => switchMode("login")}
                  >
                    <Text
                      style={[
                        styles.primaryBtnText,
                        { color: theme.background },
                      ]}
                    >
                      Iniciar sesión
                    </Text>
                  </Pressable>

                  <Pressable
                    style={({ pressed }) => [
                      styles.secondaryBtn,
                      {
                        backgroundColor: theme.surfaceElevated,
                        borderColor: theme.border,
                        opacity: pressed ? 0.75 : 1,
                      },
                    ]}
                    onPress={() => switchMode("register")}
                  >
                    <Text
                      style={[
                        styles.secondaryBtnText,
                        { color: theme.text },
                      ]}
                    >
                      Crear cuenta
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      setGuest(true);
                      switchMode("welcome");
                    }}
                    style={styles.guestLink}
                  >
                    <Text style={[styles.linkText, { color: theme.accent }]}>
                      Entrar directamente a la app →
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.formStack}>
                  {mode === "register" && (
                    <TextInput
                      placeholder="Nombre"
                      placeholderTextColor={theme.muted}
                      value={name}
                      onChangeText={setName}
                      style={[
                        styles.input,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.border,
                          color: theme.text,
                        },
                      ]}
                    />
                  )}

                  {mode !== "password" && (
                    <TextInput
                      placeholder="Tu correo electrónico"
                      placeholderTextColor={theme.muted}
                      value={email}
                      onChangeText={setEmail}
                      autoCapitalize="none"
                      keyboardType="email-address"
                      style={[
                        styles.input,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.border,
                          color: theme.text,
                        },
                      ]}
                    />
                  )}

                  {mode === "reset_code" && (
                    <TextInput
                      placeholder="Código temporal (6 caracteres)"
                      placeholderTextColor={theme.muted}
                      value={resetCode}
                      onChangeText={(v) => setResetCode(v.toUpperCase())}
                      autoCapitalize="characters"
                      maxLength={6}
                      style={[
                        styles.input,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.border,
                          color: theme.text,
                        },
                      ]}
                    />
                  )}

                  {mode === "recover_key" && (
                    <TextInput
                      placeholder="MOODM-XXXX-XXXX-XXXX"
                      placeholderTextColor={theme.muted}
                      value={recoveryKey}
                      onChangeText={(v) => setRecoveryKey(v.toUpperCase())}
                      autoCapitalize="characters"
                      style={[
                        styles.input,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.border,
                          color: theme.text,
                        },
                      ]}
                    />
                  )}

                  {mode === "password" && (
                    <TextInput
                      placeholder="Contraseña actual"
                      placeholderTextColor={theme.muted}
                      value={current}
                      onChangeText={setCurrent}
                      secureTextEntry={!reveal}
                      style={[
                        styles.input,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.border,
                          color: theme.text,
                        },
                      ]}
                    />
                  )}

                  {mode !== "recover" && (
                    <View style={styles.passwordWrap}>
                      <TextInput
                        placeholder={
                          mode === "reset_code" ||
                          mode === "recover_key" ||
                          mode === "password"
                            ? "Nueva contraseña (mín. 8 caracteres)"
                            : "Contraseña"
                        }
                        placeholderTextColor={theme.muted}
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry={!reveal}
                        style={[
                          styles.input,
                          {
                            backgroundColor: theme.surface,
                            borderColor: theme.border,
                            color: theme.text,
                            flex: 1,
                          },
                        ]}
                      />
                      <Pressable
                        onPress={() => setReveal(!reveal)}
                        style={styles.revealBtn}
                      >
                        <Icon
                          name={reveal ? "eye-off-outline" : "eye-outline"}
                          color={theme.muted}
                        />
                      </Pressable>
                    </View>
                  )}

                  {(mode === "register" ||
                    mode === "password" ||
                    mode === "reset_code" ||
                    mode === "recover_key") && (
                    <TextInput
                      placeholder="Confirmar contraseña"
                      placeholderTextColor={theme.muted}
                      value={confirm}
                      onChangeText={setConfirm}
                      secureTextEntry={!reveal}
                      style={[
                        styles.input,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.border,
                          color: theme.text,
                        },
                      ]}
                    />
                  )}

                  {mode === "recover_key" && rotatedKey && (
                    <View style={styles.keyDisplay}>
                      <Text
                        selectable
                        style={[styles.keyText, { color: theme.accent }]}
                      >
                        Nueva clave de emergencia (un solo uso): {rotatedKey}
                      </Text>
                      <Pressable
                        onPress={() => {
                          setRotatedKey(null);
                          switchMode("login");
                        }}
                        style={styles.guestLink}
                      >
                        <Text style={[styles.linkText, { color: theme.accent }]}>
                          Ya la guardé · Ir a iniciar sesión →
                        </Text>
                      </Pressable>
                    </View>
                  )}

                  {mode === "register" && (
                    <Pressable
                      onPress={() => setConsent(!consent)}
                      style={styles.consentRow}
                    >
                      <Icon
                        name={consent ? "checkbox" : "square-outline"}
                        color={consent ? theme.accent : theme.muted}
                        size={18}
                      />
                      <Text
                        style={[
                          styles.consentText,
                          { color: theme.textSecondary },
                        ]}
                      >
                        Acepto los términos y privacidad local.
                      </Text>
                    </Pressable>
                  )}

                  <Pressable
                    disabled={busy}
                    onPress={submit}
                    style={({ pressed }) => [
                      styles.primaryBtn,
                      {
                        backgroundColor: theme.accent,
                        opacity: busy ? 0.5 : pressed ? 0.75 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.primaryBtnText,
                        { color: theme.background },
                      ]}
                    >
                      {busy ? "Procesando…" : "Continuar"}
                    </Text>
                  </Pressable>

                  {mode === "login" && (
                    <View style={{ gap: 6, marginTop: 4 }}>
                      <Pressable
                        onPress={() => switchMode("recover")}
                        style={styles.guestLink}
                      >
                        <Text style={[styles.linkText, { color: theme.accent }]}>
                          ¿Olvidaste tu contraseña? Recuperar por correo
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => switchMode("recover_key")}
                        style={styles.guestLink}
                      >
                        <Text style={[styles.linkText, { color: theme.textSecondary }]}>
                          Usar clave de emergencia MOODM
                        </Text>
                      </Pressable>
                    </View>
                  )}

                  {mode === "recover" && (
                    <View style={{ gap: 6, marginTop: 4 }}>
                      <Pressable
                        onPress={() => switchMode("reset_code")}
                        style={styles.guestLink}
                      >
                        <Text style={[styles.linkText, { color: theme.accent }]}>
                          Ya tengo un código temporal
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => switchMode("recover_key")}
                        style={styles.guestLink}
                      >
                        <Text style={[styles.linkText, { color: theme.textSecondary }]}>
                          Tengo clave de emergencia MOODM
                        </Text>
                      </Pressable>
                    </View>
                  )}

                  {mode === "reset_code" && (
                    <Pressable
                      onPress={() => switchMode("recover")}
                      style={styles.guestLink}
                    >
                      <Text style={[styles.linkText, { color: theme.accent }]}>
                        Solicitar otro código por correo
                      </Text>
                    </Pressable>
                  )}
                </View>
              )}

              {!!message && (
                <Text
                  accessibilityRole="alert"
                  style={[styles.alertMsg, { color: theme.accent }]}
                >
                  {message}
                </Text>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      ) : (
        /* MAIN APPLICATION VIEW */
        <View style={styles.appContainer}>
          {/* Top Header Bar */}
          <View
            style={[
              styles.appHeader,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
              },
            ]}
          >
            <View style={styles.brandRow}>
              <Text style={[styles.appWordmark, { color: theme.text }]}>
                moodm.
              </Text>
              <View
                style={[
                  styles.themePill,
                  {
                    backgroundColor: theme.accentMuted,
                    borderColor: theme.accent,
                  },
                ]}
              >
                <Text style={[styles.themePillText, { color: theme.accent }]}>
                  {theme.name}
                </Text>
              </View>
            </View>

            <View style={styles.headerRightActions}>
              <AudioVisualizer
                isPlaying={isPlaying}
                theme={theme}
                barCount={4}
                height={16}
              />
              <Pressable
                onPress={() => {
                  setTab("Perfil");
                  setDetail(null);
                }}
                style={[
                  styles.profileAvatar,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Icon name="person" size={16} color={theme.accent} />
              </Pressable>
            </View>
          </View>

          {/* Tab Content Body */}
          <ScrollView
            style={styles.mainScroll}
            contentContainerStyle={styles.mainScrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* TAB: MÚSICA */}
            {tab === "Música" && (
              <View style={styles.tabSection}>
                <View style={styles.titleRow}>
                  <Text style={[styles.pageHeading, { color: theme.text }]}>
                    Música
                  </Text>
                  <Text style={[styles.pageSub, { color: theme.textSecondary }]}>
                    Streaming nativo & Bóveda .moodm
                  </Text>
                </View>

                {/* Sub-tab Switcher: Catálogo vs Bóveda */}
                <View
                  style={[
                    styles.subTabNav,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() => setMusicSubTab("catalogo")}
                    style={[
                      styles.subTabBtn,
                      musicSubTab === "catalogo" && {
                        backgroundColor: theme.accentMuted,
                        borderColor: theme.accent,
                      },
                    ]}
                  >
                    <Icon
                      name="musical-notes"
                      size={14}
                      color={
                        musicSubTab === "catalogo"
                          ? theme.accent
                          : theme.muted
                      }
                    />
                    <Text
                      style={[
                        styles.subTabBtnText,
                        {
                          color:
                            musicSubTab === "catalogo"
                              ? theme.accent
                              : theme.muted,
                        },
                      ]}
                    >
                      Catálogo & Búsqueda
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      setMusicSubTab("boveda");
                      refreshVault();
                    }}
                    style={[
                      styles.subTabBtn,
                      musicSubTab === "boveda" && {
                        backgroundColor: theme.accentMuted,
                        borderColor: theme.accent,
                      },
                    ]}
                  >
                    <Icon
                      name="shield-checkmark"
                      size={14}
                      color={
                        musicSubTab === "boveda"
                          ? theme.accent
                          : theme.muted
                      }
                    />
                    <Text
                      style={[
                        styles.subTabBtnText,
                        {
                          color:
                            musicSubTab === "boveda"
                              ? theme.accent
                              : theme.muted,
                        },
                      ]}
                    >
                      Bóveda Cifrada ({vaultFiles.length})
                    </Text>
                  </Pressable>
                </View>

                {musicSubTab === "catalogo" ? (
                  <>
                    {/* Live Search Bar */}
                    <View
                      style={[
                        styles.searchBar,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Icon name="search" size={18} color={theme.muted} />
                      <TextInput
                        placeholder="Buscar canción, artista o género…"
                        placeholderTextColor={theme.muted}
                        value={musicSearchQuery}
                        onChangeText={setMusicSearchQuery}
                        style={[styles.searchInput, { color: theme.text }]}
                      />
                      {musicSearchQuery ? (
                        <Pressable onPress={() => setMusicSearchQuery("")}>
                          <Icon
                            name="close-circle"
                            size={16}
                            color={theme.muted}
                          />
                        </Pressable>
                      ) : null}
                    </View>

                    {/* Featured / Trending Tracks */}
                    <Text
                      style={[styles.sectionHeading, { color: theme.text }]}
                    >
                      {musicSearchQuery ? "Resultados" : "Rotación en Tendencia"}
                    </Text>

                    {filteredCatalogue.map((track) => {
                      const isCurrent = currentTrack?.id === track.id;
                      const isVaulted = vaultFiles.some(
                        (v) => v.title === track.title,
                      );

                      return (
                        <Pressable
                          key={track.id}
                          onPress={() => playTrack(track)}
                          style={({ pressed }) => [
                            styles.trackRowCard,
                            {
                              backgroundColor: isCurrent
                                ? theme.surfaceElevated
                                : theme.surface,
                              borderColor: isCurrent
                                ? theme.accent
                                : theme.border,
                              opacity: pressed ? 0.8 : 1,
                            },
                          ]}
                        >
                          <Image
                            source={{ uri: track.coverUrl }}
                            style={styles.trackThumb}
                          />
                          <View style={styles.trackInfoCol}>
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.trackTitleText,
                                {
                                  color: isCurrent
                                    ? theme.accent
                                    : theme.text,
                                },
                              ]}
                            >
                              {track.title}
                            </Text>
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.trackArtistText,
                                { color: theme.textSecondary },
                              ]}
                            >
                              {track.artist} · {track.album}
                            </Text>
                            <View style={styles.tagBadgeRow}>
                              <Text
                                style={[
                                  styles.genreTag,
                                  { color: theme.muted },
                                ]}
                              >
                                {track.genre}
                              </Text>
                              {isVaulted && (
                                <View style={styles.vaultedTag}>
                                  <Icon
                                    name="shield-checkmark"
                                    size={10}
                                    color={theme.accent}
                                  />
                                  <Text
                                    style={[
                                      styles.vaultedTagText,
                                      { color: theme.accent },
                                    ]}
                                  >
                                    Cifrada en .moodm
                                  </Text>
                                </View>
                              )}
                            </View>
                          </View>

                          <View style={styles.trackActionWrap}>
                            <Pressable
                              onPress={() => playTrack(track)}
                              style={[
                                styles.playRoundBtn,
                                {
                                  backgroundColor: isCurrent && isPlaying
                                    ? theme.accent
                                    : theme.surfaceElevated,
                                  borderColor: theme.border,
                                },
                              ]}
                            >
                              <Icon
                                name={
                                  isCurrent && isPlaying ? "pause" : "play"
                                }
                                size={14}
                                color={
                                  isCurrent && isPlaying
                                    ? theme.background
                                    : theme.text
                                }
                              />
                            </Pressable>
                          </View>
                        </Pressable>
                      );
                    })}
                  </>
                ) : (
                  /* Bóveda View */
                  <VaultView
                    vaultFiles={vaultFiles}
                    theme={theme}
                    onRefresh={refreshVault}
                  />
                )}
              </View>
            )}

            {/* TAB: INICIO */}
            {tab === "Inicio" && (
              <View style={styles.tabSection}>
                <Text style={[styles.greetingSmall, { color: theme.muted }]}>
                  {new Date().getHours() < 12
                    ? "Buenos días"
                    : new Date().getHours() < 19
                      ? "Buenas tardes"
                      : "Buenas noches"}
                  {user ? `, ${user.name}` : ""}
                </Text>
                <Text style={[styles.pageHeading, { color: theme.text }]}>
                  Tu música,{"\n"}con contexto.
                </Text>

                {/* Vinyl Spotlight Card */}
                {currentTrack && (
                  <LinearGradient
                    colors={theme.gradientCard}
                    style={[
                      styles.heroPlayerCard,
                      { borderColor: theme.border },
                    ]}
                  >
                    <View style={styles.heroCardHeader}>
                      <Text
                        style={[
                          styles.heroCardLabel,
                          { color: theme.accent },
                        ]}
                      >
                        REPRODUCCIÓN ACTUAL
                      </Text>
                      <AudioVisualizer
                        isPlaying={isPlaying}
                        theme={theme}
                        barCount={5}
                        height={18}
                      />
                    </View>

                    <View style={styles.heroCenterContent}>
                      <SpinningVinyl
                        isPlaying={isPlaying}
                        coverUrl={currentTrack.coverUrl}
                        theme={theme}
                        size={170}
                      />
                      <Text
                        numberOfLines={1}
                        style={[styles.heroTrackName, { color: theme.text }]}
                      >
                        {currentTrack.title}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.heroTrackArtist,
                          { color: theme.textSecondary },
                        ]}
                      >
                        {currentTrack.artist} · {currentTrack.album}
                      </Text>
                    </View>

                    <Pressable
                      onPress={() => playTrack(currentTrack)}
                      style={[
                        styles.heroPlayBar,
                        {
                          backgroundColor: theme.accent,
                        },
                      ]}
                    >
                      <Icon
                        name={isPlaying ? "pause" : "play"}
                        size={18}
                        color={theme.background}
                      />
                      <Text
                        style={[
                          styles.heroPlayBarText,
                          { color: theme.background },
                        ]}
                      >
                        {isPlaying ? "Pausar música" : "Reanudar reproducción"}
                      </Text>
                    </Pressable>
                  </LinearGradient>
                )}

                {/* Metrics Stats */}
                <View style={styles.metricsTwoCol}>
                  <View
                    style={[
                      styles.metricCard,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text style={[styles.metricBig, { color: theme.accent }]}>
                      {duration(total)}
                    </Text>
                    <Text
                      style={[styles.metricLabel, { color: theme.muted }]}
                    >
                      Tiempo escuchado
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.metricCard,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text style={[styles.metricBig, { color: theme.accent }]}>
                      {vaultFiles.length}
                    </Text>
                    <Text
                      style={[styles.metricLabel, { color: theme.muted }]}
                    >
                      Canciones en Bóveda
                    </Text>
                  </View>
                </View>

                {/* Rotación Esencial */}
                <Text style={[styles.sectionHeading, { color: theme.text }]}>
                  Tu rotación esencial
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalScroll}
                >
                  {CATALOGUE.map((t) => (
                    <Pressable
                      key={t.id}
                      onPress={() => playTrack(t)}
                      style={[
                        styles.horizontalCard,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Image
                        source={{ uri: t.coverUrl }}
                        style={styles.horizCardArt}
                      />
                      <Text
                        numberOfLines={1}
                        style={[styles.horizCardTitle, { color: theme.text }]}
                      >
                        {t.title}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.horizCardSub,
                          { color: theme.textSecondary },
                        ]}
                      >
                        {t.artist}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}

            {/* TAB: ACTIVIDAD */}
            {tab === "Actividad" && (
              <View style={styles.tabSection}>
                <Text style={[styles.pageHeading, { color: theme.text }]}>
                  Actividad
                </Text>
                <View style={styles.filterPillsRow}>
                  {["Todo", "Hoy", "Semana", "Mes"].map((p) => (
                    <Pressable
                      key={p}
                      onPress={() => setPeriod(p)}
                      style={[
                        styles.filterPill,
                        period === p && {
                          backgroundColor: theme.accent,
                          borderColor: theme.accent,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterPillText,
                          {
                            color:
                              period === p ? theme.background : theme.muted,
                            fontWeight: period === p ? "700" : "500",
                          },
                        ]}
                      >
                        {p}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {listens.length === 0 ? (
                  <View
                    style={[
                      styles.emptyCard,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Icon
                      name="time-outline"
                      size={36}
                      color={theme.muted}
                    />
                    <Text style={[styles.emptyTitle, { color: theme.text }]}>
                      Historial limpio
                    </Text>
                    <Text style={[styles.emptySub, { color: theme.muted }]}>
                      Puedes importar tus escuchas exportadas desde Moodm para
                      Windows para sincronizar tus horas y reproducciones.
                    </Text>
                    <Pressable
                      onPress={importHistory}
                      style={[
                        styles.primaryBtnSmall,
                        { backgroundColor: theme.accent },
                      ]}
                    >
                      <Text
                        style={[
                          styles.primaryBtnSmallText,
                          { color: theme.background },
                        ]}
                      >
                        Importar CSV de Windows
                      </Text>
                    </Pressable>
                  </View>
                ) : (
                  listens.slice(0, 50).map((r) => (
                    <View
                      key={r.id}
                      style={[
                        styles.historyRow,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text
                          numberOfLines={1}
                          style={[styles.trackTitleText, { color: theme.text }]}
                        >
                          {r.title}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.trackArtistText,
                            { color: theme.textSecondary },
                          ]}
                        >
                          {r.artist} · {r.album}
                        </Text>
                      </View>
                      <Text
                        style={[styles.historyTime, { color: theme.muted }]}
                      >
                        {duration(r.ms)}
                      </Text>
                    </View>
                  ))
                )}
              </View>
            )}

            {/* TAB: BIBLIOTECA */}
            {tab === "Biblioteca" && (
              <View style={styles.tabSection}>
                <Text style={[styles.pageHeading, { color: theme.text }]}>
                  Biblioteca
                </Text>

                <View style={styles.filterPillsRow}>
                  {(
                    [
                      ["title", "Canciones"],
                      ["album", "Álbumes"],
                      ["artist", "Artistas"],
                    ] as const
                  ).map(([k, label]) => (
                    <Pressable
                      key={k}
                      onPress={() => setCategory(k)}
                      style={[
                        styles.filterPill,
                        category === k && {
                          backgroundColor: theme.accent,
                          borderColor: theme.accent,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterPillText,
                          {
                            color:
                              category === k ? theme.background : theme.muted,
                            fontWeight: category === k ? "700" : "500",
                          },
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {library(valid, category).map((item) => (
                  <Pressable
                    key={item.name + item.artist}
                    onPress={() => setDetail(item)}
                    style={[
                      styles.libraryRow,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        numberOfLines={1}
                        style={[styles.trackTitleText, { color: theme.text }]}
                      >
                        {item.name}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.trackArtistText,
                          { color: theme.textSecondary },
                        ]}
                      >
                        {category === "artist"
                          ? `${item.rows.length} escuchas`
                          : item.artist}
                      </Text>
                    </View>
                    <Text
                      style={[styles.historyTime, { color: theme.muted }]}
                    >
                      {duration(item.ms)}
                    </Text>
                    <Icon
                      name="chevron-forward"
                      size={14}
                      color={theme.muted}
                    />
                  </Pressable>
                ))}
              </View>
            )}

            {/* TAB: ESTADÍSTICAS */}
            {tab === "Estadísticas" && (
              <View style={styles.tabSection}>
                <Text style={[styles.pageHeading, { color: theme.text }]}>
                  Estadísticas
                </Text>

                <View style={styles.metricsTwoCol}>
                  <View
                    style={[
                      styles.metricCard,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text style={[styles.metricBig, { color: theme.accent }]}>
                      {duration(total)}
                    </Text>
                    <Text
                      style={[styles.metricLabel, { color: theme.muted }]}
                    >
                      Tiempo total
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.metricCard,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text style={[styles.metricBig, { color: theme.accent }]}>
                      {valid.length}
                    </Text>
                    <Text
                      style={[styles.metricLabel, { color: theme.muted }]}
                    >
                      Reproducciones
                    </Text>
                  </View>
                </View>

                {/* Day of Week Chart */}
                <View
                  style={[
                    styles.chartCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[styles.cardHeaderTitle, { color: theme.text }]}
                  >
                    Distribución por Día
                  </Text>
                  <View style={styles.chartBarsWrap}>
                    {["L", "M", "X", "J", "V", "S", "D"].map((d, i) => {
                      const values = Array.from({ length: 7 }, (_, j) =>
                        valid
                          .filter(
                            (r) => (new Date(r.date).getDay() + 6) % 7 === j,
                          )
                          .reduce((a, b) => a + b.ms, 0),
                      );
                      const maxVal = Math.max(1, ...values);
                      const height = Math.max(8, (values[i] / maxVal) * 110);

                      return (
                        <View key={d} style={styles.chartCol}>
                          <LinearGradient
                            colors={[theme.accent, theme.accentMuted]}
                            style={[styles.chartBar, { height }]}
                          />
                          <Text
                            style={[
                              styles.chartDayLabel,
                              { color: theme.muted },
                            ]}
                          >
                            {d}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              </View>
            )}

            {/* TAB: PERFIL & PERSONALIZACIÓN */}
            {tab === "Perfil" && (
              <View style={styles.tabSection}>
                <Text style={[styles.pageHeading, { color: theme.text }]}>
                  Perfil & Ajustes
                </Text>

                {/* Account Card */}
                <View
                  style={[
                    styles.profileCard,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.largeAvatar,
                      { backgroundColor: theme.accentMuted },
                    ]}
                  >
                    <Icon name="person" size={28} color={theme.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[styles.profileName, { color: theme.text }]}
                    >
                      {user?.name || "Modo Local"}
                    </Text>
                    <Text
                      style={[
                        styles.profileEmail,
                        { color: theme.textSecondary },
                      ]}
                    >
                      {user?.email || "Sin cuenta vinculada"}
                    </Text>
                  </View>
                </View>

                {user && (
                  <Pressable
                    onPress={() => setMeshCenterOpen(true)}
                    style={{
                      marginTop: 14,
                      padding: 16,
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: theme.border,
                      backgroundColor: theme.surfaceElevated,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 13,
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Abrir MESH, centro de identidad y seguridad"
                  >
                    <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: theme.background, alignItems: "center", justifyContent: "center" }}>
                      <Icon name="shield-checkmark-outline" size={22} color={theme.text} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.text, fontFamily: "Georgia", fontSize: 19 }}>mesh. · Identidad y seguridad</Text>
                      <Text style={{ color: theme.textSecondary, fontSize: 12, marginTop: 4 }}>Dispositivos, passkeys y actividad de tu cuenta</Text>
                    </View>
                    <Icon name="arrow-forward" size={18} color={theme.textSecondary} />
                  </Pressable>
                )}

                {/* Personalización de Temas */}
                <Text style={[styles.sectionHeading, { color: theme.text }]}>
                  Personalización de Tema
                </Text>
                <Text
                  style={[
                    styles.sectionSub,
                    { color: theme.textSecondary, marginBottom: 12 },
                  ]}
                >
                  Selecciona la atmósfera estética de Moodm en este iPhone
                </Text>

                <View style={styles.themeGrid}>
                  {Object.values(THEMES).map((t) => {
                    const isSelected = t.id === themeId;
                    return (
                      <Pressable
                        key={t.id}
                        onPress={() => setThemeId(t.id)}
                        style={[
                          styles.themeCardOption,
                          {
                            backgroundColor: t.surfaceElevated,
                            borderColor: isSelected ? t.accent : t.border,
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.themeColorBlob,
                            { backgroundColor: t.accent },
                          ]}
                        />
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              styles.themeOptionTitle,
                              { color: t.text },
                            ]}
                          >
                            {t.name}
                          </Text>
                          <Text
                            style={[
                              styles.themeOptionSub,
                              { color: t.muted },
                            ]}
                          >
                            {t.subtitle}
                          </Text>
                        </View>
                        {isSelected && (
                          <Icon
                            name="checkmark-circle"
                            size={20}
                            color={t.accent}
                          />
                        )}
                      </Pressable>
                    );
                  })}
                </View>

                {/* Face ID & Seguridad */}
                <Text style={[styles.sectionHeading, { color: theme.text }]}>
                  Seguridad & Biometría
                </Text>
                <View
                  style={[
                    styles.settingsCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <View style={styles.switchRow}>
                    <Icon
                      name="scan-outline"
                      size={22}
                      color={theme.accent}
                    />
                    <View style={{ flex: 1, marginHorizontal: 10 }}>
                      <Text style={[styles.switchTitle, { color: theme.text }]}>
                        {biometric || "Face ID"}
                      </Text>
                      <Text
                        style={[
                          styles.switchSub,
                          { color: theme.textSecondary },
                        ]}
                      >
                        Proteger sesión al salir de la app
                      </Text>
                    </View>
                    <Switch
                      value={saved}
                      disabled={!biometric || busy}
                      onValueChange={() =>
                        run(async () => {
                          if (saved) {
                            await auth.disableBiometric();
                            setSaved(false);
                            setMessage("Desbloqueo biométrico desactivado.");
                          } else {
                            await auth.enableBiometric();
                            setSaved(true);
                            setMessage("Face ID activado con éxito.");
                          }
                        })
                      }
                    />
                  </View>
                </View>

                {/* Recovery Key Viewer & Security Actions */}
                <View
                  style={[
                    styles.settingsCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                      marginTop: 10,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() =>
                      run(async () => {
                        if (recoveryStatus) {
                          setRecoveryStatus(null);
                        } else {
                          const info = await auth.getRecoveryKey();
                          setRecoveryStatus({
                            configured: info.configured,
                            key: info.recoveryKey,
                            message: info.message,
                          });
                        }
                      })
                    }
                    style={styles.keyToggleRow}
                  >
                    <Icon name="key-outline" size={20} color={theme.accent} />
                    <Text
                      style={[styles.keyToggleText, { color: theme.text }]}
                    >
                      {recoveryStatus
                        ? "Ocultar clave de emergencia .moodm"
                        : "Ver estado de clave de emergencia .moodm"}
                    </Text>
                  </Pressable>

                  {recoveryStatus && (
                    <View style={styles.keyDisplay}>
                      {recoveryStatus.key ? (
                        <Text
                          selectable
                          style={[styles.keyText, { color: theme.accent }]}
                        >
                          {recoveryStatus.key}
                        </Text>
                      ) : (
                        <Text
                          style={[
                            styles.switchSub,
                            { color: theme.textSecondary },
                          ]}
                        >
                          {recoveryStatus.message ||
                            "Tu clave de emergencia está cifrada y activa. Regenera una nueva si la perdiste."}
                        </Text>
                      )}
                      <Pressable
                        onPress={() =>
                          run(async () => {
                            const freshKey = await auth.regenerateRecoveryKey();
                            setRecoveryStatus({
                              configured: true,
                              key: freshKey,
                              message: "Nueva clave generada. Guárdala ahora.",
                            });
                            setMessage("Nueva clave de emergencia generada.");
                          })
                        }
                        style={{ marginTop: 8 }}
                      >
                        <Text style={[styles.linkText, { color: theme.accent }]}>
                          Regenerar clave de emergencia
                        </Text>
                      </Pressable>
                    </View>
                  )}
                </View>

                {user && (
                  <View
                    style={[
                      styles.settingsCard,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                        marginTop: 10,
                      },
                    ]}
                  >
                    <Pressable
                      onPress={() => switchMode("password")}
                      style={styles.keyToggleRow}
                    >
                      <Icon
                        name="lock-closed-outline"
                        size={20}
                        color={theme.accent}
                      />
                      <Text style={[styles.keyToggleText, { color: theme.text }]}>
                        Cambiar contraseña
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        run(async () => {
                          await auth.revokeOtherSessions();
                          setMessage(
                            "Se han cerrado las sesiones en otros dispositivos.",
                          );
                        })
                      }
                      style={[styles.keyToggleRow, { marginTop: 10 }]}
                    >
                      <Icon
                        name="shield-outline"
                        size={20}
                        color={theme.accent}
                      />
                      <Text style={[styles.keyToggleText, { color: theme.text }]}>
                        Cerrar sesiones en otros dispositivos
                      </Text>
                    </Pressable>
                  </View>
                )}

                {/* Import History */}
                <Pressable
                  onPress={importHistory}
                  style={[
                    styles.importBtn,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Icon
                    name="download-outline"
                    size={18}
                    color={theme.accent}
                  />
                  <Text style={[styles.importBtnText, { color: theme.text }]}>
                    Importar escuchas de Moodm Windows
                  </Text>
                </Pressable>

                {/* Data Export, Account Deletion & Sign Out */}
                {user && (
                  <>
                    <Pressable
                      onPress={() =>
                        run(async () => {
                          const exported = await auth.exportMyAccountData();
                          const payload = JSON.stringify(exported, null, 2);
                          await Share.share({
                            title: "Exportación de datos Moodm",
                            message: payload,
                          });
                        })
                      }
                      style={[
                        styles.importBtn,
                        {
                          backgroundColor: theme.surfaceElevated,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Icon
                        name="share-outline"
                        size={18}
                        color={theme.accent}
                      />
                      <Text style={[styles.importBtnText, { color: theme.text }]}>
                        Exportar mis datos de cuenta (JSON)
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() =>
                        run(async () => {
                          await auth.signOut();
                          setUser(null);
                          setSaved(false);
                          switchMode("welcome");
                        })
                      }
                      style={styles.signOutBtn}
                    >
                      <Text style={[styles.signOutText, { color: "#f87171" }]}>
                        Cerrar sesión
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        Alert.alert(
                          "Eliminar cuenta permanentemente",
                          "Se eliminarán tu cuenta, tus sesiones activas, tu clave de recuperación y tu perfil social en auth.moodm.app. Tus archivos locales en el dispositivo permanecerán intactos.",
                          [
                            { text: "Cancelar", style: "cancel" },
                            {
                              text: "Eliminar cuenta",
                              style: "destructive",
                              onPress: () =>
                                void run(async () => {
                                  await auth.deleteMyAccount();
                                  setUser(null);
                                  setSaved(false);
                                  setMessage("Cuenta eliminada correctamente.");
                                  switchMode("welcome");
                                }),
                            },
                          ],
                        );
                      }}
                      style={styles.signOutBtn}
                    >
                      <Text style={[styles.signOutText, { color: "#ef4444" }]}>
                        Eliminar mi cuenta permanentemente
                      </Text>
                    </Pressable>
                  </>
                )}

                <Text style={[styles.appVersion, { color: theme.muted }]}>
                  Moodm Native iOS v0.3.0 · Build 2026.11
                </Text>
              </View>
            )}

            <View style={styles.bottomPad} />
          </ScrollView>

          {/* Floating MiniPlayer Dock */}
          <MiniPlayer theme={theme} />

          {/* Full-Screen Now Playing Modal */}
          <NowPlayingModal theme={theme} />

          {/* Native Bottom Tab Bar */}
          <View
            style={[
              styles.bottomTabBar,
              {
                backgroundColor: theme.tabBarBg,
                borderColor: theme.tabBarBorder,
              },
            ]}
          >
            {(
              [
                ["Música", "musical-notes-outline", "musical-notes"],
                ["Inicio", "home-outline", "home"],
                ["Actividad", "time-outline", "time"],
                ["Biblioteca", "albums-outline", "albums"],
                ["Estadísticas", "stats-chart-outline", "stats-chart"],
                ["Perfil", "person-outline", "person"],
              ] as const
            ).map(([tabKey, iconOutline, iconFilled]) => {
              const active = tab === tabKey;
              return (
                <Pressable
                  key={tabKey}
                  onPress={() => {
                    setTab(tabKey as Tab);
                    setDetail(null);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  style={styles.tabBarItem}
                >
                  <Icon
                    name={active ? iconFilled : iconOutline}
                    size={22}
                    color={active ? theme.accent : theme.muted}
                  />
                  <Text
                    style={[
                      styles.tabBarLabel,
                      {
                        color: active ? theme.accent : theme.muted,
                        fontWeight: active ? "700" : "500",
                      },
                    ]}
                  >
                    {tabKey}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {meshCenterOpen && user && (
        <MeshSecurityCenter onClose={() => setMeshCenterOpen(false)} />
      )}

      {/* iOS App Privacy Shield in Multitasking */}
      {inactive && Platform.OS === "ios" && (
        <View
          style={[
            styles.privacyShield,
            { backgroundColor: theme.background },
          ]}
        >
          <Image
            source={require("./assets/icon.png")}
            style={{ width: 88, height: 88 }}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: "" };
  }
  static getDerivedStateFromError(error: any) {
    return { hasError: true, error: String(error?.message || error) };
  }
  componentDidCatch(error: any, info: any) {
    console.error("ErrorBoundary caught error:", error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <SafeAreaView
          style={{
            flex: 1,
            backgroundColor: "#080d0f",
            justifyContent: "center",
            alignItems: "center",
            padding: 24,
          }}
        >
          <Image
            source={require("./assets/icon.png")}
            style={{ width: 72, height: 72, marginBottom: 16 }}
          />
          <Text
            style={{
              color: "#eff0ec",
              fontSize: 22,
              fontWeight: "700",
              marginBottom: 8,
            }}
          >
            Moodm
          </Text>
          <Text
            style={{
              color: "#96a2a8",
              fontSize: 14,
              textAlign: "center",
              marginBottom: 20,
            }}
          >
            {this.state.error || "Ocurrió un error inesperado al iniciar."}
          </Text>
          <Pressable
            onPress={() => this.setState({ hasError: false, error: "" })}
            style={{
              backgroundColor: "#64b5d6",
              paddingHorizontal: 20,
              paddingVertical: 12,
              borderRadius: 12,
            }}
          >
            <Text style={{ color: "#080d0f", fontWeight: "700", fontSize: 15 }}>
              Reintentar
            </Text>
          </Pressable>
        </SafeAreaView>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <PlayerProvider>
          <MainScreen />
        </PlayerProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

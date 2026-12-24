import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MountainFooterSvg } from '../components/MobileArtwork';
import { EDITORIAL } from '../theme/editorial';

export function SplashLockScreen({
  onUnlock,
  unlocking,
  error,
}: {
  onUnlock: () => Promise<void>;
  unlocking: boolean;
  error: string | null;
}) {
  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        <Text style={styles.moodmText}>moodm</Text>
        <Text style={styles.verText}>mesh. v1.0</Text>
      </View>

      <View style={styles.center}>
        <Ionicons name="lock-closed-outline" size={24} color="#EFECE6" style={{ marginBottom: 14 }} />
        <Text style={styles.wordmark}>mesh.</Text>
        <Text style={styles.submark}>BY MOODM</Text>
        <View style={styles.divider} />
        <Text style={styles.headline}>Tu cuenta está protegida.</Text>

        {error && <Text style={styles.error}>{error}</Text>}

        <TouchableOpacity
          style={styles.button}
          activeOpacity={0.85}
          disabled={unlocking}
          onPress={onUnlock}
        >
          <Ionicons name="finger-print-outline" size={18} color={EDITORIAL.obsidian} />
          <Text style={styles.buttonText}>
            {unlocking ? 'Verificando biometría…' : 'Centro de identidad  →'}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.mountainWrap}>
        <MountainFooterSvg height={150} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: EDITORIAL.obsidian,
    justifyContent: 'space-between',
    paddingTop: 58,
  },
  topBar: {
    paddingHorizontal: 26,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  moodmText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  verText: {
    color: '#9C978E',
    fontFamily: EDITORIAL.mono,
    fontSize: 12,
  },
  center: {
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  wordmark: {
    fontFamily: EDITORIAL.serif,
    fontStyle: 'italic',
    fontSize: 64,
    color: '#FFFFFF',
    lineHeight: 68,
  },
  submark: {
    marginTop: 8,
    fontSize: 11,
    letterSpacing: 4.5,
    color: '#A9A49B',
    fontWeight: '600',
  },
  divider: {
    width: 36,
    height: 1,
    backgroundColor: '#3A3936',
    marginVertical: 22,
  },
  headline: {
    fontFamily: EDITORIAL.serif,
    fontSize: 25,
    color: '#EFECE6',
    textAlign: 'center',
    marginBottom: 24,
  },
  error: {
    color: '#F2A3A3',
    fontSize: 12.5,
    textAlign: 'center',
    marginBottom: 14,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#EFECE6',
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 999,
  },
  buttonText: {
    color: EDITORIAL.obsidian,
    fontSize: 14,
    fontWeight: '600',
  },
  mountainWrap: {
    width: '100%',
    height: 150,
  },
});

import type {
  MeshAuditEvent,
  MeshDeviceSummary,
  MeshPasskeySummary,
  MeshPendingChallenge,
  MeshStatusResponse,
  MeshUserProfile,
} from './types';

export interface DemoVaultState {
  user: MeshUserProfile;
  status: MeshStatusResponse;
  devices: MeshDeviceSummary[];
  passkeys: MeshPasskeySummary[];
  challenges: MeshPendingChallenge[];
  audit: MeshAuditEvent[];
  sampleRecoveryCodes: string[];
}

export function createInitialDemoState(): DemoVaultState {
  const now = new Date();
  const iso = (minsAgo: number) => new Date(now.getTime() - minsAgo * 60_000).toISOString();

  return {
    user: {
      id: 'usr_demo_mesh_01',
      name: 'Alejandro M.',
      email: 'alejandro@moodm.app',
    },
    status: {
      status: true,
      rpId: 'moodm.app',
      portalUrl: 'https://mesh.moodm.app',
      stepUpActive: true,
      policy: {
        userId: 'usr_demo_mesh_01',
        protectionEnabled: true,
        blockNewEnrollments: false,
        requireStepUpForSensitiveOps: true,
        requireNumberMatch: true,
        createdAt: iso(1440 * 30),
        updatedAt: iso(120),
      },
      counts: {
        trustedDevices: 3,
        pendingRequests: 1,
        passkeys: 2,
        activity24h: 4,
        unusedRecoveryCodes: 8,
      },
    },
    devices: [
      {
        id: 'mdev_iphone_15_pro',
        displayName: 'iPhone 15 Pro',
        platform: 'ios',
        trustLevel: 'primary_authenticator',
        keyAlgorithm: 'ES256',
        lastIpCountry: 'Madrid, ES',
        lastSeenAt: iso(4),
        enrolledAt: iso(1440 * 28),
        revokedAt: null,
      },
      {
        id: 'mdev_macbook_pro',
        displayName: 'MacBook Pro',
        platform: 'macos',
        trustLevel: 'trusted_client',
        keyAlgorithm: 'ES256',
        lastIpCountry: 'Madrid, ES',
        lastSeenAt: iso(0),
        enrolledAt: iso(1440 * 21),
        revokedAt: null,
      },
      {
        id: 'mdev_ipad_air',
        displayName: 'iPad Air',
        platform: 'ios',
        trustLevel: 'trusted_client',
        keyAlgorithm: 'ES256',
        lastIpCountry: 'Bogotá, CO',
        lastSeenAt: iso(1140),
        enrolledAt: iso(1440 * 14),
        revokedAt: null,
      },
    ],
    passkeys: [
      {
        id: 'pk_macbook_touchid_demo',
        name: 'MacBook Touch ID (iCloud Keychain)',
        coseAlgorithm: -7,
        backedUp: true,
        deviceType: 'multiDevice',
        rpId: 'moodm.app',
        createdAt: iso(1440 * 20),
        lastUsedAt: iso(45),
        revokedAt: null,
      },
      {
        id: 'pk_yubikey_bio_demo',
        name: 'YubiKey 5C NFC',
        coseAlgorithm: -8,
        backedUp: false,
        deviceType: 'singleDevice',
        rpId: 'moodm.app',
        createdAt: iso(1440 * 12),
        lastUsedAt: iso(1440 * 2),
        revokedAt: null,
      },
    ],
    challenges: [
      {
        id: 'mch_win11_demo_01',
        kind: 'login_approval',
        requestingPlatform: 'windows',
        requestingDeviceLabel: 'PC con Windows 11',
        locationHint: 'Madrid, ES',
        challengeNonce: 'demo_nonce_9a8f7c6b',
        expiresAt: new Date(now.getTime() + 180_000).toISOString(),
        createdAt: iso(2),
        demoHintMatchCode: '748291',
      },
    ],
    audit: [
      {
        id: 'mal_01',
        topic: 'identity.challengeCreated',
        actorDeviceId: null,
        targetId: 'mch_win11_demo_01',
        riskLevel: 'medium',
        locationHint: 'Madrid, ES',
        metadataJson: JSON.stringify({ platform: 'windows', deviceLabel: 'PC con Windows 11' }),
        createdAt: iso(2),
      },
      {
        id: 'mal_02',
        topic: 'identity.challengeApproved',
        actorDeviceId: 'mdev_iphone_15_pro',
        targetId: 'mch_prev_09',
        riskLevel: 'low',
        locationHint: 'Madrid, ES',
        metadataJson: JSON.stringify({ approvedVia: 'device_key' }),
        createdAt: iso(65),
      },
      {
        id: 'mal_03',
        topic: 'security.suspiciousActivityDetected',
        actorDeviceId: null,
        targetId: 'mch_blocked_07',
        riskLevel: 'critical',
        locationHint: 'Ubicación no reconocida (RU)',
        metadataJson: JSON.stringify({ reason: 'wrong_match_code', attempts: 3 }),
        createdAt: iso(1440),
      },
      {
        id: 'mal_04',
        topic: 'security.sessionRevoked',
        actorDeviceId: 'mdev_macbook_pro',
        targetId: 'PC de oficina',
        riskLevel: 'high',
        locationHint: 'Madrid, ES',
        metadataJson: JSON.stringify({ scope: 'single_device' }),
        createdAt: iso(1680),
      },
    ],
    sampleRecoveryCodes: [
      'MESH-4F3D-92KQ-7G8N-B4ZP-9T2V',
      'MESH-H6RM-J9KD-3L8V-2Q7M-FP4N',
      'MESH-8W1R-D6XK-5C2Y-V9B3-M7QP',
      'MESH-L4N8-K2T6-W9R3-X5D7-C8FV',
      'MESH-P3Q7-Z5M9-H2K4-N6T8-B3WX',
      'MESH-R9V2-F4C6-L8P3-Q7M5-K2DN',
      'MESH-T6B8-W3N5-X7K9-C2F4-P8QM',
      'MESH-V2D4-M6R8-Z3T5-H7B9-N4KP',
    ],
  };
}

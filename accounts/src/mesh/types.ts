import type { OAuthEnvironment } from '../auth.ts';

export type MeshAuthoritativeTopic =
  | 'identity.loginRequested'
  | 'identity.challengeCreated'
  | 'identity.challengeApproved'
  | 'identity.challengeDenied'
  | 'device.enrollmentRequested'
  | 'device.enrollmentCompleted'
  | 'device.revoked'
  | 'account.passwordChangeRequested'
  | 'account.passwordChanged'
  | 'account.recoveryStarted'
  | 'account.recoveryCompleted'
  | 'security.sessionRevoked'
  | 'security.suspiciousActivityDetected';

export type MeshPlatform = 'ios' | 'android' | 'windows' | 'macos' | 'linux' | 'web';
export type MeshTrustLevel = 'primary_authenticator' | 'trusted_client';
export type MeshKeyAlgorithm = 'ES256' | 'EdDSA';
export type MeshRiskLevel = 'low' | 'medium' | 'high' | 'critical';

export type MeshChallengeKind =
  | 'login_approval'
  | 'device_enrollment'
  | 'password_change'
  | 'recovery_approval'
  | 'policy_change';

export type MeshChallengeStatus = 'pending' | 'approved' | 'denied' | 'expired' | 'consumed';

export interface MeshEnvironment extends OAuthEnvironment {
  DB: D1Database;
  BETTER_AUTH_SECRET: string;
  AUTH_URL: string;
  /**
   * Global rollout kill-switch for MESH Identity endpoints.
   * Must be explicitly `'true'` to expose `/v1/mesh/*` (remains disabled by default for general rollout).
   */
  MESH_IDENTITY_ENABLED?: string;
  /** Shared WebAuthn Relying Party ID. Defaults to `'moodm.app'`. */
  MESH_RP_ID?: string;
  /** Canonical MESH Web portal URL. Defaults to `'https://mesh.moodm.app'`. */
  MESH_PORTAL_URL?: string;
  /** Comma-separated explicit WebAuthn web origins (no wildcards permitted). */
  MESH_WEBAUTHN_ALLOWED_ORIGINS?: string;
  /** Comma-separated Android APK signing cert SHA-256 base64url hashes (`android:apk-key-hash:<hash>`). */
  MESH_ANDROID_APK_KEY_HASHES?: string;
  /** Comma-separated Apple App IDs (`<TEAMID>.app.moodm.mesh`) for AASA `webcredentials`. */
  MESH_IOS_APP_IDS?: string;
}

export interface MeshSecurityPolicy {
  userId: string;
  protectionEnabled: boolean;
  blockNewEnrollments: boolean;
  requireStepUpForSensitiveOps: boolean;
  requireNumberMatch: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MeshDeviceRecord {
  id: string;
  userId: string;
  displayName: string;
  platform: MeshPlatform;
  trustLevel: MeshTrustLevel;
  publicKeySpki: string;
  keyAlgorithm: MeshKeyAlgorithm;
  signCounter: number;
  lastIpCountry: string | null;
  lastSeenAt: string;
  enrolledAt: string;
  revokedAt: string | null;
  revokedReason: string | null;
}

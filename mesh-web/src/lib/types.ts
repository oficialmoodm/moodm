export type MeshPlatform = 'ios' | 'android' | 'windows' | 'macos' | 'linux' | 'web';

export interface MeshSecurityPolicy {
  userId: string;
  protectionEnabled: boolean;
  blockNewEnrollments: boolean;
  requireStepUpForSensitiveOps: boolean;
  requireNumberMatch: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MeshStatusResponse {
  status: true;
  rpId: string;
  portalUrl: string;
  policy: MeshSecurityPolicy;
  stepUpActive: boolean;
  counts: {
    trustedDevices: number;
    pendingRequests: number;
    passkeys: number;
    activity24h: number;
    unusedRecoveryCodes: number;
  };
}

export interface MeshDeviceSummary {
  id: string;
  displayName: string;
  platform: MeshPlatform;
  trustLevel: 'primary_authenticator' | 'trusted_client';
  keyAlgorithm: 'ES256' | 'EdDSA';
  lastIpCountry: string | null;
  lastSeenAt: string;
  enrolledAt: string;
  revokedAt: string | null;
}

export interface MeshPasskeySummary {
  id: string;
  name: string;
  coseAlgorithm: number;
  backedUp: number | boolean;
  deviceType: 'singleDevice' | 'multiDevice';
  rpId: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface MeshPendingChallenge {
  id: string;
  kind: 'login_approval' | 'device_enrollment' | 'password_change' | 'recovery_approval' | 'policy_change';
  requestingPlatform: MeshPlatform;
  requestingDeviceLabel: string;
  locationHint: string;
  challengeNonce: string;
  expiresAt: string;
  createdAt: string;
  /** Only populated locally in demo preview mode; NEVER returned by `/v1/mesh/challenges/pending`! */
  demoHintMatchCode?: string;
}

export interface MeshAuditEvent {
  id: string;
  topic: string;
  actorDeviceId: string | null;
  targetId: string | null;
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  locationHint: string | null;
  metadataJson: string;
  createdAt: string;
}

export interface MeshLoginChallengePrompt {
  status: 'mesh_approval_required';
  challengeId: string;
  matchCode: string;
  pollingToken: string;
  expiresAt: string;
}

export interface MeshUserProfile {
  id: string;
  name: string;
  email: string;
  image?: string | null;
}

export interface MeshEnrollmentStartResponse {
  status: true;
  ticketId: string;
  userId?: string;
  qrPayload: string;
  expiresAt: string;
}

export interface MeshEnrollmentStatusResponse {
  status: true;
  ticketId: string;
  ticketStatus: 'pending_scan' | 'awaiting_confirm' | 'completed' | 'expired' | 'cancelled';
  pendingDeviceName: string | null;
  pendingPlatform: MeshPlatform | null;
  pendingKeyAlgorithm: 'ES256' | 'EdDSA' | null;
  createdDeviceId: string | null;
  expiresAt: string;
  completedAt: string | null;
}

export interface MeshSessionSummary {
  id: string;
  isCurrent: boolean;
  userAgent: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  authMethod: string;
  stepUpActive: boolean;
  deviceId: string | null;
  deviceName: string | null;
  devicePlatform: MeshPlatform | null;
}

export interface MeshRecoveryCodeSlot {
  id: string;
  batchId: string;
  hint: string;
  usedAt: string | null;
  createdAt: string;
}

export interface MeshRecoveryCodesStatus {
  status: true;
  total: number;
  unused: number;
  used: number;
  lastGeneratedAt: string | null;
  codes: MeshRecoveryCodeSlot[];
}

export interface MeshApiErrorPayload {
  status?: false;
  code?: string;
  message: string;
  httpStatus: number;
}

export class MeshApiError extends Error {
  public readonly code: string;
  public readonly httpStatus: number;

  constructor(message: string, httpStatus: number, code = 'MESH_ERROR') {
    super(message);
    this.name = 'MeshApiError';
    this.httpStatus = httpStatus;
    this.code = code;
  }
}

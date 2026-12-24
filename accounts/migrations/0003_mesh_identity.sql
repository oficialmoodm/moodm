-- MESH Identity Foundation (Phase 1) — Additive D1 / SQLite Schema
-- Authority: accounts/ backend (independent of MESH VM runtime).
-- Default state: protectionEnabled = 0 (opt-in pilot; zero impact on existing Moodm users).

CREATE TABLE IF NOT EXISTS "mesh_security_policy" (
  "userId" TEXT NOT NULL PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  "protectionEnabled" INTEGER NOT NULL DEFAULT 0,
  "blockNewEnrollments" INTEGER NOT NULL DEFAULT 0,
  "requireStepUpForSensitiveOps" INTEGER NOT NULL DEFAULT 1,
  "requireNumberMatch" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "mesh_device" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "displayName" TEXT NOT NULL,
  "platform" TEXT NOT NULL,
  "trustLevel" TEXT NOT NULL,
  "publicKeySpki" TEXT NOT NULL,
  "keyAlgorithm" TEXT NOT NULL,
  "signCounter" INTEGER NOT NULL DEFAULT 0,
  "pushChannelTokenHash" TEXT,
  "lastIpCountry" TEXT,
  "lastSeenAt" TEXT NOT NULL,
  "enrolledAt" TEXT NOT NULL,
  "revokedAt" TEXT,
  "revokedReason" TEXT
);

CREATE INDEX IF NOT EXISTS "mesh_device_userId_idx" ON "mesh_device" ("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "mesh_device_publicKeySpki_uq" ON "mesh_device" ("publicKeySpki");

CREATE TABLE IF NOT EXISTS "mesh_device_session" (
  "sessionId" TEXT NOT NULL PRIMARY KEY REFERENCES "session" ("id") ON DELETE CASCADE,
  "userId" TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "deviceId" TEXT REFERENCES "mesh_device" ("id") ON DELETE SET NULL,
  "authMethod" TEXT NOT NULL,
  "stepUpVerifiedAt" TEXT,
  "createdAt" TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS "mesh_device_session_userId_idx" ON "mesh_device_session" ("userId");
CREATE INDEX IF NOT EXISTS "mesh_device_session_deviceId_idx" ON "mesh_device_session" ("deviceId");

CREATE TABLE IF NOT EXISTS "mesh_passkey" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "name" TEXT NOT NULL,
  "publicKeySpki" TEXT NOT NULL,
  "coseAlgorithm" INTEGER NOT NULL,
  "signCount" INTEGER NOT NULL DEFAULT 0,
  "transportsJson" TEXT NOT NULL DEFAULT '[]',
  "aaguid" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  "backedUp" INTEGER NOT NULL DEFAULT 0,
  "deviceType" TEXT NOT NULL DEFAULT 'singleDevice',
  "rpId" TEXT NOT NULL,
  "createdAt" TEXT NOT NULL,
  "lastUsedAt" TEXT,
  "revokedAt" TEXT
);

CREATE INDEX IF NOT EXISTS "mesh_passkey_userId_idx" ON "mesh_passkey" ("userId");

CREATE TABLE IF NOT EXISTS "mesh_webauthn_ceremony" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT REFERENCES "user" ("id") ON DELETE CASCADE,
  "purpose" TEXT NOT NULL,
  "challenge" TEXT NOT NULL UNIQUE,
  "rpId" TEXT NOT NULL,
  "expectedOriginsJson" TEXT NOT NULL,
  "contextJson" TEXT NOT NULL DEFAULT '{}',
  "expiresAt" TEXT NOT NULL,
  "consumedAt" TEXT,
  "createdAt" TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS "mesh_webauthn_ceremony_challenge_idx" ON "mesh_webauthn_ceremony" ("challenge");

CREATE TABLE IF NOT EXISTS "mesh_enrollment_ticket" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "originSessionId" TEXT NOT NULL,
  "secretHash" TEXT NOT NULL,
  "confirmationCodeHash" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pending_scan',
  "pendingDeviceName" TEXT,
  "pendingPlatform" TEXT,
  "pendingPublicKeySpki" TEXT,
  "pendingKeyAlgorithm" TEXT,
  "createdDeviceId" TEXT,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TEXT NOT NULL,
  "completedAt" TEXT,
  "createdAt" TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS "mesh_enrollment_ticket_userId_idx" ON "mesh_enrollment_ticket" ("userId");

CREATE TABLE IF NOT EXISTS "mesh_auth_challenge" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "kind" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "requestingPlatform" TEXT NOT NULL,
  "requestingDeviceLabel" TEXT NOT NULL,
  "ipHash" TEXT NOT NULL,
  "locationHint" TEXT NOT NULL,
  "matchCodeHash" TEXT NOT NULL,
  "challengeNonce" TEXT NOT NULL,
  "pollingTokenHash" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 3,
  "approvedByDeviceId" TEXT,
  "approvedByPasskeyId" TEXT,
  "issuedSessionToken" TEXT,
  "issuedDeviceId" TEXT,
  "expiresAt" TEXT NOT NULL,
  "resolvedAt" TEXT,
  "createdAt" TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS "mesh_auth_challenge_userId_status_idx" ON "mesh_auth_challenge" ("userId", "status");

CREATE TABLE IF NOT EXISTS "mesh_recovery_code" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "batchId" TEXT NOT NULL,
  "saltHex" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "codeHint" TEXT NOT NULL,
  "usedAt" TEXT,
  "usedIpHash" TEXT,
  "createdAt" TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS "mesh_recovery_code_userId_idx" ON "mesh_recovery_code" ("userId");

CREATE TABLE IF NOT EXISTS "mesh_audit_log" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "topic" TEXT NOT NULL,
  "actorDeviceId" TEXT,
  "targetId" TEXT,
  "riskLevel" TEXT NOT NULL,
  "locationHint" TEXT,
  "ipHash" TEXT,
  "metadataJson" TEXT NOT NULL DEFAULT '{}',
  "createdAt" TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS "mesh_audit_log_userId_createdAt_idx" ON "mesh_audit_log" ("userId", "createdAt");

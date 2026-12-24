import { randomHexId, sha256Hex } from '../security-helpers.ts';
import type { MeshAuthoritativeTopic, MeshRiskLevel } from './types.ts';

export interface AuditEntryInput {
  userId: string;
  topic: MeshAuthoritativeTopic;
  actorDeviceId?: string | null;
  targetId?: string | null;
  riskLevel?: MeshRiskLevel;
  locationHint?: string | null;
  clientIpRaw?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
}

/**
 * Writes an immutable, secret-free security audit record into `mesh_audit_log`.
 * IP addresses are one-way hashed (truncated SHA-256) for abuse correlation without storing raw PII.
 *
 * Security invariant (Requirement #4): ONLY the `accounts/` backend authority may write to this table.
 * No external or MESH VM script event is ever accepted here.
 */
export async function recordMeshAudit(db: D1Database, input: AuditEntryInput): Promise<string> {
  const id = `mal_${randomHexId(16)}`;
  const now = new Date().toISOString();
  const ipHash = input.clientIpRaw ? (await sha256Hex(`mesh-ip:${input.clientIpRaw}`)).slice(0, 24) : null;
  const safeMeta = input.metadata ? JSON.stringify(input.metadata) : '{}';

  await db
    .prepare(
      `INSERT INTO mesh_audit_log
        (id, userId, topic, actorDeviceId, targetId, riskLevel, locationHint, ipHash, metadataJson, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      input.userId,
      input.topic,
      input.actorDeviceId ?? null,
      input.targetId ?? null,
      input.riskLevel ?? 'low',
      (input.locationHint || '').slice(0, 80) || null,
      ipHash,
      safeMeta.slice(0, 1024),
      now,
    )
    .run();

  return id;
}

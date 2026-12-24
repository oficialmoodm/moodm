import {
  buildSignedDeviceHeaders,
  signChallengeDecision,
  signEnrollmentProof,
} from './crypto';
import type { MobileAuthenticatorIdentity } from './secure-vault';

export interface MobilePendingChallenge {
  id: string;
  kind: string;
  requestingPlatform: string;
  requestingDeviceLabel: string;
  locationHint: string;
  challengeNonce: string;
  expiresAt: string;
  createdAt: string;
  /** Local preview hint only (never returned by real authority). */
  demoMatchCode?: string;
}

export class MeshMobileClient {
  private readonly baseUrl: string;

  constructor(baseUrl = 'https://moodm-accounts.societext.workers.dev') {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  public async completeEnrollment(params: {
    privateKeyHex: string;
    publicKeySpki: string;
    ticketId: string;
    ephemeralSecret: string;
    userId: string;
    deviceName: string;
    platform: 'ios' | 'android';
  }): Promise<{ confirmationCode: string; message: string }> {
    const proofSignature = signEnrollmentProof({
      privateKeyHex: params.privateKeyHex,
      ticketId: params.ticketId,
      ephemeralSecret: params.ephemeralSecret,
      userId: params.userId,
      platform: params.platform,
      publicKeySpki: params.publicKeySpki,
    });

    const res = await fetch(`${this.baseUrl}/v1/mesh/enrollment/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ticketId: params.ticketId,
        ephemeralSecret: params.ephemeralSecret,
        deviceName: params.deviceName,
        platform: params.platform,
        keyAlgorithm: 'ES256',
        publicKeySpki: params.publicKeySpki,
        proofSignature,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      confirmationCode?: string;
      message?: string;
    };
    if (!res.ok || !data.confirmationCode) {
      throw new Error(data.message || `Error al vincular dispositivo (${res.status}).`);
    }
    return {
      confirmationCode: data.confirmationCode,
      message: data.message || 'Introduce este código en MESH Web.',
    };
  }

  public async fetchPendingChallenges(
    identity: MobileAuthenticatorIdentity,
    privateKeyHex: string,
  ): Promise<MobilePendingChallenge[]> {
    const pathname = '/v1/mesh/challenges/pending';
    const headers = buildSignedDeviceHeaders({
      privateKeyHex,
      deviceId: identity.deviceId,
      method: 'GET',
      pathname,
      accountEmail: identity.accountEmail,
    });

    const res = await fetch(`${this.baseUrl}${pathname}`, {
      method: 'GET',
      headers,
    });
    const data = (await res.json().catch(() => ({}))) as {
      challenges?: MobilePendingChallenge[];
      message?: string;
    };
    if (!res.ok) {
      throw new Error(data.message || `No se pudieron consultar solicitudes (${res.status}).`);
    }
    return data.challenges || [];
  }

  public async resolveChallenge(params: {
    identity: MobileAuthenticatorIdentity;
    privateKeyHex: string;
    challenge: MobilePendingChallenge;
    decision: 'approve' | 'deny';
    matchCode: string;
    signCounter: number;
  }): Promise<{ challengeStatus: string }> {
    const signature = signChallengeDecision({
      privateKeyHex: params.privateKeyHex,
      challengeId: params.challenge.id,
      userId: params.identity.userId,
      challengeNonce: params.challenge.challengeNonce,
      matchCode: params.matchCode,
      decision: params.decision,
      deviceId: params.identity.deviceId,
      signCounter: params.signCounter,
    });

    const res = await fetch(
      `${this.baseUrl}/v1/mesh/challenges/${encodeURIComponent(params.challenge.id)}/resolve`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision: params.decision,
          matchCode: params.decision === 'approve' ? params.matchCode : undefined,
          deviceId: params.identity.deviceId,
          signCounter: params.signCounter,
          signature,
        }),
      },
    );

    const data = (await res.json().catch(() => ({}))) as {
      challengeStatus?: string;
      message?: string;
    };
    if (!res.ok) {
      throw new Error(data.message || `No se pudo resolver la solicitud (${res.status}).`);
    }
    return { challengeStatus: data.challengeStatus || params.decision };
  }
}

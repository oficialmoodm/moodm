import {
  MeshApiError,
  type MeshAuditEvent,
  type MeshDeviceSummary,
  type MeshEnrollmentStartResponse,
  type MeshEnrollmentStatusResponse,
  type MeshLoginChallengePrompt,
  type MeshPasskeySummary,
  type MeshPendingChallenge,
  type MeshRecoveryCodesStatus,
  type MeshSecurityPolicy,
  type MeshSessionSummary,
  type MeshStatusResponse,
  type MeshUserProfile,
} from './types';
import {
  runBrowserPasskeyAssertion,
  runBrowserPasskeyRegistration,
  type ServerAssertionOptions,
  type ServerRegistrationOptions,
} from './webauthn-browser';
import {
  isNativeWindowsDesktop,
  nativeHttpRequest,
  nativeVaultClearToken,
  nativeVaultLoadToken,
  nativeVaultSaveToken,
} from './native-bridge';

const STORAGE_TOKEN_KEY = 'mesh_web_bearer_v1';
const STORAGE_API_KEY = 'mesh_web_api_base_v1';

export function getDefaultApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const saved = window.localStorage.getItem(STORAGE_API_KEY);
    const isStaleLocalDev = Boolean(saved && (saved.includes(':8787') || saved.includes('127.0.0.1:8788') || saved.includes('localhost:8788')));
    if (saved && !isStaleLocalDev) return saved.replace(/\/+$/, '');
    if (isStaleLocalDev && isNativeWindowsDesktop()) {
      window.localStorage.removeItem(STORAGE_API_KEY);
    }
  }
  if (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_MESH_API_URL) {
    return process.env.NEXT_PUBLIC_MESH_API_URL.replace(/\/+$/, '');
  }
  return 'https://moodm-accounts.societext.workers.dev';
}

export function saveApiBaseUrl(url: string): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_API_KEY, url.trim().replace(/\/+$/, ''));
  }
}

export function getStoredBearerToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.sessionStorage.getItem(STORAGE_TOKEN_KEY);
}

export function setStoredBearerToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  if (!token) {
    window.sessionStorage.removeItem(STORAGE_TOKEN_KEY);
    if (isNativeWindowsDesktop()) {
      void nativeVaultClearToken();
    }
  } else {
    window.sessionStorage.setItem(STORAGE_TOKEN_KEY, token);
    if (isNativeWindowsDesktop()) {
      void nativeVaultSaveToken(token);
    }
  }
}

export class MeshAuthorityClient {
  private baseUrl: string;
  private token: string | null;

  constructor(baseUrl?: string, token?: string | null) {
    this.baseUrl = (baseUrl || getDefaultApiBaseUrl()).replace(/\/+$/, '');
    this.token = token !== undefined ? token : getStoredBearerToken();
  }

  public setBaseUrl(url: string) {
    this.baseUrl = url.trim().replace(/\/+$/, '');
    saveApiBaseUrl(this.baseUrl);
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  public setToken(token: string | null) {
    this.token = token;
    setStoredBearerToken(token);
  }

  public getToken(): string | null {
    return this.token;
  }

  public async hydrateNativeSession(): Promise<string | null> {
    if (this.token || !isNativeWindowsDesktop()) return this.token;
    const saved = await nativeVaultLoadToken();
    if (saved) {
      this.token = saved;
      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem(STORAGE_TOKEN_KEY, saved);
      }
    }
    return this.token;
  }

  private async request<T>(
    path: string,
    opts: { method?: string; body?: unknown; headers?: Record<string, string>; skipAuth?: boolean } = {},
  ): Promise<{ status: number; data: T; headers: Headers }> {
    const headers: Record<string, string> = {
      ...(opts.headers || {}),
    };
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (!opts.skipAuth && this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const targetUrl = `${this.baseUrl}${path}`;
    const method = opts.method || 'GET';
    const bodyStr = opts.body !== undefined ? JSON.stringify(opts.body) : undefined;

    if (isNativeWindowsDesktop()) {
      const nativeRes = await nativeHttpRequest({
        url: targetUrl,
        method,
        headers,
        body: bodyStr,
      });
      const respHeaders = new Headers();
      for (const [k, v] of Object.entries(nativeRes.headers || {})) {
        try {
          respHeaders.set(k, v);
        } catch {
          // ignore invalid header names
        }
      }
      const newAuthToken = respHeaders.get('set-auth-token');
      if (newAuthToken) {
        this.setToken(newAuthToken);
      }
      let data: (T & { message?: string; code?: string }) | null = null;
      try {
        data = nativeRes.body ? (JSON.parse(nativeRes.body) as T & { message?: string; code?: string }) : null;
      } catch {
        data = null;
      }
      const ok = nativeRes.status >= 200 && nativeRes.status < 300;
      if (!ok && nativeRes.status !== 202) {
        throw new MeshApiError(
          data?.message || `Error del servidor (${nativeRes.status}).`,
          nativeRes.status,
          data?.code || 'MESH_ERROR',
        );
      }
      return { status: nativeRes.status, data: data as T, headers: respHeaders };
    }

    const res = await fetch(targetUrl, {
      method,
      headers,
      body: bodyStr,
    });

    const newAuthToken = res.headers.get('set-auth-token');
    if (newAuthToken) {
      this.setToken(newAuthToken);
    }

    const data = (await res.json().catch(() => null)) as T & { message?: string; code?: string };
    if (!res.ok && res.status !== 202) {
      throw new MeshApiError(
        data?.message || `Error del servidor (${res.status}).`,
        res.status,
        data?.code || 'MESH_ERROR',
      );
    }

    return { status: res.status, data, headers: res.headers };
  }

  public async healthCheck(): Promise<boolean> {
    try {
      if (isNativeWindowsDesktop()) {
        const res = await nativeHttpRequest({ url: `${this.baseUrl}/health`, method: 'GET' });
        return res.status >= 200 && res.status < 300;
      }
      const res = await fetch(`${this.baseUrl}/health`, { method: 'GET' });
      return res.ok;
    } catch {
      return false;
    }
  }

  public async getSession(): Promise<{ user: MeshUserProfile } | null> {
    if (!this.token) return null;
    try {
      const { data } = await this.request<{ user?: MeshUserProfile } | null>('/api/auth/get-session');
      return data?.user ? { user: data.user } : null;
    } catch {
      return null;
    }
  }

  public async signInEmail(
    email: string,
    password: string,
  ): Promise<
    | { kind: 'authenticated'; user: MeshUserProfile; token: string }
    | { kind: 'challenge'; challenge: MeshLoginChallengePrompt }
  > {
    const { status, data, headers } = await this.request<
      | { user: MeshUserProfile; token?: string }
      | MeshLoginChallengePrompt
    >('/api/auth/sign-in/email', {
      method: 'POST',
      skipAuth: true,
      headers: {
        'X-Mesh-Client-Platform': isNativeWindowsDesktop() ? 'windows' : 'web',
        'X-Mesh-Device-Label': isNativeWindowsDesktop() ? 'MESH Desktop (Windows)' : 'MESH Web Portal',
      },
      body: { email: email.trim().toLowerCase(), password },
    });

    if (status === 202 && 'challengeId' in data) {
      return { kind: 'challenge', challenge: data };
    }

    const signed = headers.get('set-auth-token') || ('token' in data && data.token ? data.token : '');
    if (signed) this.setToken(signed);
    return {
      kind: 'authenticated',
      user: ('user' in data ? data.user : { id: '', name: email, email }),
      token: signed,
    };
  }

  public async signInWithPasskey(email?: string): Promise<{ token: string }> {
    const optRes = await this.request<{
      status: true;
      ceremonyId: string;
      options: ServerAssertionOptions;
    }>('/v1/mesh/passkeys/assert/options', {
      method: 'POST',
      skipAuth: true,
      body: { purpose: 'authenticate', ...(email ? { email: email.trim().toLowerCase() } : {}) },
    });

    const credential = await runBrowserPasskeyAssertion(optRes.data.options);
    const verRes = await this.request<{ status: true; token: string }>(
      '/v1/mesh/passkeys/assert/verify',
      {
        method: 'POST',
        skipAuth: true,
        body: { ceremonyId: optRes.data.ceremonyId, credential },
      },
    );
    this.setToken(verRes.data.token);
    return { token: verRes.data.token };
  }

  public async pollLoginChallenge(
    challengeId: string,
    pollingToken: string,
  ): Promise<{ challengeStatus: string; token?: string }> {
    const { data } = await this.request<{ status: true; challengeStatus: string; token?: string }>(
      `/v1/mesh/challenges/${encodeURIComponent(challengeId)}/poll`,
      {
        method: 'POST',
        skipAuth: true,
        body: { pollingToken },
      },
    );
    if (data.challengeStatus === 'approved' && data.token) {
      this.setToken(data.token);
    }
    return data;
  }

  public async signOut(): Promise<void> {
    try {
      await this.request('/api/auth/sign-out', { method: 'POST', body: {} });
    } catch {
      // Clear local session regardless of network errors.
    } finally {
      this.setToken(null);
    }
  }

  public async getStatus(): Promise<MeshStatusResponse> {
    const { data } = await this.request<MeshStatusResponse>('/v1/mesh/status');
    return data;
  }

  public async getDevicesAndPasskeys(): Promise<{
    devices: MeshDeviceSummary[];
    passkeys: MeshPasskeySummary[];
  }> {
    const { data } = await this.request<{
      status: true;
      devices: MeshDeviceSummary[];
      passkeys: MeshPasskeySummary[];
    }>('/v1/mesh/devices');
    return { devices: data.devices || [], passkeys: data.passkeys || [] };
  }

  public async getPendingChallenges(): Promise<MeshPendingChallenge[]> {
    const { data } = await this.request<{ status: true; challenges: MeshPendingChallenge[] }>(
      '/v1/mesh/challenges/pending',
    );
    return data.challenges || [];
  }

  public async getAuditEvents(): Promise<MeshAuditEvent[]> {
    const { data } = await this.request<{ status: true; events: MeshAuditEvent[] }>('/v1/mesh/audit');
    return data.events || [];
  }

  public async stepUpWithPassword(password: string): Promise<{ stepUpExpiresAt: string }> {
    const { data } = await this.request<{ status: true; stepUpExpiresAt: string }>(
      '/v1/mesh/step-up/password',
      {
        method: 'POST',
        body: { password },
      },
    );
    return data;
  }

  public async stepUpWithPasskey(): Promise<{ stepUpExpiresAt: string }> {
    const optRes = await this.request<{
      status: true;
      ceremonyId: string;
      options: ServerAssertionOptions;
    }>('/v1/mesh/passkeys/assert/options', {
      method: 'POST',
      body: { purpose: 'step_up' },
    });
    const credential = await runBrowserPasskeyAssertion(optRes.data.options);
    const verRes = await this.request<{ status: true; stepUpExpiresAt: string }>(
      '/v1/mesh/passkeys/assert/verify',
      {
        method: 'POST',
        body: { ceremonyId: optRes.data.ceremonyId, credential },
      },
    );
    return verRes.data;
  }

  public async approveChallengeWithPasskey(
    challengeId: string,
    matchCode: string,
  ): Promise<{ challengeStatus: string }> {
    const optRes = await this.request<{
      status: true;
      ceremonyId: string;
      options: ServerAssertionOptions;
    }>('/v1/mesh/passkeys/assert/options', {
      method: 'POST',
      body: { purpose: 'challenge_approve', challengeId },
    });
    const credential = await runBrowserPasskeyAssertion(optRes.data.options);
    const verRes = await this.request<{ status: true; challengeStatus: string }>(
      '/v1/mesh/passkeys/assert/verify',
      {
        method: 'POST',
        body: { ceremonyId: optRes.data.ceremonyId, matchCode, credential },
      },
    );
    return verRes.data;
  }

  public async startDeviceEnrollment(): Promise<MeshEnrollmentStartResponse> {
    const { data } = await this.request<MeshEnrollmentStartResponse>('/v1/mesh/enrollment/start', {
      method: 'POST',
      body: {},
    });
    return data;
  }

  public async getEnrollmentStatus(ticketId: string): Promise<MeshEnrollmentStatusResponse> {
    const { data } = await this.request<MeshEnrollmentStatusResponse>(
      `/v1/mesh/enrollment/${encodeURIComponent(ticketId)}/status`,
    );
    return data;
  }

  public async completeDeviceEnrollment(params: {
    ticketId: string;
    ephemeralSecret: string;
    deviceName: string;
    platform: 'ios' | 'android' | 'windows' | 'macos' | 'linux' | 'web';
    keyAlgorithm: 'ES256' | 'EdDSA';
    publicKeySpki: string;
    proofSignature: string;
  }): Promise<{ confirmationCode: string; message: string }> {
    const { data } = await this.request<{
      status: true;
      confirmationCode: string;
      message: string;
    }>('/v1/mesh/enrollment/complete', {
      method: 'POST',
      skipAuth: true,
      body: params,
    });
    return data;
  }

  public async confirmDeviceEnrollment(
    ticketId: string,
    confirmationCode: string,
  ): Promise<{ deviceId: string; recoveryCodes: string[] | null }> {
    const { data } = await this.request<{
      status: true;
      deviceId: string;
      recoveryCodes: string[] | null;
    }>(`/v1/mesh/enrollment/${encodeURIComponent(ticketId)}/confirm`, {
      method: 'POST',
      body: { confirmationCode },
    });
    return data;
  }

  public async denyChallenge(challengeId: string): Promise<{ challengeStatus: string }> {
    const { data } = await this.request<{ status: true; challengeStatus: string }>(
      `/v1/mesh/challenges/${encodeURIComponent(challengeId)}/deny`,
      {
        method: 'POST',
        body: {},
      },
    );
    return data;
  }

  public async getSessions(): Promise<MeshSessionSummary[]> {
    const { data } = await this.request<{ status: true; sessions: MeshSessionSummary[] }>(
      '/v1/mesh/sessions',
    );
    return data.sessions || [];
  }

  public async revokeSession(sessionId: string): Promise<void> {
    await this.request(`/v1/mesh/sessions/${encodeURIComponent(sessionId)}/revoke`, {
      method: 'POST',
      body: {},
    });
  }

  public async getRecoveryCodesStatus(): Promise<MeshRecoveryCodesStatus> {
    const { data } = await this.request<MeshRecoveryCodesStatus>('/v1/mesh/recovery/codes/status');
    return data;
  }

  public async registerPasskey(
    name: string,
  ): Promise<{ credentialId: string; deviceType: string; recoveryCodes: string[] | null }> {
    const optRes = await this.request<{
      status: true;
      ceremonyId: string;
      options: ServerRegistrationOptions;
    }>('/v1/mesh/passkeys/register/options', {
      method: 'POST',
      body: {},
    });
    const credential = await runBrowserPasskeyRegistration(optRes.data.options);
    const verRes = await this.request<{
      status: true;
      credentialId: string;
      deviceType: string;
      recoveryCodes: string[] | null;
    }>('/v1/mesh/passkeys/register/verify', {
      method: 'POST',
      body: { ceremonyId: optRes.data.ceremonyId, name, credential },
    });
    return verRes.data;
  }

  public async revokeDevice(deviceId: string): Promise<void> {
    await this.request(`/v1/mesh/devices/${encodeURIComponent(deviceId)}/revoke`, {
      method: 'POST',
      body: {},
    });
  }

  public async revokePasskey(passkeyId: string): Promise<void> {
    await this.request(`/v1/mesh/passkeys/${encodeURIComponent(passkeyId)}/revoke`, {
      method: 'POST',
      body: {},
    });
  }

  public async revokeOtherSessions(): Promise<void> {
    await this.request('/v1/mesh/sessions/revoke-others', {
      method: 'POST',
      body: {},
    });
  }

  public async generateRecoveryCodes(): Promise<{ entropyBitsPerCode: number; recoveryCodes: string[] }> {
    const { data } = await this.request<{
      status: true;
      entropyBitsPerCode: number;
      recoveryCodes: string[];
    }>('/v1/mesh/recovery/codes/generate', {
      method: 'POST',
      body: {},
    });
    return data;
  }

  public async redeemRecoveryCode(params: {
    email: string;
    recoveryCode: string;
    newPassword: string;
  }): Promise<{ token: string; remainingRecoveryCodes: number; protectionEnabled: boolean; message: string }> {
    const { data } = await this.request<{
      status: true;
      token: string;
      remainingRecoveryCodes: number;
      protectionEnabled: boolean;
      message: string;
    }>('/v1/mesh/recovery/redeem', {
      method: 'POST',
      skipAuth: true,
      body: params,
    });
    if (data.token) this.setToken(data.token);
    return data;
  }

  public async updatePolicy(patch: {
    blockNewEnrollments?: boolean;
    requireStepUpForSensitiveOps?: boolean;
  }): Promise<MeshSecurityPolicy> {
    const { data } = await this.request<{ status: true; policy: MeshSecurityPolicy }>(
      '/v1/mesh/policy',
      {
        method: 'PUT',
        body: patch,
      },
    );
    return data.policy;
  }
}

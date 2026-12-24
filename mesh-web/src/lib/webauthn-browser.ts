/**
 * Browser WebAuthn Level 3 helper for MESH Web (`https://mesh.moodm.app`, shared RP ID `moodm.app`).
 * Encodes/decodes RFC 4648 §5 base64url payloads for `navigator.credentials.create` & `.get`.
 */

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.credentials !== 'undefined'
  );
}

export function base64UrlToBuffer(b64u: string): ArrayBuffer {
  const pad = b64u.length % 4 === 0 ? '' : '='.repeat(4 - (b64u.length % 4));
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

export function bufferToBase64Url(buf: ArrayBuffer | ArrayBufferView): string {
  const bytes =
    buf instanceof ArrayBuffer
      ? new Uint8Array(buf)
      : new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export interface ServerRegistrationOptions {
  rp: { id: string; name: string };
  user: { id: string; name: string; displayName: string };
  challenge: string;
  pubKeyCredParams: Array<{ type: 'public-key'; alg: number }>;
  timeout?: number;
  attestation?: AttestationConveyancePreference;
  authenticatorSelection?: AuthenticatorSelectionCriteria;
  excludeCredentials?: Array<{ id: string; type: 'public-key'; transports?: AuthenticatorTransport[] }>;
}

export interface ServerAssertionOptions {
  challenge: string;
  rpId: string;
  timeout?: number;
  userVerification?: UserVerificationRequirement;
  allowCredentials?: Array<{ id: string; type: 'public-key'; transports?: AuthenticatorTransport[] }>;
}

function mapWebAuthnError(err: unknown, fallback: string): Error {
  if (err instanceof DOMException) {
    if (err.name === 'SecurityError') {
      return new Error(
        'WebAuthn requiere usar http://localhost:3001 (no 127.0.0.1) o HTTPS en moodm.app.',
      );
    }
    if (err.name === 'NotAllowedError') {
      return new Error(
        'La operación con Passkey fue cancelada, expiró o no hay una Passkey guardada para este sitio en tu dispositivo.',
      );
    }
    if (err.name === 'InvalidStateError') {
      return new Error('Este autenticador ya tiene registrada una Passkey para esta cuenta.');
    }
    if (err.name === 'NotSupportedError') {
      return new Error('Tu dispositivo o navegador no soporta el algoritmo de esta Passkey.');
    }
  }
  return err instanceof Error ? err : new Error(fallback);
}

export async function runBrowserPasskeyRegistration(options: ServerRegistrationOptions) {
  if (!isWebAuthnSupported()) {
    throw new Error('Tu navegador no soporta WebAuthn / Passkeys en este contexto.');
  }

  const publicKey: PublicKeyCredentialCreationOptions = {
    rp: options.rp,
    user: {
      id: base64UrlToBuffer(options.user.id),
      name: options.user.name,
      displayName: options.user.displayName,
    },
    challenge: base64UrlToBuffer(options.challenge),
    pubKeyCredParams: options.pubKeyCredParams,
    timeout: options.timeout ?? 180_000,
    attestation: options.attestation ?? 'none',
    authenticatorSelection: options.authenticatorSelection ?? {
      residentKey: 'required',
      userVerification: 'required',
    },
    excludeCredentials: (options.excludeCredentials || []).map((c) => ({
      id: base64UrlToBuffer(c.id),
      type: 'public-key',
      transports: c.transports,
    })),
  };

  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential | null;
  } catch (err) {
    throw mapWebAuthnError(err, 'No se pudo registrar la passkey.');
  }
  if (!cred) {
    throw new Error('La ceremonia de registro de passkey fue cancelada.');
  }

  const attResp = cred.response as AuthenticatorAttestationResponse;
  const transports =
    typeof attResp.getTransports === 'function' ? attResp.getTransports() : [];

  return {
    id: cred.id,
    transports,
    response: {
      clientDataJSON: bufferToBase64Url(attResp.clientDataJSON),
      attestationObject: bufferToBase64Url(attResp.attestationObject),
    },
  };
}

export async function runBrowserPasskeyAssertion(options: ServerAssertionOptions) {
  if (!isWebAuthnSupported()) {
    throw new Error('Tu navegador no soporta WebAuthn / Passkeys en este contexto.');
  }

  const publicKey: PublicKeyCredentialRequestOptions = {
    challenge: base64UrlToBuffer(options.challenge),
    rpId: options.rpId,
    timeout: options.timeout ?? 180_000,
    userVerification: options.userVerification ?? 'required',
    allowCredentials: (options.allowCredentials || []).map((c) => ({
      id: base64UrlToBuffer(c.id),
      type: 'public-key',
      transports: c.transports,
    })),
  };

  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.get({ publicKey })) as PublicKeyCredential | null;
  } catch (err) {
    throw mapWebAuthnError(err, 'No se pudo verificar la passkey.');
  }
  if (!cred) {
    throw new Error('La verificación biométrica con passkey fue cancelada.');
  }

  const assertResp = cred.response as AuthenticatorAssertionResponse;
  return {
    id: cred.id,
    response: {
      clientDataJSON: bufferToBase64Url(assertResp.clientDataJSON),
      authenticatorData: bufferToBase64Url(assertResp.authenticatorData),
      signature: bufferToBase64Url(assertResp.signature),
      userHandle: assertResp.userHandle ? bufferToBase64Url(assertResp.userHandle) : null,
    },
  };
}

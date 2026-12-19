import { webcrypto } from 'node:crypto';

const b64u = (bytes: ArrayBuffer | Uint8Array) =>
  Buffer.from(
    bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes),
  ).toString('base64url');

// A real VAPID pair in the format of the VAPID_* settings
export async function makeVapid() {
  const pair = await webcrypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const jwk = await webcrypto.subtle.exportKey('jwk', pair.privateKey);
  return {
    VAPID_PUBLIC_KEY: b64u(
      await webcrypto.subtle.exportKey('raw', pair.publicKey),
    ),
    VAPID_PRIVATE_KEY: jwk.d as string,
    VAPID_SUBJECT: 'mailto:hello@goooodstuff.th',
  };
}

// A browser-like subscription key set (public key and auth secret)
export async function makeDeviceKeys() {
  const pair = await webcrypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  );
  return {
    p256dh: b64u(await webcrypto.subtle.exportKey('raw', pair.publicKey)),
    auth: b64u(webcrypto.getRandomValues(new Uint8Array(16))),
  };
}

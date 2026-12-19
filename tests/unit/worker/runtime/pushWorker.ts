import { buildPushPayload } from '@block65/webcrypto-web-push';

// Runs inside workerd (see pushRuntime.test.ts): makes a message with the library, then decrypts it as the browser would (RFC 8291)
const enc = new TextEncoder();
const toB64u = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

async function hkdf(
  salt: Uint8Array,
  ikm: Uint8Array,
  info: Uint8Array,
  bytes: number,
) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, [
    'deriveBits',
  ]);
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt, info },
      key,
      bytes * 8,
    ),
  );
}

async function decrypt(
  body: Uint8Array,
  device: CryptoKeyPair,
  devicePublic: Uint8Array,
  auth: Uint8Array,
) {
  const salt = body.slice(0, 16);
  const idLength = body[20];
  const serverPublic = body.slice(21, 21 + idLength);
  const ciphertext = body.slice(21 + idLength);
  const serverKey = await crypto.subtle.importKey(
    'raw',
    serverPublic,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const secret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: serverKey },
      device.privateKey,
      256,
    ),
  );
  const prk = await hkdf(
    auth,
    secret,
    concat(enc.encode('WebPush: info\0'), devicePublic, serverPublic),
    32,
  );
  const cek = await hkdf(
    salt,
    prk,
    enc.encode('Content-Encoding: aes128gcm\0'),
    16,
  );
  const nonce = await hkdf(
    salt,
    prk,
    enc.encode('Content-Encoding: nonce\0'),
    12,
  );
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, [
    'decrypt',
  ]);
  const padded = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: nonce },
      key,
      ciphertext,
    ),
  );
  let end = padded.length - 1;
  while (end > 0 && padded[end] === 0) end -= 1;
  return new TextDecoder().decode(padded.slice(0, end));
}

export default {
  async fetch(): Promise<Response> {
    const device = (await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits'],
    )) as CryptoKeyPair;
    const devicePublic = new Uint8Array(
      await crypto.subtle.exportKey('raw', device.publicKey),
    );
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const vapid = (await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair;
    const vapidJwk = await crypto.subtle.exportKey('jwk', vapid.privateKey);

    const message = { title: 'Booking confirmed', path: '/bookings', tag: 't' };
    const request = await buildPushPayload(
      { data: message, options: { ttl: 86400 } },
      {
        endpoint: 'https://fcm.googleapis.com/fcm/send/test',
        expirationTime: null,
        keys: { p256dh: toB64u(devicePublic), auth: toB64u(auth) },
      },
      {
        subject: 'mailto:hello@goooodstuff.th',
        publicKey: toB64u(
          await crypto.subtle.exportKey('raw', vapid.publicKey),
        ),
        privateKey: vapidJwk.d as string,
      },
    );
    const body = new Uint8Array(request.body as ArrayBuffer);
    return Response.json({
      plaintext: await decrypt(body, device, devicePublic, auth),
      headers: request.headers,
    });
  },
};

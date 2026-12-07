import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

const remoteKeySets = new Map<string, JWTVerifyGetKey>();

export function getProjectKeySet(supabaseUrl: string): JWTVerifyGetKey {
  const base = supabaseUrl.replace(/\/+$/, '');
  let keySet = remoteKeySets.get(base);
  if (!keySet) {
    keySet = createRemoteJWKSet(
      new URL(`${base}/auth/v1/.well-known/jwks.json`),
    );
    remoteKeySets.set(base, keySet);
  }
  return keySet;
}

export function readBearerToken(req: Request): string | null {
  const header = req.headers.get('Authorization') ?? '';
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match ? match[1] : null;
}

// Returns the user id for a valid Supabase access token, or null for anything else
export async function verifyAccessToken(
  token: string,
  supabaseUrl: string,
  keySet: JWTVerifyGetKey = getProjectKeySet(supabaseUrl),
): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, keySet, {
      issuer: `${supabaseUrl.replace(/\/+$/, '')}/auth/v1`,
      audience: 'authenticated',
    });
    return typeof payload.sub === 'string' && payload.sub ? payload.sub : null;
  } catch {
    return null;
  }
}

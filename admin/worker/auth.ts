import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import type { Env } from './env'

export type AuthResult =
  | { ok: true; email: string }
  | { ok: false; status: 401 | 403 | 500; error: string }

const TEAM_DOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.cloudflareaccess\.com$/i

function isUnset(value: unknown): boolean {
  if (typeof value !== 'string') return true
  const v = value.trim()
  // Empty, or a `<placeholder>` that was never replaced.
  return v === '' || /[<>]/.test(v)
}

export function parseAllowedEmails(raw: unknown): string[] {
  if (typeof raw !== 'string') return []
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e !== '')
}

/** True when the security-critical config is missing or still a placeholder. */
export function isMisconfigured(env: Env): boolean {
  if (isUnset(env.ACCESS_TEAM_DOMAIN) || isUnset(env.ACCESS_AUD)) return true
  if (!TEAM_DOMAIN_RE.test(env.ACCESS_TEAM_DOMAIN.trim())) return true
  if (isUnset(env.ADMIN_ORIGIN) || isUnset(env.PUBLIC_SITE_URL)) return true
  const emails = parseAllowedEmails(env.ALLOWED_EMAILS)
  if (emails.length === 0) return true
  if (emails.some((e) => /[<>\s]/.test(e))) return true
  return false
}

let remoteKeySet: JWTVerifyGetKey | undefined
let remoteKeySetDomain: string | undefined

/** Production key set: Cloudflare Access's public keys, created once per isolate. */
export function getRemoteKeySet(env: Env): JWTVerifyGetKey {
  const domain = env.ACCESS_TEAM_DOMAIN.trim()
  if (!remoteKeySet || remoteKeySetDomain !== domain) {
    remoteKeySet = createRemoteJWKSet(new URL(`https://${domain}/cdn-cgi/access/certs`))
    remoteKeySetDomain = domain
  }
  return remoteKeySet
}

/**
 * Verifies the Cloudflare Access JWT on a request and checks the email allow-list.
 * `keySet` is a parameter only so tests can supply a local JWKS. There is no
 * bypass of any kind: every path that is not a verified, allowed token fails.
 */
export async function verifyAccess(
  request: Request,
  env: Env,
  keySet: JWTVerifyGetKey,
): Promise<AuthResult> {
  if (isMisconfigured(env)) return { ok: false, status: 500, error: 'Server not configured' }

  const token = request.headers.get('Cf-Access-Jwt-Assertion')
  if (!token) return { ok: false, status: 401, error: 'Not signed in' }

  let email: unknown
  try {
    const { payload } = await jwtVerify(token, keySet, {
      issuer: `https://${env.ACCESS_TEAM_DOMAIN.trim()}`,
      audience: env.ACCESS_AUD.trim(),
      algorithms: ['RS256'],
      requiredClaims: ['exp'],
    })
    email = payload.email
  } catch {
    // Deliberately no detail about why, and the token is never logged.
    return { ok: false, status: 401, error: 'Not signed in' }
  }

  if (typeof email !== 'string' || email === '') {
    return { ok: false, status: 401, error: 'Not signed in' }
  }
  const normalised = email.trim().toLowerCase()
  if (!parseAllowedEmails(env.ALLOWED_EMAILS).includes(normalised)) {
    return { ok: false, status: 403, error: 'Not allowed' }
  }
  return { ok: true, email: normalised }
}

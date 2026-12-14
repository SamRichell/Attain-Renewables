import { SignJWT } from 'jose'
import { describe, expect, it } from 'vitest'
import { ADMIN, AUD, b64url, get, ISSUER, makeEnv, signToken, signWithWrongKey } from './helpers'

describe('auth', () => {
  it('no token → 401', async () => {
    const res = await get('/api/me')
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Not signed in' })
  })

  it('valid token → email', async () => {
    const res = await get('/api/me', await signToken())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ email: ADMIN })
  })

  it('bad signature → 401', async () => {
    expect((await get('/api/me', await signWithWrongKey())).status).toBe(401)
  })

  it('wrong aud → 401', async () => {
    expect((await get('/api/me', await signToken({ aud: 'someone-else' }))).status).toBe(401)
  })

  it('wrong iss → 401', async () => {
    expect((await get('/api/me', await signToken({ iss: 'https://evil.cloudflareaccess.com' }))).status).toBe(401)
  })

  it('expired → 401', async () => {
    const exp = Math.floor(Date.now() / 1000) - 3600
    expect((await get('/api/me', await signToken({ exp }))).status).toBe(401)
  })

  it('alg none → 401', async () => {
    const header = b64url(JSON.stringify({ alg: 'none', typ: 'JWT' }))
    const payload = b64url(
      JSON.stringify({ email: ADMIN, iss: ISSUER, aud: AUD, exp: Math.floor(Date.now() / 1000) + 3600 }),
    )
    const res = await get('/api/me', `${header}.${payload}.`)
    expect(res.status).toBe(401)
  })

  it('HS256 token → 401', async () => {
    const token = await new SignJWT({ email: ADMIN })
      .setProtectedHeader({ alg: 'HS256', kid: 'k1' })
      .setIssuer(ISSUER)
      .setAudience(AUD)
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('a-shared-secret-of-sufficient-length-1234'))
    expect((await get('/api/me', token)).status).toBe(401)
  })

  it('token without email → 401', async () => {
    expect((await get('/api/me', await signToken({ email: null }))).status).toBe(401)
  })

  it('email not in the list → 403', async () => {
    const res = await get('/api/me', await signToken({ email: 'intruder@example.test' }))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'Not allowed' })
  })

  it('email allowed regardless of case', async () => {
    const res = await get('/api/me', await signToken({ email: 'ADMIN@EXAMPLE.TEST' }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ email: 'admin@example.test' })
  })

  it('does not read tokens from cookies or the query string', async () => {
    const token = await signToken()
    const viaCookie = await (await import('./helpers')).call(
      new Request('https://admin.example.test/api/me', { headers: { Cookie: `CF_Authorization=${token}` } }),
    )
    expect(viaCookie.status).toBe(401)
    expect((await get(`/api/me?token=${token}`)).status).toBe(401)
  })

  describe('fail closed on config', () => {
    const cases: [string, Parameters<typeof makeEnv>[0]][] = [
      ['placeholder team domain', { ACCESS_TEAM_DOMAIN: '<team>.cloudflareaccess.com' }],
      ['placeholder AUD', { ACCESS_AUD: '<access-application-aud-tag>' }],
      ['empty ALLOWED_EMAILS', { ALLOWED_EMAILS: '' }],
      ['whitespace/comma-only ALLOWED_EMAILS', { ALLOWED_EMAILS: ' , ,' }],
      ['empty AUD', { ACCESS_AUD: '' }],
      ['non-Access team domain', { ACCESS_TEAM_DOMAIN: 'evil.example.com' }],
    ]
    for (const [name, overrides] of cases) {
      it(`${name} → 500, even with a valid token`, async () => {
        const res = await get('/api/me', await signToken(), makeEnv(overrides))
        expect(res.status).toBe(500)
        expect(await res.json()).toEqual({ error: 'Server not configured' })
      })
    }

    it('the committed wrangler.jsonc values are rejected', async () => {
      const res = await get(
        '/api/me',
        await signToken(),
        makeEnv({ ACCESS_TEAM_DOMAIN: '<team>.cloudflareaccess.com', ACCESS_AUD: '<access-application-aud-tag>', ALLOWED_EMAILS: '' }),
      )
      expect(res.status).toBe(500)
    })
  })
})

import { createClient } from 'npm:@supabase/supabase-js@2'
import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from 'npm:jose@6'
import { deleteAccount } from './deletion.ts'

const url = Deno.env.get('SUPABASE_URL')!
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const clientId = Deno.env.get('TRADE_HELPER_APPLE_CLIENT_ID')
const teamId = Deno.env.get('TRADE_HELPER_APPLE_TEAM_ID')
const keyId = Deno.env.get('TRADE_HELPER_APPLE_KEY_ID')
const keyText = Deno.env.get('TRADE_HELPER_APPLE_PRIVATE_KEY')?.replaceAll('\\n', '\n')

const appleKeys = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'))

async function apple(action: 'token' | 'revoke', values: Record<string,string>) {
  if (!clientId || !teamId || !keyId || !keyText) throw new Error('Apple token settings are missing.')
  const key = await importPKCS8(keyText, 'ES256')
  const secret = await new SignJWT({}).setProtectedHeader({ alg: 'ES256', kid: keyId }).setIssuer(teamId)
    .setSubject(clientId).setAudience('https://appleid.apple.com').setIssuedAt().setExpirationTime('5m').sign(key)
  return fetch('https://appleid.apple.com/auth/' + action, { method: 'POST', signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({ client_id: clientId, client_secret: secret, ...values }) })
}

async function removeScreenshots(owner: string) {
  const storage = admin.storage.from('trade-screenshots')
  for (;;) {
    const batch = await admin.rpc('journal_screenshot_batch', { account_id: owner })
    if (batch.error) throw batch.error
    const paths = (batch.data as { path: string }[]).map(item => item.path)
    if (!paths.length) break
    const removed = await storage.remove(paths)
    if (removed.error) throw removed.error
  }
}

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405 })
  const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return new Response('Unauthorized', { status: 401 })
  const auth = await admin.auth.getUser(token)
  const user = auth.data.user
  if (auth.error || !user) return new Response('Unauthorized', { status: 401 })
  const owner = user.id
  try {
    const input = await request.json()
    if (input.action === 'remember' && typeof input.code === 'string') {
      const grant = await apple('token', { code: input.code, grant_type: 'authorization_code' })
      if (!grant.ok) throw new Error('Could not exchange Apple authorization.')
      const payload = await grant.json()
      const { payload: verified } = await jwtVerify(payload.id_token, appleKeys, { issuer: 'https://appleid.apple.com', audience: clientId })
      const appleIdentity = user.identities?.find(identity => identity.provider === 'apple')
      if (!appleIdentity || (appleIdentity.identity_data?.sub ?? appleIdentity.id) !== verified.sub ||
        typeof payload.refresh_token !== 'string') return new Response('Unauthorized', { status: 403 })
      const stored = await admin.rpc('journal_save_apple_grant', { account_id: owner, token: payload.refresh_token })
      if (stored.error) throw stored.error
      return new Response(null, { status: 204 })
    }
    if (input.action !== 'delete') return new Response('Invalid request', { status: 400 })
    return Response.json(await deleteAccount({
      begin: async () => {
        const result = await admin.rpc('journal_begin_deletion', { account_id: owner })
        if (result.error) throw result.error
        return result.data === true
      },
      readGrant: async () => {
        const result = await admin.from('journal_apple_grants').select('refresh_token').eq('owner', owner).maybeSingle()
        if (result.error) throw result.error
        return result.data?.refresh_token ?? null
      },
      revokeApple: async token => {
        const result = await apple('revoke', { token, token_type_hint: 'refresh_token' })
        if (!result.ok) throw new Error('Could not revoke Apple authorization.')
      },
      markAppleRevoked: async () => {
        const result = await admin.rpc('journal_record_apple_revocation', { account_id: owner })
        if (result.error) throw result.error
      },
      removeScreenshots: () => removeScreenshots(owner),
      removeUser: async () => {
        const result = await admin.auth.admin.deleteUser(owner)
        if (result.error?.code !== 'user_not_found' && result.error) throw result.error
      },
    }))
  } catch (error) {
    console.error('Account operation failed', error instanceof Error ? error.message : 'database or storage request failed')
    return Response.json({ error: 'Unable to finish the account operation.' }, { status: 502 })
  }
})

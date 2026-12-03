import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deleteAccount } from '../supabase/functions/apple-account/deletion'

test('account deletion resumes after Apple or Storage fails and preserves the revocation receipt', async () => {
  let grant: string | null = 'apple-refresh-token'
  let appleRevoked = false
  let revokeAttempts = 0
  let storageAttempts = 0
  let userDeleted = false
  const steps = {
    begin: async () => appleRevoked,
    readGrant: async () => grant,
    revokeApple: async (token: string) => {
      assert.equal(token, 'apple-refresh-token')
      if (++revokeAttempts === 1) throw new Error('Apple unavailable')
    },
    markAppleRevoked: async () => {
      appleRevoked = true
      grant = null
    },
    removeScreenshots: async () => {
      if (++storageAttempts === 1) throw new Error('Storage unavailable')
    },
    removeUser: async () => { userDeleted = true },
  }
  await assert.rejects(deleteAccount(steps), /Apple unavailable/)
  assert.equal(grant, 'apple-refresh-token')
  assert.equal(storageAttempts, 0)
  await assert.rejects(deleteAccount(steps), /Storage unavailable/)
  assert.equal(grant, null)
  assert.equal(userDeleted, false)
  assert.deepEqual(await deleteAccount(steps), { deleted: true, appleRevoked: true })
  assert.equal(revokeAttempts, 2)
  assert.equal(userDeleted, true)
})

test('the absence of an Apple grant still allows account and screenshot removal', async () => {
  const operations: string[] = []
  const result = await deleteAccount({
    begin: async () => false,
    readGrant: async () => null,
    revokeApple: async () => { assert.fail('No grant to revoke') },
    markAppleRevoked: async () => { assert.fail('No revocation to persist') },
    removeScreenshots: async () => { operations.push('storage') },
    removeUser: async () => { operations.push('user') },
  })
  assert.deepEqual(operations, ['storage', 'user'])
  assert.deepEqual(result, { deleted: true, appleRevoked: false })
})

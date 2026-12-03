type Deletion = {
  begin: () => Promise<boolean>
  readGrant: () => Promise<string | null>
  revokeApple: (token: string) => Promise<void>
  markAppleRevoked: () => Promise<void>
  removeScreenshots: () => Promise<void>
  removeUser: () => Promise<void>
}

export async function deleteAccount(steps: Deletion) {
  let appleRevoked = await steps.begin()
  if (!appleRevoked) {
    const token = await steps.readGrant()
    if (token) {
      await steps.revokeApple(token)
      await steps.markAppleRevoked()
      appleRevoked = true
    }
  }
  await steps.removeScreenshots()
  await steps.removeUser()
  return { deleted: true, appleRevoked }
}

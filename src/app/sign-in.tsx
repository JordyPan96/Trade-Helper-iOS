import { Redirect } from 'expo-router'
import * as Apple from 'expo-apple-authentication'
import * as Crypto from 'expo-crypto'
import { Platform, View } from 'react-native'
import { previewAvailable, useJournal } from '@/data/useJournal'
import { Button, Card, Copy, Screen, confirm } from '@/ui/primitives'

export default function SignIn() {
  const state = useJournal()
  if (state.journal) return <Redirect href="/" />
  if (state.deletionPending) return <Screen title="Account Deletion Pending">
    <Copy>Your deletion request was saved. Try again to finish removing your account and journal.</Copy>
    <Button title="Retry Account Deletion" tone="danger" onPress={() => void state.removeAccount()} loading={state.busy} />
    <Button title="Log Out" tone="quiet" disabled={state.busy}
      onPress={() => confirm('Log Out?', 'Are you sure you want to log out?', 'Log Out', () => void state.logout())} />
  </Screen>
  const apple = async () => {
    try {
      const nonce = Crypto.randomUUID()
      const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce)
      const credential = await Apple.signInAsync({
        nonce: hashed, requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL],
      })
      await state.signIn(credential, nonce)
    } catch (error) {
      if (typeof error === 'object' && error && 'code' in error && error.code === 'ERR_REQUEST_CANCELED') return
      const { Alert } = await import('react-native')
      Alert.alert('Could not sign in', 'Please try signing in with Apple again.')
    }
  }
  return <Screen title="Trade Helper">
    <View style={{ marginTop: 36, gap: 18 }}>
      {state.deletionComplete === null ?
        <Copy>Record your setups, manage risk and review your trading performance.</Copy> :
        <Card tone="green">
          <Copy muted={false}>Your account and journal were deleted.</Copy>
          {!state.deletionComplete && <Copy>If Trade Helper is listed under Settings → your name → Sign in with Apple, select it and tap Delete to remove the Apple connection.</Copy>}
        </Card>}
      <Card>
        {state.setup && Platform.OS === 'ios' ?
          <Apple.AppleAuthenticationButton buttonType={Apple.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={Apple.AppleAuthenticationButtonStyle.BLACK} cornerRadius={10} onPress={() => { if (!state.busy) void apple() }}
            style={{ width: '100%', height: 48 }} /> :
          <Copy>Sign in with Apple is available in a configured iPhone build.</Copy>}
        {state.session && <Button title="Retry Loading Journal" tone="secondary" onPress={() => void state.reload()} loading={state.loading} />}
        {previewAvailable && <Button title="Open Local Preview" onPress={state.startPreview} />}
      </Card>
    </View>
  </Screen>
}

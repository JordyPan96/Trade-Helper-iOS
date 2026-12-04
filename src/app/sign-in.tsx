import { Redirect } from 'expo-router'
import * as Apple from 'expo-apple-authentication'
import * as Crypto from 'expo-crypto'
import { useState } from 'react'
import { Image, Keyboard, Linking, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { previewAvailable, useJournal } from '@/data/useJournal'
import { Button, Card, Copy, Field, Screen, ScreenHeading, confirm, styles } from '@/ui/primitives'
import { colors } from '@/ui/theme'

const welcomeArt = require('../../assets/welcome-trade-journal.png')
const pageWidth = 520
const sidePadding = 22
const privacyUrl = process.env.EXPO_PUBLIC_PRIVACY_URL?.trim()

export default function SignIn() {
  const state = useJournal()
  const [emailForm, setEmailForm] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const { width, height } = useWindowDimensions()
  const artHeight = Math.min((Math.min(width, pageWidth) - sidePadding * 2) / 1.15, height * 0.48)
  if (state.journal) return <Redirect href="/" />
  if (state.deletionPending) return <Screen title="Account Deletion Pending">
    <Copy>Your deletion request was saved. Try again to finish removing your account and journal.</Copy>
    <Button title="Retry Account Deletion" tone="danger" onPress={() => void state.removeAccount()} loading={state.busy} />
    <Button title="Log Out" tone="quiet" disabled={state.busy}
      onPress={() => confirm('Log Out?', 'Are you sure you want to log out?', 'Log Out', () => void state.logout())} />
  </Screen>
  if (emailForm && !state.session) {
    const valid = /^\S+@\S+\.\S+$/.test(email.trim()) && !!password
    const submit = async () => {
      if (!valid || state.busy) return
      Keyboard.dismiss()
      if (await state.signInWithEmail(email, password)) setPassword('')
    }
    return <Screen title="Sign in with email" back={() => {
      if (state.busy) return
      Keyboard.dismiss()
      state.clearError()
      setPassword('')
      setEmailForm(false)
    }}>
      <Field title="Email" testID="review-email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false}
        autoComplete="email" keyboardType="email-address" editable={!state.busy} />
      <Field title="Password" testID="review-password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password"
        returnKeyType="go" onSubmitEditing={() => void submit()} editable={!state.busy} />
      <Button title="Sign In" testID="review-submit" onPress={() => void submit()} disabled={!valid} loading={state.busy} />
    </Screen>
  }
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
  return <SafeAreaView style={styles.shell}>
    <ScrollView contentContainerStyle={welcomeStyles.page}>
      <View style={welcomeStyles.intro}>
        <ScreenHeading title="Trade Helper" />
        {state.deletionComplete === null ?
          <Text style={welcomeStyles.description}>Record your setups, manage risk and review your trading performance.</Text> :
          <Card tone="green">
            <Copy muted={false}>Your account and journal were deleted.</Copy>
            {!state.deletionComplete && <Copy>If Trade Helper is listed under Settings → your name → Sign in with Apple, select it and tap Delete to remove the Apple connection.</Copy>}
          </Card>}
      </View>
      <View style={welcomeStyles.hero}>
        {state.deletionComplete === null && <Image source={welcomeArt} testID="welcome-art" accessible={false}
          resizeMode="contain" style={{ width: '100%', height: artHeight }} />}
      </View>
      <View style={welcomeStyles.actions}>
        {state.setup && Platform.OS === 'ios' ?
          <Apple.AppleAuthenticationButton buttonType={Apple.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={Apple.AppleAuthenticationButtonStyle.BLACK} cornerRadius={10} onPress={() => { if (!state.busy) void apple() }}
            style={welcomeStyles.appleButton} /> :
          <Copy>Sign in with Apple is available in a configured iPhone build.</Copy>}
        {state.session && <Button title="Retry Loading Journal" tone="secondary" onPress={() => void state.reload()} loading={state.loading} />}
        {state.setup && !state.session && <Button title="Sign in with email" testID="email-sign-in" tone="quiet" disabled={state.busy || state.loading} onPress={() => {
          state.clearError()
          setEmailForm(true)
        }} />}
        {previewAvailable && <Button title="Open Local Preview" onPress={state.startPreview} />}
        {privacyUrl && <Button title="Privacy Policy" tone="quiet" small onPress={() => void Linking.openURL(privacyUrl)} />}
      </View>
    </ScrollView>
  </SafeAreaView>
}

const welcomeStyles = StyleSheet.create({
  page: { flexGrow: 1, alignSelf: 'center', width: '100%', maxWidth: pageWidth, paddingHorizontal: sidePadding, paddingTop: 36, paddingBottom: 24, gap: 20 },
  intro: { gap: 8 },
  description: { color: colors.muted, fontSize: 16, lineHeight: 24 },
  hero: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  actions: { gap: 12 },
  appleButton: { width: '100%', height: 52 },
})

import type { ConfigContext, ExpoConfig } from 'expo/config'

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Trade Helper',
  slug: 'trade-helper',
  scheme: 'tradehelper',
  version: '1.0.0',
  icon: './assets/icon.png',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  ios: {
    bundleIdentifier: process.env.TRADE_HELPER_BUNDLE_ID || 'com.tradehelper.journal',
    buildNumber: process.env.TRADE_HELPER_BUILD_NUMBER || '1',
    supportsTablet: false,
    usesAppleSignIn: true,
    infoPlist: { ITSAppUsesNonExemptEncryption: false },
  },
  web: { output: 'single' },
  plugins: [
    'expo-router',
    'expo-apple-authentication',
    ['expo-image-picker', { photosPermission: 'Choose chart screenshots to attach to your trade journal.', cameraPermission: false, microphonePermission: false }],
    'expo-secure-store',
    'expo-sharing',
    'expo-mail-composer',
    '@react-native-community/datetimepicker',
  ],
})

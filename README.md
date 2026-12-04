# Trade Helper

iPhone trading journal for manually recording FX and gold trades. [Development plan and acceptance evidence](DEVELOPMENT_PLAN.md) · [Design boards](design/current-ui/README.md) · [App Store readiness audit](APP_STORE_REVIEW.md)

## Local development

Use Node.js 22.13 or later and npm. Install dependencies with `npm ci`, then run `npm run check` for TypeScript and domain/PostgreSQL tests. `npm start` runs Metro for an installed Expo development client. Copy `.env.example` to `.env` and enter the Supabase project URL and publishable key for native development.

There is a browser-only preview for development without a connected account:

```powershell
$env:EXPO_PUBLIC_ENABLE_WEB_PREVIEW = '1'
npx expo export --platform web --output-dir dist/web
node tests/browser-smoke.mjs
```

The preview keeps disposable records in browser storage and uses fixture FX rates. The test uses installed Microsoft Edge by default. Set `BROWSER_CHANNEL=chrome` if Chrome is available instead. Native builds use Apple authentication and Supabase. No private secrets belong in `EXPO_PUBLIC_*`.

## Test environment

1. Create or select a test Supabase project. Enable the Apple provider for the project's native bundle ID and link the CLI. Use `supabase db push --remote --dry-run` to confirm the target and migrations, then apply them with `supabase db push --remote`.
2. Deploy `refresh-fx` and `apple-account` from `supabase/functions`. Configure `TRADE_HELPER_CRON_SECRET`, and the Apple service settings `TRADE_HELPER_APPLE_CLIENT_ID`, `TRADE_HELPER_APPLE_TEAM_ID`, `TRADE_HELPER_APPLE_KEY_ID` and `TRADE_HELPER_APPLE_PRIVATE_KEY` as function secrets.
3. Store the refresh function URL in Vault as `trade_helper_refresh_url` and the same job key as `trade_helper_cron_secret`. Apply `supabase/schedule-refresh.sql`. Invoke the function once with the scheduler key to seed the previous seven days of USD reference rates. Verify stored rows, one cross rate, and the first scheduled job response.
4. Connect this repository to Codemagic and run `ios-native-check` on `main`. It uses the same Expo Prebuild, CocoaPods and Xcode as the release, compiles the iOS Release target without signing, and publishes the build log.
5. Set the environment groups and signing references named in `codemagic.yaml`. Enable Sign in with Apple for the selected bundle ID and set the numeric App Store Connect app ID. Configure the public support email and privacy policy URL to test the support and privacy links.
6. Run `ios-development` for a registered iPhone. Run `ios-testflight` for a signed internal-only build. Add the processed build to the intended internal TestFlight group and complete the real-device acceptance checklist in the development plan.

The workflows require the registered bundle ID, the HTTPS Supabase project URL, and its publishable or legacy anon key. Before signing, TestFlight checks the numeric App Store Connect app ID, the Apple Sign In provider flag, and the deployed sync function's anonymous permission. Internal testing accepts omitted contact settings and validates any settings supplied. The TestFlight workflow reads the last build number from App Store Connect before Expo generates the native project. Before upload, it checks the exported IPA's bundle ID and build number and reads the signed main executable to confirm its application identifier and Sign in with Apple entitlement. [Apple code-signing entitlements](https://developer.apple.com/documentation/technotes/tn3125-inside-code-signing-provisioning-profiles) The Codemagic workflows use Xcode 27.2. Expo SDK 58 requires Xcode 26.4 or newer. [Codemagic Xcode 27.2 image](https://docs.codemagic.io/specs-macos/xcode-27-2/) · [Expo SDK requirements](https://docs.expo.dev/versions/v58.0.0/)

The Postgres test uses local PostgreSQL with representative Auth and Storage policy fixtures. To exercise the deployed Supabase project, run `node --env-file=.env tests/hosted-smoke.mjs` with `TRADE_HELPER_SMOKE_PROJECT` set to that project's reference and `TRADE_HELPER_SMOKE_SERVICE_KEY` supplied through the current process. The test creates two disposable accounts and cleans up their data and files. Native Apple sign-in and TestFlight validation use the configured environment above.

To verify FX refresh, close and account deletion recovery in the signed-in web client, build with the fixture URL in a separate shell. The browser intercepts requests to this reserved domain. It verifies the previous lot estimate survives an FX failure, then updates on retry and on foregrounding. It loads, sorts, filters and exports 752 closed trades and verifies the balance and records agree after a simulated close and removal during pagination. It also checks that a profile save detects an intervening strategy change and reloads the journal. Returning to the foreground with unchanged data makes one sync check and skips historical pages. A failed check shows a retry while preserving the current form. A filled entry edited on another device updates the open position details and its realized R multiple. It drops reads after a successful close and simulates an interrupted deletion that resumes after reload.

```powershell
$env:EXPO_PUBLIC_SUPABASE_URL = 'https://receipt-fixture.invalid'
$env:EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'receipt-fixture-key'
npx expo export --platform web --output-dir dist/web-receipt
node tests/browser-smoke.mjs --receipt
```

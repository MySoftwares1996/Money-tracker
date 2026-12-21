# Monthly Expenses

An Android app for tracking daily and monthly spending: add transactions, set budgets, see where the money went this month and
across the year, keep repeating expenses, and (optionally) pick up bank and card messages as entries to check. English only.

Built with React Native and Expo. Package: `com.moneyhub.app`.

**Latest APK:** https://github.com/MySoftwares1996/Money-tracker/releases/latest (each Build APK run attaches the signed APK
there; install it over the existing app).

## Run and check

```
npm install
npm run verify        # code check, accessibility, native check and the tests
npx expo prebuild -p android
cd android && ./gradlew assembleRelease
```

The release APK is written to `android/app/build/outputs/apk/release/`.

## Signing

Release builds are signed with the app's own keystore when these are set (see `plugins/withReleaseSigning.js`):
`ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
The keystore is never committed. Every update must be signed with the same key.

## Layout

- `App.js`, `index.js`: the app shell (Expenses and Add transaction).
- `src/screens/`: the two screens. `src/`: the logic, store, theme and shared components.
- `modules/native-tools/`: Kotlin native code (bank-message reader and helpers).
- `assets/`: icon, splash, fonts and sounds.
- `tests/`: the test runner and suites (`npm test`).

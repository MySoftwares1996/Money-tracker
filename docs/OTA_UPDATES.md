# Updates: over the air (OTA) or a new APK

Money Hub gets updates over the air from Expo's update service (EAS Update). The app checks when it opens, downloads a new
update in the background and uses it from the next start. No new APK is needed for that.

## Which one?

| Change | How it goes out |
| --- | --- |
| Only JavaScript (`src/`, `App.js`, `assets/`, tests) | **Publish OTA update** |
| Anything under `modules/`, `plugins/`, `app.json`, or a new native library in `package.json` | **Build APK** (ask the owner first) |

## Version numbers

Both workflows set the version themselves and commit it back (`src/versionCore.js`, `scripts/version.mjs`):

| Release | Version | Runtime version |
| --- | --- | --- |
| **Build APK** | the middle number goes up: 1.0.x → **1.1.0** → 1.2.0 (and a new Android versionCode) | becomes the APK's version: `1.1.0` |
| **Publish OTA update** | the last number goes up: 1.1.0 → **1.1.1** → 1.1.2 | unchanged |

An update reaches only phones whose APK has the same runtime version, so updates 1.1.1, 1.1.2 go to the 1.1.0 APK, and after
the next APK (1.2.0) the updates are 1.2.1, 1.2.2. Do not change `version` or `runtimeVersion` in `app.json` by hand.

## Releasing (one run per release)

1. Merge everything that is ready together.
2. Actions > **Publish OTA update** > Run workflow, on the default branch, with a short message.
   It runs `npm run verify` and `npm run compile:native`, then publishes to the `production` channel.
3. On the phone: open the app, close it, open it again.

Neither workflow starts by itself: merging or pushing starts nothing.

## One-time setup (done)

- `app.json`: `updates.enabled`, `updates.url` (`https://u.expo.dev/<projectId>`), the `expo-channel-name: production` header,
  `extra.eas.projectId` and `owner`. The APK carries these; an APK built before they were added never receives updates.
- Repository secret `EXPO_TOKEN`: an Expo access token (expo.dev > Account settings > Access tokens).

## First-time setup for Money Hub (this app has its own Expo project)

Money Hub does not share the Monthly Expenses update service, so its updates need their own Expo project:

1. On expo.dev create a project (name `money-hub`, slug `money-hub`), or run `npx eas-cli init` in this folder. Copy its project id.
2. `node scripts/set-expo-project.mjs <project id>` writes the update address into `app.json`; commit it.
3. Add the repository secret `EXPO_TOKEN` (expo.dev > Account settings > Access tokens) and the signing-key secrets used by Build APK.
4. Run **Build APK** once. Only an APK built after step 2 receives updates; from then on JavaScript changes go out with **Publish OTA update**.

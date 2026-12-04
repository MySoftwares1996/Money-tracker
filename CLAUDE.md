# Working on this project

## Owner's rule: no build without the owner's approval

Never start a build, of any kind, without the owner's say-so: Build APK, Publish OTA update, Play bundle, or any other workflow that
builds or publishes. When a change needs a build, **hold it, tell the owner what is waiting and why, and ask**. Only after the owner
approves, start it. Merging or pushing to `main` starts nothing, so code can be pushed while a build is held. One approval covers one run.

## Owner's rule: preview every change first, as images AND a video

For every new change that can be seen in the app (a screen, a layout, a colour, an animation, a new step), show the owner a
preview **before** it is merged to `main` or published as an update:

1. **Still images**: one screenshot for each state that changes (for example: opening, normal, on a break, goal reached,
   after a tap). PNG, phone size (390 x 844 at 2x).
2. **A video**: a short MP4 that walks through the change with the real timings, so the motion can be seen.

Both, every time; never only one of them. Send them with the file-sending tool, then ask before merging or publishing.

How: the app cannot run in the cloud container, so build a faithful web copy of the changed screen (the iOS colours are in
`src/themeData.js` `IOS_COLOURS`, the motion numbers in the screen's `*MotionCore.js`), then with the pre-installed Playwright:
take the screenshots (`page.screenshot`) and record the video (`recordVideo`), and turn the `.webm` into `.mp4` with
`ffmpeg -c:v libx264 -pix_fmt yuv420p`. Say plainly that it is a web copy, not the phone itself.

A change with nothing to see (a backup format, a crash fix, tests) needs no preview; say so.

## Owner's rule: choices are always small chips

Every choice between a few options (appearance, style, text size, language, animations, ranges, filters, tabs inside a page) is a row
of small chips: `Chip` and `ChipRow wrap` from `src/kit/Chip.js` (30 pt high, 13 pt text, the chosen one filled system blue). Never
a big segmented bar or a list of tick rows for this. Previews show the same chips.

## Owner's rule: ONE workflow run per release

Every release starts exactly one GitHub Actions run: "Publish OTA update". It runs the checks, the tests and the Kotlin compile,
then publishes. Verify does not start by itself (it only runs from its button), so opening and merging a pull request start nothing.
Changes that are ready together go out together: merge them all, then start ONE update for all of them, never one per change.

## Before merging or publishing

- Run `npm run verify` (the code check, accessibility, native check and all tests) AND `npm run compile:native` (compiles the
  Kotlin in `modules/` against `tests/native-stubs`). The update publish runs both and stops on either. When native code uses a new Expo API, add it to the stubs and to the freshness check in `scripts/compile-native.sh`.
- JavaScript-only changes go out as an OTA update (`.github/workflows/ota-update.yml`); anything under `modules/`, `plugins/`
  or `app.json` needs an APK, and the owner is asked before every APK build (docs/OTA_UPDATES.md).

# rn-unused-assets

Your app ships a 1 MB banner nobody uses. Nothing warns you.

Find unused images, fonts and sounds in React Native and Expo projects. One Node file, read-only, no install.

![Unused images, fonts and sounds with sizes and total MB](demo.png)

It walks your project, lists every image, font and sound that no JS, TS or JSON file (including `app.json`) refers to, and prints the size of each plus the total MB you could cut from the app. It never deletes or changes a file, so it is safe to run on any checkout and in CI.

## Quick start

```
node rn-unused-assets.js            # scan the current folder
node rn-unused-assets.js ./my-app   # scan another folder (several folders work too)
node rn-unused-assets.js --fail     # exit code 1 if anything is unused (CI)
```

Download `rn-unused-assets.js` from this repo and run it with Node. Tested on Node 22. No packages.

## What it understands

- `require('./logo.png')`, `import hero from './hero.jpg'`, and string paths in JSON such as the `icon`, `splash.image`, `android.adaptiveIcon` and `expo-font` plugin entries in `app.json`.
- `logo.png` and its `@2x` and `@3x` files count as one asset. They are listed together and their sizes are added up. Platform files like `font.ios.ttf` join the same group.
- Dynamic requires such as ``require(`./flags/${code}.png`)`` or `require('./tabs/tab-' + name + '.png')`: the files they could match are listed as MAYBE, not as unused, and are left out of the total.
- A bare name such as `"avatar"` that matches an asset file name is also listed as MAYBE.

Image, font and sound types: png, jpg, jpeg, gif, webp, svg, bmp, ttf, otf, woff, woff2, mp3, wav, m4a, aac, ogg, caf.

## Real output

This is the output on the fixture project in `tests/fixture` (its asset files are created by `tests/make-assets.sh`):

```
UNUSED (5 groups, 7 files)
  assets/fonts/Unused-Italic.otf           256.0 KB
  assets/old-banner.png (@2x, @3x, base)  1000.0 KB
  assets/sounds/old-jingle.wav             512.0 KB
  assets/tabs/other.png                      1.0 KB
  assets/unused.gif                          8.0 KB
MAYBE (6, not counted in the total)
  assets/flags/fr.png                        2.0 KB  dynamic require in src/Flag.js:2
USED: 8 groups
Total unused: 1.74 MB in 7 files (nothing was deleted)
```

The MAYBE list in the real run has six entries. Only one is shown above to keep this short. The full output is in `tests/expected.txt`.

## Limits

- It reads text. It does not run your bundler, so code that builds a path in a way it cannot see (a path from a server, a variable passed to `require`) is not traced.
- A reference inside a comment or a dead branch still counts as used.
- The `ios` and `android` folders, `node_modules`, `Pods`, `build`, `dist`, `coverage`, `web-build`, `vendor` and hidden folders are skipped. Assets used only by native code are not seen, so check before you remove anything.
- Check the list by hand and delete files yourself. That is on purpose.
- Strings are matched by file name or path ending. Two assets with the same file name in different folders may both be marked used when only one is.

## Tests

```
bash test.sh
```

It builds a small Expo project (with `@2x`/`@3x` files, an `app.json` icon and splash, dynamic requires and a broken JS file), checks the full report against `tests/expected.txt`, and checks the exit codes. It ends with `TESTS PASSED: <number>`.

## Credit

The reason to trim assets comes from Expo's guidance on keeping app size down, see the Expo documentation at https://docs.expo.dev/. No code from other projects was copied.

## License

MIT, see `LICENSE`.

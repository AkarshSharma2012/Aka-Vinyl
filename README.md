# Aka Vinyl

A record player for whatever your phone is playing. Aka Vinyl shows the song from any Android music app as a record turning on a machined deck: drop the needle to play, spin the record backwards to rewind, flick through a crate of pressings, and tune every surface.

**Download the APK:** https://akarshsharma2012.github.io/Aka-Vinyl/

## Features

- Follows any media app (Spotify, YouTube Music, Apple Music, Tidal, podcasts) through Android's media sessions
- Realistic vinyl: grooves, track gaps, run-out, label, ten pressings from black to splatter
- Sprung tonearm: drop to play and seek, lift to pause
- Grab the record and spin it either way to scrub or rewind
- 33⅓ / 45 / 78 RPM with spin-up and coast-down
- Light that follows the sun through the day, or a light you place, plus tilt-reactive shadows
- 3D record crate to browse pressings
- Mechanical clicks, needle drop, surface crackle and haptics
- Six presets plus full customisation with a live preview: body, metal, keys, grip, layout, lettering, sound
- Theme codes to share or back up a look
- No accounts, no ads, no paywalls

## Develop

```sh
npm install
npm run dev      # web build at http://localhost:5173
npm test
npm run build
```

The Android project is generated in CI (`npx cap add android`, then `scripts/android-setup.mjs` adds the native media plugin from `native/`). Every push to `main` builds a signed APK and publishes it with `site/` to GitHub Pages.

Fonts: Michroma and Jost, both under the SIL Open Font License 1.1.

## License

MIT

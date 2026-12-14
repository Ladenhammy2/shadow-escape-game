# Shadow Escape — agent/build notes

Silhouette endless runner (Limbo/Dark Lands style). You flee your own shadow,
which replays your path ~0.9s behind; every 30s a tier shrinks the gap floor,
tier 2+ adds lunges. Dim orbs (dark cores) knock it back.

## Stack

Capacitor 9 + HTML5 Canvas, vanilla JS modules — same pattern as `htdocs/game`
(Slingshot). No build step: `www/` is served as-is.

- Local play: `http://localhost/shadow/www` (XAMPP must be running)
- Android: `npx cap sync` → `cd android && JAVA_HOME="C:\Users\USER\.jdks\jdk-21.0.13" ./gradlew.bat assembleDebug`
- APK out: `android/app/build/outputs/apk/debug/app-debug.apk`
- `android/local.properties` holds `sdk.dir` (git-ignored, machine-local)
- Landscape-locked via `screenOrientation="landscape"` in AndroidManifest
- `android/local.properties` must exist or Gradle fails with "SDK location not found"

## Code map (www/js)

- `main.js` — boot, fit-height view (VH=720), 120 Hz fixed loop, DOM screens + HUD
- `player.js` — physics (coyote, jump buffer, variable jump, slide) + `drawFigure`
  procedural silhouette (2-bone IK legs) — shared by the shadow entity
- `shadow.js` — ring-buffer replay pursuer: gap, gapFloor, tiers, lunges, catch test
- `world.js` — seeded chunk terrain (CL=1400): grounds/plats/spikes/saws/ceils/orbs;
  `landingY` (one-way platforms), `hazardHit`, `visible()` for the renderer
- `render.js` — parallax ridges, per-chunk features (stalag/ruins/gear/brush/chain),
  lamps, moon, ground/hazards/orbs/figures, fg sweep, particles, vignette+grain
- `zones.js` — 3 palettes blended by distance (ZONE_LEN=2600, BLEND=800)
- `game.js` — state machine (menu/playing/paused/over), camera, orbs, death, fx
- `audio.js` — procedural WebAudio: drone, SFX, heartbeat(prox)
- `storage.js` — localStorage `shadowEscape.v1` (best, orbs, settings)

## Conventions

- World units: view is always 720 tall; width = aspect × 720. Player ~30% from left.
- All graphics procedural — no image assets. Icon via `node tools/make-icons.mjs`
  (also writes android mipmaps; splashes are slow, ~40s each — normal).
- Determinism: terrain + bg features keyed by chunk index hash; safe to fly any x.
- Sound toggle + vibration + controls (auto/manual) in store settings.
- Deploy page: `htdocs/shadow-deploy` (see its DEPLOY.md for refresh steps).

# AGENTS.md

Guidance for AI coding agents (Claude Code, Gemini CLI, Codex, etc.) working in
this repo. `CLAUDE.md` and `GEMINI.md` just import this file, so edit this one.

## Project

Melody Garden, a game for ages 5 to 9: watch which flowers sing, then tap them
back in the same order. Each round adds a note. It is served at
`https://mike.pullen.dev/melody-garden/` by the `mtp13/mike.pullen.dev` hub,
which proxies `/melody-garden/…` to this repo's Vercel project.

DOM game in `game.js` (the flowers are buttons) with a three.js garden drawn
behind it by `scene/`. Best scores are saved per mode in `localStorage`. Between
games the flowers can be played freely.

- **There must never be a build step.** The browser loads `game.js` directly as
  a classic `<script>`, and `game.js` imports the ES modules in `scene/`.
  Runtime libraries are fine when they are self-hosted in `vendor/`.
- Every asset path is **relative** (`style.css`, `fonts/…`, `favicon.png`) so
  the game works both on its own Vercel domain and under `/melody-garden/` on
  the hub. Never use root-absolute paths like `/style.css`.
- The page loads nothing from third parties. The tests fail on any `http(s)://`
  URL in a `<link>` or `<script>`.

## Commands

```sh
npm test               # node --test tests/*.test.js
npm run format         # prettier --write .
npm run lint           # npm run format:check && npm run lint:html
node --check game.js   # syntax check (CI runs this too)
python3 -m http.server 4321
```

CI (`.github/workflows/ci.yml`) runs `npm ci`, `npm run lint`, the syntax check
and `npm test` on Node 22 for pull requests and pushes to `master`. Dependabot
opens monthly grouped PRs for the npm dev dependencies and GitHub Actions.

## Layout

| File                                                 | Purpose                                                                                       |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `index.html`                                         | Markup                                                                                        |
| `style.css`                                          | Styles, including the `@font-face` rules                                                      |
| `game.js`                                            | All game logic                                                                                |
| `scene/`                                             | three.js garden: `scene.js` (entry) and one module per part, described below                  |
| `vendor/`                                            | Self-hosted three.js (one minified ES module) and its MIT license                             |
| `fonts/`                                             | Self-hosted Roboto Mono (woff2) and its `OFL.txt` license                                     |
| `favicon.svg`, `favicon.png`, `apple-touch-icon.png` | The game's own icon: SVG, a 48×48 PNG fallback, and an opaque 180×180 iOS icon                |
| `vercel.json`, `.vercelignore`                       | CSP and cache headers, deploy rule, and deploy exclusion list                                 |
| `tests/vercel.test.js`                               | Guards the branch-deployment rule (only `master` deploys)                                     |
| `manifest.webmanifest`                               | Home-screen manifest: opens full screen (`display: standalone`)                               |
| `tests/site.test.js`                                 | Checks assets, relative paths, the CSP, no inline code, the manifest, and that `scene/` loads |

## How `scene/` works

`game.js` keeps the rules and the real buttons. Each frame it passes the
buttons' screen positions and their `lit` and `wrong` classes to
`scene.render()`, and it reports events with `scene.sing()`, `setRound()` and
`celebrate()`. The scene never changes game state.

- **Lining up:** `style.css` decides where the buttons go. `scene.js` places the
  camera and each 3D flower from the buttons' rectangles, so to move or resize
  flowers, change the CSS and the 3D follows.
- **Loading and fallback:** `body[data-garden]` is `loading`, then `3d`, or
  `flat` when WebGL or a module is missing. `flat` draws the buttons with CSS
  alone, so the game still works. The buttons are locked while loading.
- `species.js` is the data for the six flowers, in button order. Their colors
  must match `NAMES` in `game.js`, because the game says "the pink flower".
- `flowers.js` bends one flat grid into every petal and leaf in the vertex
  shader. `uOpen` opens the flower and `uGlow` lights it.
- `nature.js` adds the shared wind and dappled sunlight to three.js materials.
  `meadow.js` (grass and wildflowers), `trees.js`, `butterflies.js` and
  `sparkles.js` (also pollen and falling petals) use `uGrowth`, which rises from
  0 to 1 over 12 rounds.
- `backdrop.js` paints the out-of-focus trees and sky once per resize.
- Colors above 1 glow: the scene renders to a half-float target and `post.js`
  adds bloom, sunbeams, tone mapping and grain.
- Everything is generated at load. There are no image files. Noise, reflections
  and the backdrop are rebuilt on `webglcontextrestored`, because Safari can
  drop the WebGL context in the background.
- The number of lights is fixed, because three.js recompiles its shaders when it
  changes. Dim an unused light to 0 instead of removing it.
- In shaders, never give `pow()` a negative base or `smoothstep()` a first edge
  above the second: both are undefined and differ on Apple GPUs.
- `watchSpeed()` lowers the resolution on slow devices. The number of grass
  blades (`BLADES` in `meadow.js`) is the biggest single cost.
- `prefers-reduced-motion: reduce` stops wind, butterflies, drifting and
  sunbeams, and cuts down sparkles. Singing flowers still open and glow.

To update three.js, copy `vendor/` from Astro Drift, whose `AGENTS.md` has the
bundling command (currently 0.188.0).

## Phones and tablets

Young kids play this on iPhones, so `game.js` and `style.css` guard against what
little hands do by accident. Keep these when you change the game:

- **Zoom:** `html { touch-action: manipulation }` stops double-tap zoom, a
  `touchend` handler blocks a second tap within 350 ms (except on links and
  buttons), and `gesturestart` is cancelled to stop Safari's pinch zoom.
  `overscroll-behavior: none` stops pull-to-refresh.
- **Back swipes:** a `touchstart` within 24 px of the left or right edge is
  cancelled (except on links and buttons), since that is how Safari's
  back/forward swipe starts. Once a game starts, `guardHistory()` pushes a
  history entry and re-pushes it on `popstate`, so a back swipe that gets
  through lands back on the game. The ← link still leaves.
- **Sound:** iOS only lets audio start from a finished tap (`touchend`/`click`),
  not `pointerdown`, so `wakeAudio()` resumes the `AudioContext` on every
  finished tap and key press.
- **Garden size:** `style.css` sizes each flower (`--flower`) from both the
  width and the height of the screen, less room for the menu when it shows, so
  the garden fits without scrolling. `--cols` and `--rows` set the grid: Easy is
  2×2, or one row on wide screens; Hard is 2×3 on phones, 3×2 on tablets and one
  row on long screens such as a phone held sideways.
- **Home screen:** `manifest.webmanifest` (`display: standalone`) and the
  `apple-mobile-web-app-capable` meta let the game be added to the Home Screen,
  where it opens full screen with no browser back swipe at all.

## Headers (`vercel.json`)

`/(.*)` gets a strict CSP (`'self'` only, no `'unsafe-inline'`, and
`connect-src 'none'` because the game makes no network requests), `nosniff`,
`Referrer-Policy` and `Permissions-Policy`. Because of the CSP, never add an
inline `<script>`, `<style>` or `style=""` attribute (setting `element.style`
from `game.js` is fine). `/`, `index.html`, `game.js`, `style.css`, `scene/` and
`vendor/` are sent with `Cache-Control: public, max-age=0, must-revalidate` so
updates show up straight away.

Only `master` deploys (`git.deploymentEnabled`: keep `"**": false` and
`"master": true`), because the Vercel Hobby plan caps deployments at 100/day.
Test on localhost instead.

## Git & GitHub

- `master` is the default branch. Work on a feature branch (`feat/…`, `fix/…`,
  `chore/…`), run `npm run format`, `npm run lint` and `npm test`, then open a
  pull request against `master`. Never push to `master` directly.
- Push once per unit of work: every push to `master` is a Vercel deployment.

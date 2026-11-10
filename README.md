# Gitropolis

Paste a GitHub username and get an isometric city: one building per public repo.
Taller means more commits, colour is the main language, and the weather is how
active the account has been lately. It is a static site. There is no backend,
and everything happens in your browser.

```bash
pnpm install
pnpm dev          # http://localhost:5173
```

Or open `/?user=torvalds`, which is also how you share a city. No quota to spare? Add
`&sample=1` with `garrytan`, `poteto` or `yetone` to use a bundled snapshot.

| Query param | Effect |
|---|---|
| `user=<login>` | Which account to draw. Users and organisations both work. |
| `forks=1` | Include forks (hidden by default, see [Forks](#forks)). |
| `sample=1` | Use the bundled snapshot; never calls GitHub. |
| `weather=sunny\|cloudy\|fog\|rain` | Force the weather, for testing and screenshots. |

Controls: drag to pan, wheel or pinch to zoom, arrow keys pan (hold Shift to go
further), `+` / `-` zoom, `0` or `Home` fits the whole city. Click a building,
or Tab to the hidden repo list and press Enter, to open its details; Escape closes
them. The **Screenshot** button saves a PNG with a caption band (name, repo count,
total commits).

## Scripts

```bash
pnpm test         # Vitest unit tests (pure logic)
pnpm e2e          # Playwright happy path against the production build, GitHub blocked
pnpm build        # type check + production build into dist/
pnpm snapshot     # regenerate public/samples/*.json from the live API (set GITHUB_TOKEN)
```

`pnpm e2e` needs a browser: `pnpm exec playwright install chromium`, or use an installed
Chrome with `PW_CHANNEL=chrome pnpm e2e`.

Deploy: it is a static Vite build, so Vercel needs nothing but `vercel.json` (included). The
base path is the site root.

## Architecture

Three layers with one-way imports, so the interesting logic can be tested without a DOM:

```
src/data/     network and cache only. Knows GitHub, knows nothing about cities.
src/city/     pure functions: repos in, layout out. No DOM, no network.
src/render/   Canvas 2D only. Consumes a layout; owns camera, animation, input.
src/ui/       React chrome: header, panel, errors. The renderer is an imperative
              class held in a ref, so React state never sits in the frame loop.
```

- **`data/`** has a client locked to `api.github.com` (the optional token is never attached to any
  other host), a TTL cache over `localStorage` with ETag revalidation, `budget.ts` (how many exact
  commit lookups we can afford), and `loadUser.ts`, which loads progressively and reports partial
  results so the city can build as data arrives.
- **`city/`** holds the mapping (`mapping.ts`, `palette.ts`, `weather.ts`, `estimate.ts`), the district
  layout (`layout.ts`) and the isometric maths including depth sorting (`iso.ts`).
- **`render/`** holds the camera (`camera.ts`, pure update functions), hit testing, building and
  ground drawing, sky, weather particles, and screenshot export.

## What the visuals mean

| Visual | Meaning |
|---|---|
| Height | Commit count, log scale: the busiest repo in the city is 13 floors and a one-commit repo is about 1.5. Without the log a single giant repo would flatten everything else. |
| Footprint | **Repo size** (KB), in three buckets: under 1 MB is 1×1 tiles, under 30 MB is 2×2, larger is 3×3. |
| Colour | Primary language, from a 14-colour palette I chose, not GitHub's own (several of those clash). Known languages have fixed colours; anything else is assigned from the rest of the palette. |
| District | Repos are grouped by language, biggest district first, with roads between them. Repos with no language share an "Other" district. |
| Lit windows | Pushed in the last 30 days. |
| Hazard stripes, dimmed | Archived. |
| Weather | Public activity over the last 30 days (below). |

**Why footprint is size and not stars.** Stars measure popularity, which is mostly luck and
age. Size is a physical thing: a big repo should look like it takes up space. It also stops
height and footprint from both tracking "famous", which would make every city look the same.

**Weather.** `score = 2 × pushes + 0.5 × (other events)` over 30 days. No public events at all
is rain. Under 10 is fog, under 40 is cloudy, and anything above is sunny. Weather changes the sky,
the tint on the whole scene, the sun or moon, and the particles (motes, clouds, fog bands, rain).
Day/night is separate and multiplies on top, and your choice is remembered.

**Layout is independent of commit counts.** Positions come from language and footprint only. So when
an exact count replaces an estimate, a building changes height but never moves.

## Why Canvas 2D

I considered Three.js with an orthographic camera and chose hand-written Canvas 2D.

- The draw budget is small: at most 150 buildings, each a few polygons. That is nowhere near what needs a GPU scene graph.
- Painter's-algorithm depth sorting is enough for an iso grid. Pairs that can't overlap on screen are skipped, and the rest are sorted topologically. Mixed 1×1, 2×2 and 3×3 footprints are covered by tests, including random 150- and 1,000-building cities.
- Hit testing is point-in-polygon in reverse draw order, and PNG export is `canvas.toBlob`.
- The bundle stays small (about 90 kB gzipped, including React).

What it costs: no real lighting and no free rotation. Shading is per face with fixed
light, and the "lighting" of weather is tint and glow. If I wanted rotation or shadows I
would switch.

**Frame cost.** The city is drawn to an offscreen canvas that is only redrawn when the camera,
theme, highlight or a rising building changes. Each frame is then one image blit plus
particles. Window grids are cached per building. The render loop is demand-driven and goes idle
when nothing moves. On my machine, 150 buildings at 2× DPR held the display's 120 Hz under
continuous rain. That figure is main-thread frame cadence, not GPU time, and I have not tested a slow
phone.

## Rate limits

Unauthenticated, GitHub allows 60 requests an hour, and an honest per-repo commit count
costs one request per repo. So:

1. **Cap at 150 buildings**, most recently pushed first. The header says so: "showing 150 of 1,148 repos".
2. **Exact counts only where affordable.** After the fixed calls (user, repo pages, events), the
   remaining quota buys exact counts (`commits?per_page=1`, then the last page number from the
   `Link` header) for the most recently pushed repos, four at a time. Everything else gets a
   deterministic estimate from size, stars and age, and is labelled "est.". The city appears
   immediately with estimates and buildings ease to their exact height as counts arrive.
3. **Cache everything.** TTLs: user and repos 1 hour, commit counts 6 hours, events 30 minutes. Expired
   entries are revalidated with `If-None-Match`, and a 304 does not count against your quota.
4. **Show the quota.** The header badge reads `x-ratelimit-remaining` from every response.
5. **Optional token.** Stored in `localStorage`, sent only to `api.github.com`. With one, the limit is
   5,000 an hour and the estimates mostly disappear.
6. **Fall back, don't fail.** On a network error or rate limit for one of the three sample users,
   the app shows the bundled snapshot with a note. For anyone else you get a clear error with
   a retry and the sample links.

### Forks

Forks are off by default. A fork's commit endpoint returns the *upstream* history, which
would make a one-line fork taller than anything you wrote. When forks are on (`forks=1`) they always
use the estimate and never spend exact-count quota.

## Accessibility

- The canvas has `role="application"` with a label describing the keys. A visually hidden list of every repo,
  as real buttons, mirrors it. Focusing an item highlights it on the map, and Enter opens the panel.
- The details panel is a labelled `<aside>` that takes focus on open, closes on Escape and gives focus back to what opened it.
- `prefers-reduced-motion`: the camera snaps, buildings appear at full height, and rain, motes and twinkling are dropped.
  The render loop idles at zero frames per second.
- Not verified: I have not run it under VoiceOver or NVDA, and touch pinch is untested on a real device.

## Tests

- **Vitest** covers `parseLink`, cache TTL, the exact-count budget, mapping thresholds, estimate, weather thresholds, easing,
  layout (no overlaps, deterministic, inside bounds), iso projection round-trips, mixed-size depth sorting, hit testing, camera maths and
  the screenshot caption text.
- **Playwright** has one happy path with `api.github.com` blocked: land, open a sample, see the canvas and the
  hidden list, click a building and read the panel, press Escape, download the screenshot.
- Not covered by automated tests: the rendered pixels themselves. I checked those by eye in a browser.

## Tradeoffs and known limits

- **Estimates are estimates.** They are tuned by eye against a few accounts, not fitted to data.
- **Events only reach back so far.** GitHub's public events API returns at most 300 events or 90 days. That is plenty for a 30-day
  window, but a very busy account can saturate it, so its weather caps at "sunny", which is fine.
- **Weather is blunt.** Pushes dominate the score. Someone who reviews and comments all day looks quiet.
- **Fonts come from Google Fonts** (Bricolage Grotesque and JetBrains Mono). Offline, it falls back to system fonts. Self-hosting them
  would remove the only third-party request.
- **Sample snapshots age.** They are static JSON from the day I ran `pnpm snapshot`.
- **Private repos and contributions to other people's repos are invisible** by definition.
- **Header on very narrow screens** takes three rows; the controls row scrolls sideways.



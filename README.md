# Ember Isles Sky Courier

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/liuyue449-spec/best-flight-game-20261219-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/liuyue449-spec/best-flight-game-20261219-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A sunset mail run for the [make.fun best flight game bounty](https://make.fun/c/best-flight-game-20261219-1200). Dusk is coming and the island post must fly: pilot a little red seaplane through all twelve glowing rings over the Ember Isles archipelago, then put her down on the runway — gently, if you can — before the light goes.

## Play

Open `game/index.html` in desktop Chrome (or `node serve.ts` — any static server works, no network needed, no build step).

- **W / S or ↑ / ↓** pitch · **A / D or ← / →** bank and turn
- **SHIFT / CTRL** throttle · **mouse drag** steer like a stick · **wheel** throttle
- **C** chase / cockpit camera · **P** pause · **M** mute · **R** restart
- Click or press **Enter** to take off.

Each ring is worth 1,000 points plus up to 500 for threading it dead centre. The gold ring is next, with a light pillar and an edge marker to steer by; cleared rings turn green. Watch the stall warning, mind the hull on scrapes, and remember the landing is graded too — a feather-soft arrival with time to spare earns the postmaster's S.

The HUD is a real cockpit: compass tape, airspeed in knots, altitude in feet, heading, vertical speed, throttle and hull bars, an artificial horizon, and a minimap of the archipelago with the whole route.

## How it is built

Plain static files under `game/` — no library, no assets, no network requests. The terrain is one analytic height function (fifteen hand-placed islands, a graded runway shelf) shared by the WebGL mesh, collision, trees and minimap, so they can never disagree. Rendering is hand-rolled WebGL with per-fragment sunset fog; the sky, instruments and screens are 2D canvas; the radial engine, slipstream and ring chimes are synthesised with WebAudio.

| File | Job |
| --- | --- |
| `game/src/main.js` | Game loop, arcade flight model, mission rules, input, screenshot poses |
| `game/src/world.js` | Archipelago height function, runway, ring route, seeded forest |
| `game/src/render.js` | WebGL renderer: terrain, ocean, seaplane, rings, sunset sky |
| `game/src/hud.js` | Compass, instruments, minimap, title / pause / debrief screens |
| `game/src/audio.js` | Synthesised engine, wind, chimes and fanfare |

`main.ts` hands the entry in: it copies `game/` and `screenshots/` to `/output` and writes `/output/dossier.json` with the vendored make.fun library.

## Screenshots

`1-title.jpg` title over the archipelago · `2-flight.jpg` banking toward the gold ring · `3-ring.jpg` lined up on a ring over the coast · `4-landing.jpg` final approach, mail aboard. All four are real renders of the game's own code in a browser.

## License

MIT — see [LICENSE](LICENSE).

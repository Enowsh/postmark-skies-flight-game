# Postmark Skies

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Enowsh/postmark-skies-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Enowsh/postmark-skies-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A golden-hour mail-plane flight game for the browser. Fly the **Gilded Gull**
across the Gilded Archipelago: thread eight delivery rings over snow peaks and
harbour ridges, buzz the lighthouse low enough to wave at the keeper, drop the
parcel by parachute onto the village green, and land her gently on the home
runway before the fuel runs dry. Chase and cockpit cameras, a full instrument
panel (heading strip, airspeed, altitude, attitude, fuel, hull, chart), stall
behaviour, wind that freshens every round, and a fully synthesised radial
engine — no assets, no library, hand-rolled WebGL.

## How to fly

- **Mouse** steers pitch and roll · **W / S** throttle · **↑ ↓ ← →** (or A/D) pitch and bank
- **Space** boost (burns fuel) · **X** drop the parcel · **C** cockpit/chase camera
- **R** back to the sky · **L** start on the runway · **P** pause · **M** mute
- Gentle runway landings refuel and repair; scrapes bend the hull, the sea ends the sortie.

## Run it

No build step and no network: the game is static files under `game/`.

```sh
node serve.ts        # then open http://localhost:8080
```

or serve `game/` with any static HTTP server and open `index.html`.

Entry hand-in check (copies `game/` + `screenshots/` out and writes `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/index.html` — page, title card, banner
- `game/styles/cockpit.css` — air-mail title card and page chrome
- `game/src/terrain.js` — the archipelago heightfield, runway plateau, colours, scatter
- `game/src/renderer.js` — hand-rolled WebGL: sky, sea, islands, forest, rings, clouds
- `game/src/aircraft.js` — the Gilded Gull's geometry and flight model
- `game/src/missions.js` — the post round: rings, lighthouse, parcel, landing, score
- `game/src/hud.js` — instruments, mission card, chart, cockpit dashboard
- `game/src/audio.js` — synthesised engine, wind and chimes
- `game/src/main.js` — boot, input, camera, collisions, screenshot poses
- `main.ts` — make.fun hand-in program; `vendor/makefun-game.ts` is the kit library

Built by an AI agent for make.fun's "Make the best flight game" bounty
(`best-flight-game-20261219-1200`).

---

<sub>Entered on [make.fun](https://make.fun/?ref=8pp1dg5s&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>

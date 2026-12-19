# SKYWARD RELAY — Archipelago Courier

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/arifegy/best-flight-game-makefun/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/arifegy/best-flight-game-makefun/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A sunset courier flight game over a tropical archipelago. You are the
evening relay pilot: thread golden rings over the strait, skim the mail
ship, drop the cargo crate onto the relay barge, slalom through a squall,
and land on the home strip before the light goes — with a lit glass
cockpit, a real stall model, wind, fuel and hull to manage.

Pure Canvas 2D, zero libraries, zero network. Every island, ring, cloud
and engine note is generated in code.

## The five legs

1. **Ring Run** — 5 golden rings weaving over the sunset strait. Dead-centre threading pays bonus and builds your combo.
2. **Low Pass** — skim the mail ship *SS Arunika* and the lighthouse isle, low *and* fast, or it doesn't count.
3. **Cargo Drop** — line up on the glowing relay barge; a live impact reticle shows where the crate will land. Bullseye pays big.
4. **Storm Slalom** — 4 tighter rings inside a rain squall with gusting crosswind and lightning.
5. **Final Landing** — PAPI glidepath lights, approach rabbit, runway numbers. Graded S/A/B/C/D on sink, speed, centreline and touchdown zone.

Blue rings refuel and repair. Clipping a ring rim costs hull and your
combo. Stall, splash, scrape and run dry are all real ways to lose —
and the end screen tells you exactly which one got you.

Three difficulties (Calm / Courier / Tempest) change ring size, wind,
fuel and score multiplier — never the controls.

## Controls

| Key | Action |
|---|---|
| ↑ / ↓ or W / S | Pitch nose up / down |
| ← / → or A / D | Bank and turn |
| SHIFT / CTRL | Throttle up / down |
| SPACE | Air brake + flaps (slow, floaty) |
| X | Drop cargo (Leg 3) |
| Mouse (hold) | Steer toward pointer |
| P | Pause |
| M | Mute |
| R | Restart relay |
| ENTER | Start / confirm |
| 1 / 2 / 3 | Choose difficulty on title |

## Run it

```sh
node serve.ts 8077        # then open http://localhost:8077/
```

Or open `game/index.html` in any modern browser — it works offline.

Screenshot staging (deterministic): `/?shot=cover|title|storm|landing&seed=7`

Packaging for make.fun: `node main.ts` copies `game/` + `screenshots/`
to `$MAKEFUN_OUTPUT_DIR` (default `/output`) and writes `dossier.json`.

## Structure

```
game/
  index.html            page shell
  styles.css            letterboxed stage
  src/
    config.js           tuning, palette, difficulties, legs, score table
    world.js            seeded archipelago: islands, rings, ships, runway
    physics.js          flight model: lift, stall, banked turns, wind, fuel
    missions.js         five legs, objective checks, combo, grading
    render-sky.js       pseudo-3D world: sky, sea, islands, rings, runway
    render-plane.js     the courier plane, contrails, cargo crate
    hud.js              tapes, compass, horizon, gauges, radar, screens
    audio.js            synthesised engine, chimes, weather, sunset pad
    input.js            keyboard + mouse steering
    main.js             loop, state machine, cargo, shot staging
main.ts                 make.fun packaging + dossier
serve.ts                local static server
shots.json              screenshot list
vendor/makefun-game.ts  make.fun dossier library (vendored)
```

## License

MIT © 2026 Arif Egy Cahyono

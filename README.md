[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/baltikano9/best-flight-game-20261219-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/baltikano9/best-flight-game-20261219-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

# Skylark Courier

A dawn mail run over a small archipelago. You fly a little propeller plane in a chase view over teal sea, sand-and-pine islands, a striped lighthouse and a tiny village, then land on the one airstrip. Everything is drawn in vector shapes on a canvas (pseudo-3D projection, no libraries, no assets, WebAudio sound).

A sortie has three legs: **Ring Run** (six glowing rings), **Parcel Drop** (release over the village target) and **Home Strip** (land aligned and gentle). Fuel and hull both matter, and the debrief grades each leg.

## Run it

```
node serve.ts
```

Open http://localhost:8080 (or open `game/index.html` straight from disk).

## How to play

- Bank with ← → (or A D), climb and dive with ↑ ↓, throttle with Shift / Ctrl (or W / S). Drag the mouse to steer and use the wheel for throttle.
- Keep speed above the stall band on the right tape; steep banks raise the stall speed.
- Space drops the parcel; the yellow cross on the ground shows where it will land.
- Land on the strip with the nose lined up, wings level and a sink rate under 4 m/s. Fuel burns faster at full power; trees and hard landings damage the hull.
- P / Esc pauses, M mutes, R retries after a crash or plays again after the debrief.

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>

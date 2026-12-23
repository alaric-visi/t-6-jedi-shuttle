# Plan: more detail, a flight path, a soundtrack

## Goal

A 90-second film that runs in the browser, loops without a seam, and carries far more
detail than the 34-second studio tour, on a machine with 8 GB of shared memory.

## The one idea that holds it together

Everything on screen is a pure function of loop time: `showAt(t)`.
No smoothing state, no toggles that remember, no random numbers per frame.

- `showAt(90)` equals `showAt(0)`, so the loop closes by construction, and a test proves it.
- Any moment can be rendered on demand, so stills, benchmarks and the film use the same code.
- The soundtrack generator imports the same `timeline.ts`, so picture and sound share one clock.

## Clock

170.67 BPM. 1 bar = 1.40625 s, 64 bars = exactly 90 s, or 5,400 frames at 60 fps.

| Bars | Seconds | Picture | Music |
|---|---|---|---|
| 0-8 | 0-11.3 | Pad at dusk, cabin cutaway, ramp closes, engines spool | Sub drone, glitch ticks |
| 8-16 | 11.3-22.5 | Lift-off, gear up, wing drive close-up | Build, snare roll |
| 16-24 | 22.5-33.8 | Dive into the city canyon | Drop 1 |
| 24-32 | 33.8-45 | Canyon run, roll, climb through cloud | Drop 1 variation |
| 32-40 | 45-56.3 | Orbit, x-ray pass, shipyard ring | Half-time breakdown |
| 40-48 | 56.3-67.5 | Hyperspace jump | Drop 2 |
| 48-56 | 67.5-78.8 | Re-entry, cloud break, city approach | Drop 2 variation |
| 56-64 | 78.8-90 | Wing rotates, gear down, touchdown, ramp | Strip back to the opening |

## 8 GB budget

| Resource | Limit | How |
|---|---|---|
| Rendered pixels | 2.6 MP at most | Five quality tiers. The page times real frames at load to pick one, then steps down if playback runs long |
| Shadow map | 2048 PCF (was 4096 VSM with blur passes) | About 16 MB instead of well over 100 MB. 1024 on the two lowest tiers |
| Textures | One 2048 hull detail map, one 2048 pad, small noise | Generated in code, no downloads |
| Draw calls | Under 500, shadow pass included | Parts are merged per material, repeats are instanced |
| Triangles | Under 0.9 M per frame | Instanced city, one zone drawn at a time |
| Zones | One visible at a time | City, orbit and hyperspace swap inside cloud or flash |

Detail goes where it is cheap: instancing, shaders and one shared triplanar texture.

## Refactor

- `ship.ts` was a single 450-line function. It is now split by assembly: cockpit, cabin, engines, gear, wing, drive.
- A `Kit` that merges geometry by material replaces hundreds of small meshes.
- Separate wing, gear, ramp and throttle tracks replace the single landing value `p`.
- Pure tracks replace stateful camera smoothing and effect toggles.
- Adaptive quality and the audio-synced clock moved out of `main.ts` into files of their own.

## Checks

1. Typecheck and build.
2. Tests: loop closure, audio sync, no camera or ship inside a building, no ground contact in flight.
3. Contact sheets of the whole film, looked at and corrected.
4. Frame time and memory measured on this 8 GB M1.
5. Soundtrack loudness, peak and loop seam measured.

## Measured

On an 8 GB Apple M1, in Chrome, sound on:

| Window | Rendered at | Frame rate |
|---|---|---|
| 1440x900 | 1440x900 | 60 fps for the full loop |
| 2880x1800 (Retina) | 1833x1145 or 2039x1274, chosen by the page | 60 fps over the first 55 seconds, with an occasional single long frame |

JavaScript heap about 50 MB. Soundtrack -13.3 LUFS, true peak -1.5 dB.

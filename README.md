# T-6 Jedi Shuttle

[![Three.js](https://img.shields.io/badge/Three.js-0.185-000000?logo=threedotjs&logoColor=white)](https://threejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6.3-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Loop](https://img.shields.io/badge/Seamless%20Loop-90s%20%7C%2064%20Bars%20%7C%20170.67%20BPM-ff4433)](#shared-clock--pure-functional-architecture)

A 90-second, seamlessly looping real-time 3D short film of a procedural **T-6 Jedi Shuttle**, set to a sample-free synthesised glitch drum & bass soundtrack. Built in TypeScript and Three.js with **zero external 3D models, zero downloaded textures, and zero audio samples**—every polygon, surface map, shader effect, camera move, and drum hit is generated procedurally from code.

The shuttle lifts off from a dusk landing pad, reveals its interior cabin and rotating wing ring-gear drive via live cutaway shaders, dives through a dense city canyon, climbs through dusk clouds into orbit, passes an orbital shipyard ring under an x-ray shader pass, jumps to hyperspace, endures atmospheric plasma re-entry, folds its wings, and touches down on the exact frame where it began.

![T-6 Jedi Shuttle on dusk landing pad](docs/screenshots/01-pad-dusk.jpg)

---

## Visual Tour

### Act I — Dusk Pad, Cutaway & Wing Drive (Bars 0–16 · `0:00–0:22.5`)

The sequence opens on Pad 07 at dusk. A world-space clipping plane slices the hull with a glowing blue edge to reveal the cockpit, crew bunks, and holotable before the rear boarding ramp seals, the three ion engines spool up, the landing gear retracts, and a close-up cutaway tracks the **132-tooth ring gear** and **12-tooth pinion** rotating the gyroscopic wing 90° into vertical flight configuration.

| Interior Cabin Cutaway (Bar 3.6) | Engine Spool & Rear Block (Bar 6.5) |
| :---: | :---: |
| ![Interior cabin cutaway](docs/screenshots/02-cabin-cutaway.jpg) | ![Engine spool on pad](docs/screenshots/03-engines-spool.jpg) |

| Pad Liftoff & Gear Retraction (Bar 9.1) | Ring-Gear Wing Drive Cutaway (Bar 13.1) |
| :---: | :---: |
| ![Shuttle lifting off landing pad](docs/screenshots/04-liftoff.jpg) | ![Wing drive ring gear cutaway](docs/screenshots/05-wing-drive-cutaway.jpg) |

---

### Act II — City Canyon Run & Cloud Climb (Bars 16–32 · `0:22.5–0:45.0`)

At Drop 1 (Bar 16), throttle hits 100% and the shuttle plunges into a procedural ecumenopolis of over 1,000 instanced towers, skybridges, beat-reactive neon signage, and flying traffic lanes—banking through canyon turns, executing a 360° barrel roll, and climbing vertically through the dusk cloud deck.

| Canyon Dive — Drop 1 (Bar 17.2) | Low-Altitude Canyon Chase (Bar 20.5) |
| :---: | :---: |
| ![Diving into city canyon](docs/screenshots/06-canyon-dive.jpg) | ![Canyon chase behind engines](docs/screenshots/07-canyon-chase.jpg) |

| High-Speed Tower Banking (Bar 23.0) | 360° Stunt Barrel Roll (Bar 26.4) |
| :---: | :---: |
| ![Banking past city towers](docs/screenshots/08-canyon-bank.jpg) | ![Barrel roll in city canyon](docs/screenshots/09-barrel-roll.jpg) |

![Climbing through dusk clouds](docs/screenshots/10-cloud-climb.jpg)

---

### Act III — Orbit, X-Ray Pass, Shipyard Ring & Hyperspace (Bars 32–48 · `0:45.0–1:07.5`)

Hidden inside a full cloud whiteout at Bar 32, the world swaps from `city` to `orbit`. During the half-time musical breakdown, an **x-ray Fresnel shader** turns the outer hull translucent to expose the internal structure above the glowing city-grid planet below. The shuttle then threads a massive rotating orbital shipyard ring before punching into a swirling hyperspace tunnel at Bar 41.25.

| Orbital X-Ray Hull Pass (Bar 35.8) | Orbital Shipyard Ring Transit (Bar 39.2) |
| :---: | :---: |
| ![Orbital x-ray pass](docs/screenshots/11-orbit-xray.jpg) | ![Passing through orbital shipyard ring](docs/screenshots/12-shipyard-ring.jpg) |

| Hyperspace Jump Tunnel (Bar 42.3) | Reverse Barrel Roll in Hyperspace (Bar 44.2) |
| :---: | :---: |
| ![Hyperspace tunnel jump](docs/screenshots/13-hyperspace.jpg) | ![Barrel roll in hyperspace](docs/screenshots/14-hyperspace-roll.jpg) |

---

### Act IV — Plasma Re-Entry, Approach & Seamless Touchdown (Bars 48–64 · `1:07.5–1:30.0`)

Exiting hyperspace into high orbit, the shuttle dives back into the atmosphere surrounded by an incandescent plasma bow-shock and forward-facing hull heating shader. Breaking through the cloud layer back into the `city` zone at Bar 52, it weaves back to Pad 07, rotates its wing horizontal, extends its landing gear, and settles onto the pad with ground-effect dust puffs—returning identically to Bar 0.

| Atmospheric Re-Entry Plasma (Bar 50.3) | Dusk City Return Approach (Bar 55.0) |
| :---: | :---: |
| ![Atmospheric re-entry plasma](docs/screenshots/15-reentry-plasma.jpg) | ![City return approach](docs/screenshots/16-approach-city.jpg) |

| Wing Rotation to Landing Config (Bar 58.2) | Touchdown on Pad 07 (Bar 61.5) |
| :---: | :---: |
| ![Wing folding horizontal for landing](docs/screenshots/17-wing-fold-landing.jpg) | ![Touchdown on Pad 07](docs/screenshots/18-touchdown.jpg) |

---

## Technical Architecture

### Shared Clock & Pure Functional Architecture

The entire 90-second film is driven by a single pure function in [`src/show.ts`](src/show.ts):

```ts
export function showAt(time: number, zoom = 1): Show
```

Nothing in the visual simulation stores frame-to-frame state—no spring dampeners, no stateful camera smoothers, no per-frame `Math.random()`. Every frame is computed solely from loop time `t ∈ [0, 90)`:

- **Mathematically guaranteed loop closure**: `showAt(90)` is strictly equal to `showAt(0)`, verified by automated tests across every numeric field.
- **Deterministic random access**: scrubbing (`?t=45`), skipping bars (`Left`/`Right`), rendering high-res stills, benchmarking individual bars, and encoding 60 fps video all invoke the exact same `showAt(t)` pipeline.
- **Unified audio-visual clock**: [`src/timeline.ts`](src/timeline.ts) defines **64 bars at 170.67 BPM** (`1 bar = 1.40625 s`, `64 bars = 90.0 s`, `5,400 frames @ 60 fps`). Both the 3D scene and the offline soundtrack synthesizer ([`scripts/soundtrack.ts`](scripts/soundtrack.ts)) import the same cue constants and glitch grid.

| Bars | Time | Zone | Visual Sequence | Musical Arrangement |
| :--- | :--- | :--- | :--- | :--- |
| **0–8** | `0:00.0–0:11.3` | `city` | Pad 07 at dusk, cabin cutaway, ramp closes, engines spool | Sub drone, glitch ticks |
| **8–16** | `0:11.3–0:22.5` | `city` | Liftoff, gear retracts, ring-gear wing rotation close-up | Build, snare roll |
| **16–24** | `0:22.5–0:33.8` | `city` | High-speed dive into the city canyon | Drop 1 |
| **24–32** | `0:33.8–0:45.0` | `city` | Canyon banking, 360° barrel roll, climb into cloud whiteout | Drop 1 variation |
| **32–40** | `0:45.0–0:56.3` | `orbit` | Orbital flight, Fresnel x-ray pass, shipyard ring transit | Half-time breakdown |
| **40–48** | `0:56.3–1:07.5` | `hyper` | Star stretch, hyperspace jump, reverse barrel roll, exit flash | Drop 2 |
| **48–56** | `1:07.5–1:18.8` | `orbit` → `city` | Atmospheric plasma re-entry, cloud break, city return | Drop 2 variation |
| **56–64** | `1:18.8–1:30.0` | `city` | Wing rotates horizontal, gear extends, touchdown, ramp opens | Strip back to opening |

---

### Procedural Ship Engineering (`src/spec.ts`, `src/ship/`)

All ship proportions, stations, and kinematics live in [`src/spec.ts`](src/spec.ts) and are assembled across modular sub-assemblies under `src/ship/`:

| Parameter / Assembly | Specification |
| :--- | :--- |
| **Overall Dimensions** | Length `22.8` u · Wingspan `33.0` u · Engine block width `11.1` u · Hull radius `1.85` u |
| **Gyroscopic Wing Drive** | `132`-tooth internal ring gear (`m = 0.025`, `rp = 1.65`) driven by a `12`-tooth pinion (`11:1` gear ratio); wing rotates `90°` while the pinion spins `990°` |
| **Wing Airfoil Profile** | Piecewise leading-edge station curve (`WING.outline`) with engine-block trailing-edge notch and blade-to-root thickness taper (`wingZ`) |
| **Articulated Landing Gear** | Tricycle oleo struts (`stroke = 1.5` u, landed height `3.35` u) retracting cleanly into belly bays |
| **Boarding Ramp** | Rear hinged ramp (`length = 4.0` u, `width = 2.2` u) calculated to meet `y = 0` flush at `LANDED_H` |
| **Interior Cabin & Cockpit** | Dual pilots, backlit instrument consoles, crew bunks, illuminated floor strips, and glowing holotable—visible through the cockpit glazing and live cutaway plane |
| **Geometry Batching (`Kit`)** | [`src/geometry.ts`](src/geometry.ts) merges static sub-parts per material via `BufferGeometryUtils`, keeping total scene draw calls under **500** including the shadow pass |

---

### Custom Shaders & Post-Processing Pipeline

#### 1. Triplanar Hull Detail & Multi-Effect Surface Shader ([`src/materials.ts`](src/materials.ts))
Every detailed ship and world surface is enhanced via `onBeforeCompile` on `MeshStandardMaterial` without requiring UV unwrapping on procedural geometry:
- **Triplanar Projection**: Projects a single procedural `2048×2048` hull detail atlas ([`src/textures.ts`](src/textures.ts)) encoding panel seams, micro-normal perturbations, grime, and roughness variation along object-space X/Y/Z axes using `textureGrad` with branch culling (`dW > 0.06`) to avoid sampling negligible axes.
- **Live Cutaway Plane (`uCut`)**: Clips hull geometry above a world-space plane and adds an emissive cyan slice rim (`smoothstep(0.0, 0.05, slice)`) along the cut edge.
- **X-Ray Ghosting (`uXray`)**: Computes view-angle Fresnel rim glow plus panel-seam highlights; once fully faded in (`uXray > 0.995`), returns early to skip PBR lighting across stacked transparent layers.
- **Re-Entry Plasma Heating (`uPlasma`)**: Applies forward-facing normal-weighted incandescent orange-red glow modulated by surface grime.

#### 2. HDR Bloom & Finishing Pass ([`src/post.ts`](src/post.ts))
Rather than Three.js's default multi-pass `EffectComposer`, a custom lightweight pipeline renders into a single multisampled **`R11F_G11F_B10F`** packed floating-point render target (half the memory and bandwidth of `RGBA16F`):
- **5-Level Thresholded Bloom**: Fireflies suppressed via brightness-weighted downsampling (`uThreshold = 1.05`, clamped at `24.0`), followed by additive tent-filter upsampling across 5 mip levels.
- **Single Finishing Pass**: Combines HDR scene + bloom with radial chromatic aberration, 24 fps quantized horizontal tear bands and displaced glitch blocks locked to the 16th-note drum edit grid (`GLITCHES`), re-entry heat vignette, cloud whiteout, hyperspace flash, **ACES filmic tone mapping**, split-toned shadows/highlights, vignette, and subtle temporal film grain.

---

### Performance & 8 GB Unified Memory Budget

Designed to hold a locked **60 fps** on an 8 GB Apple M1 Mac without exhausting shared GPU/CPU memory:

| Budget Item | Target / Implementation |
| :--- | :--- |
| **Adaptive Resolution (`src/quality.ts`)** | Five quality tiers ranging from `2.6 MP` (4× MSAA, `2048` shadow) down to `0.6 MP` (2× MSAA, `1024` shadow). At startup, `Quality.calibrate()` times real GPU-finished frames (via `gl.readPixels` fence) against a `14 ms` target, then monitors rolling `0.75 s` windows and only steps down—never up—so resolution cannot oscillate. |
| **Texel-Snapped Shadows (`src/stage.ts`)** | Single `2048×2048` PCF shadow map (`~16 MB`) covering a `50 × 50` u frustum following the shuttle, snapped in world-space shadow texel increments to eliminate edge shimmer. |
| **Zone Isolation (`src/world/`)** | Only one of the three world zones (`city`, `orbit`, `hyper`) is visible at any instant; swaps occur behind `>99%` cloud whiteout or `>90%` jump flash. |
| **Draw Calls & Triangles** | `< 500` draw calls (shadow pass included) and `< 0.9 M` triangles per frame via instanced city buildings, traffic, and merged ship sub-assemblies. |
| **Measured Footprint (8 GB M1)** | **60 fps** at `1440×900` (and adaptive `1833×1145` / `2039×1274` on Retina 2880×1800) · **~50 MB** JS heap. |

---

### Procedural Soundtrack & Seamless Audio Sync

[`scripts/soundtrack.ts`](scripts/soundtrack.ts) and [`scripts/dsp.ts`](scripts/dsp.ts) synthesise the full 90-second, 170.67 BPM glitch drum & bass score purely in TypeScript/Node with **no audio samples**:

- **Synthesised Drum Kit & FX**: Pitch-swept sine + tanh-driven kicks, resonant body + high-passed noise snares, 6-oscillator inharmonic metallic hi-hats and rides, 14 procedural digital glitch blips, sidechain-ducked bass bus, ping-pong delay, and algorithmic reverb.
- **Mastering**: Loudness-normalized to **`-13.3 LUFS`** with **`-1.5 dB`** true peak headroom (leaving margin for AAC decode peaks).
- **Codec-Safe Seamless Looping ([`src/transport.ts`](src/transport.ts))**: `public/soundtrack.m4a` is encoded with `AUDIO_PAD = 0.5 s` of wrapped audio before `0:00` and after `1:30`. Web Audio's `AudioBufferSourceNode` loops strictly between `[0.5, 90.5]`, completely hiding AAC encoder priming delay. When sound is enabled, `AudioContext.currentTime` becomes the master clock for `showAt(t)`.

---

### Camera Choreography ([`src/cameras.ts`](src/cameras.ts), [`src/flight.ts`](src/flight.ts))

- **28 Scripted Shots** built from three composable primitives: `orbit` (spherical coordinates in ship-level space), `flyby` (fixed world camera tracking the shuttle), and `chase` (lagged behind `poseAt(b - lag)` so high-G turns swing the shuttle naturally across frame).
- **Horizon-Stabilized Rig**: Cameras ride on `ship.level` (heading + dampened climb without bank) so the horizon stays readable even during 360° barrel rolls.
- **Spherical Slerp Blending**: Multi-bar shot transitions (`blend`) interpolate camera eye vectors via quaternion slerp around the target so the lens arcs cleanly around the hull instead of cutting straight through it.

---

## Getting Started

### Prerequisites
- **Node.js 22.18+** (uses native TypeScript execution for scripts and tests)
- **ffmpeg** and **Google Chrome** (only required for offline soundtrack synthesis, contact sheets, benchmarks, and 1080p MP4 rendering)

### Run Locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. Append `?t=45` (or any second `0–90`) to jump directly to a specific moment in the loop.

### Interactive Controls

| Key | Action |
| :--- | :--- |
| `M` | Toggle sound on / off *(browsers require a click or key press to unlock Web Audio)* |
| `Space` | Pause / resume |
| `Left` / `Right` | Skip backward / forward by 4 bars (`5.625 s`) |
| `F` | Toggle fullscreen |

---

## Scripts & Verification

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite development server |
| `npm run build` | Typecheck (`tsc --noEmit`) and build production bundle to `dist/` |
| `npm run preview` | Serve the production `dist/` build locally |
| `npm run typecheck` | Run TypeScript strict typecheck |
| `npm test` | Run automated Node test suite (`tests/*.test.ts`) |
| `npm run soundtrack` | Re-synthesise `public/soundtrack.m4a` from `scripts/soundtrack.ts` |
| `npm run sheet` | Render a 32-frame contact sheet to `renders/sheet.jpg` via headless Chrome |
| `npm run bench` | Benchmark per-bar frame time, draw calls, triangles, and JS heap at `1600×900` |
| `npm run film` | Render full 90-second `1920×1080 @ 60 fps` H.264 + AAC film to `renders/film.mp4` |

### Automated Test Suite (`npm test`)

The test suite verifies invariants across 2,700 sampled frames (30 fps × 90 s):
- **Loop closure & continuity** (`tests/film.test.ts`): `showAt(90)` equals `showAt(0)` and frame-to-frame deltas across the loop seam do not spike.
- **Hidden zone swaps**: Every `city` / `orbit` / `hyper` transition occurs strictly under `>99%` cloud whiteout or `>90%` jump flash.
- **Collision & clearance**: Verifies neither the shuttle (with `5` u clearance) nor the camera ever intersects any of the 1,000+ procedural city buildings or skyways, and that the shuttle rests flush on Pad 07 when landed.
- **Rhythmic alignment**: Every visual glitch cue lands exactly on the 16th-note grid.
- **Geometry & transport** (`tests/geometry.test.ts`, `tests/transport.test.ts`): Validates procedural mesh integrity and audio-clock synchronization.

---

## Project Structure

```text
.
├── index.html                  # Full-viewport WebGL canvas entry
├── public/
│   └── soundtrack.m4a          # Pre-synthesised seamless loop audio (with 0.5s padding)
├── docs/
│   └── screenshots/            # High-resolution stills across all 4 acts
├── src/
│   ├── main.ts                 # Boot, adaptive quality calibration, input handling
│   ├── timeline.ts             # Shared 64-bar / 170.67 BPM clock, cues, machine & FX tracks
│   ├── flight.ts               # Spline flight paths & pose derivation across zones
│   ├── cameras.ts              # 28 scripted shots & spherical slerp transitions
│   ├── show.ts                 # Pure frame evaluator: showAt(t)
│   ├── spec.ts                 # Shuttle dimensions, wing outline, 132:12 gear kinematics
│   ├── geometry.ts             # Procedural modelling primitives & per-material Kit merger
│   ├── textures.ts             # Procedural 2048×2048 hull detail, pad & noise textures
│   ├── materials.ts            # Triplanar detail, cutaway, x-ray & plasma shader injection
│   ├── stage.ts                # WebGLRenderer, lighting, texel-snapped shadow follower
│   ├── post.ts                 # R11F_G11F_B10F HDR bloom, ACES, glitch & finishing pass
│   ├── quality.ts              # 5-tier GPU-timed adaptive resolution controller
│   ├── transport.ts            # AudioContext-synced seamless loop transport
│   ├── ship/                   # Modular assemblies (hull, wing, drive, cabin, cockpit, engines, gear, ramp, shock)
│   └── world/                  # Procedural environments (city, pad, traffic, puffs, orbit, streaks, sky, atmosphere)
├── scripts/
│   ├── soundtrack.ts           # Sample-free drum & bass synthesizer
│   ├── dsp.ts                  # Filters, reverb, ping-pong delay, limiter, WAV/AAC helpers
│   ├── capture.ts              # Stills, contact sheet, per-bar benchmark & 1080p60 film renderer
│   └── chrome.ts               # CDP headless Chrome controller
├── tests/                      # Loop closure, collision, geometry & audio-sync tests
└── PLAN.md                     # Original v2 design & 8 GB budget notes
```

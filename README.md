# vpx-jsmedia-plugin

> [!WARNING]
> Work in progress. APIs and layout will change.

JS Media runs a JavaScript media controller: the screens, video, music, callouts and
effects of a pinball machine. It is written with ordinary web libraries (PixiJS, GSAP,
three.js, raw WebGPU, WebAudio) and runs without a browser. The same bundle runs:

- in Visual Pinball X as a plugin, on desktop and on mobile
- on a real machine (an Orange Pi 5 running MPF), in Electron or in this runtime
- in Chrome during development

It is not a way to write table rules in JavaScript. Rules stay where they are (GLF,
MPF or VBScript) and talk to the media controller over BCP, the Backbox Control Protocol
MPF uses with its media controllers: short lines of text such as
`player_variable?name=score&player_num=int:1&value=int:1200` (the score changed) or a request
to show a slide or play a sound by name.

**Start with [Zero to hero](docs/zero-to-hero.md).** It builds the screens and sound for one
tiny game, a whitewood with two flippers, two slingshots and a spinner (stripped back from
Apophis's GLF table Dark Chaos 3): a boot sequence, an attract video, a jackpot with a ducked
voice callout, a main screen in the backbox's speaker panel and a mini display standing on the
playfield. It works on them in Chrome, plays them in VPX, runs them with MPF, and shows how to
share them with your table. The game is [`examples/whitewood`](examples/whitewood).

## Why

The model is Dark Chaos: GLF in the table script sends BCP to GMC, the Godot media
controller, which plays slides, widgets and sounds. We wanted the same split without
Godot:

- Our screens were already being built with web tools (PixiJS, GSAP, shaders) in
  TypeScript, and we wanted to keep that.
- Embedding Godot (LibGodot) means a whole game engine inside VPX, GDScript instead of
  JS/TS, and none of the web libraries.
- Embedding Chromium (CEF) works on desktop, but it cannot ship on iOS.

iOS is what shaped this project:

| iOS limit | What JS Media does |
|---|---|
| No third-party browser engines (App Store rules: browsers must use WebKit); no Chromium or CEF | no browser at all; a small runtime that provides the browser APIs the content uses |
| No JIT outside WebKit: apps cannot map writable executable memory | QuickJS-ng, a bytecode interpreter; 60 fps holds because the heavy work is on the GPU |
| No loading plugin libraries at run time in App Store apps | the plugin and runtime build as static libraries linked into VPX |
| WKWebView renders out of process, into its own view; reading frames back into a 3D scene is slow | rendering is offscreen into textures the host owns |
| Metal is the only GPU API | WebGPU through wgpu-native, which runs on Metal, Vulkan, D3D12 and OpenGL ES |

The result is one C/C++ code base with the same limits everywhere, so content that runs
on an iPhone runs on every other target.

## Targets

| Platform | Form | Status |
|---|---|---|
| macOS arm64 | dynamic plugin (`plugin-jsmedia.dylib`) | runs in VPX |
| Windows x64 | dynamic plugin (`plugin-jsmedia.dll`), MSVC or MinGW | builds; not run yet |
| Linux x64 / aarch64 | dynamic plugin (`plugin-jsmedia.so`) | builds; not run on a GPU yet |
| iOS | static plugin linked into VPX | runs in VPX on the simulator, 60 fps |
| Android arm64 | static plugin linked into VPX | runtime runs on the emulator; not yet linked into VPX's Android app |
| WebAssembly | static plugin linked into VPX's wasm build | planned: QuickJS and the C++ parts compile to wasm, WebGPU goes through the browser (`emdawnwebgpu` exposes the same `webgpu.h`) |

Every target is built by CI (`.github/workflows/build.yml`) on each push, the same way VPX
and its other plugins are: desktop builds are packaged as plugin folders, mobile builds as
static libraries.

## How it works

```
 table (GLF / VBScript)                    Orange Pi: MPF
        │ BCP                                     │ BCP over TCP
        ▼                                         ▼
JS Media plugin ── "bcp:<line>" ──▶ JS media controller (same bundle) ◀── Electron
        ▲                                  │
        └── frames + audio + messages ─────┘
```

Inside the plugin is a small JavaScript runtime (internally called `jsrt`):

```
 host (VPX plugin, iOS demo app, test runner)
 ┌───────────────────────────────────────────────────────────────┐
 │ jsrt_create / jsrt_eval_file / jsrt_tick / jsrt_frame         │
 │ jsrt_post_message ⇄ jsrt_poll_message      jsrt_audio_read    │
 │                                                               │
 │  QuickJS-ng ── prelude.js (window, document, fetch, Image,     │
 │      │         FontFace, timers, rAF, URL, Blob, Intl…)        │
 │      ├── WebGPU ─────────── wgpu-native (Metal/Vulkan/DX12/GL) │
 │      ├── Canvas2D ───────── own rasterizer + stb_truetype      │
 │      ├── <video>/<audio> ── host decoder (jsrt_media_api)      │
 │      └── WebAudio ───────── native graph → lock-free ring      │
 └───────────────────────────────────────────────────────────────┘
```

It renders offscreen and gives the host RGBA frames and a stereo PCM stream. In VPX,
video and audio files are decoded by VPX's shared media API (the one FlexDMD and PUP use),
so the plugin carries no decoder of its own.

## Layout

| Path | |
|---|---|
| `plugin/` | the JS Media VPX plugin (id `JSMedia`): BCP controller, displays, audio, media bridge |
| `include/jsrt.h` | C API of the runtime |
| `src/Runtime.cpp` | runtime, event loop, file/image/UTF-8 natives |
| `src/prelude.js` | the browser surface in JS (DOM stubs, fetch, timers, canvas contexts, media elements, WebAudio classes, compositor) |
| `src/Gpu.cpp` | WebGPU bindings over `webgpu.h`; `GpuEnums.inc` is generated by `tools/gen_gpu_enums.py` |
| `src/Canvas2D.cpp`, `src/Fonts.cpp` | Canvas 2D: coverage rasterizer for paths and glyphs, distance-transform stroke, gradients, shadows, drawImage |
| `src/Media.cpp`, `src/Audio.cpp` | media players on decode threads, WebAudio subset |
| `apps/ios/` | iOS demo app that runs content without VPX |
| `tools/jsrt_run.cpp` | command-line runner: deterministic clock, PNG shots, WAV capture, timing |
| `tools/AppleMedia.mm` | AVFoundation decoder for the runner and the iOS demo |
| `tools/whitewood_table.py`, `tools/whitewood_media.sh`, `tools/vpx_demo.sh` | regenerate the whitewood table and media; build, install and play it |
| `platforms/` | one `external.sh` per platform that fetches the dependencies into `external/<platform>-<arch>/<build type>` (versions in `platforms/config.sh`), as VPX does |
| `examples/whitewood/` | the example: VPX table with its GLF script, GLF, media controller, dev page, MPF configuration |
| `js/dev.mjs` | dev server: builds on save, serves the dev page, relays BCP from MPF, records and replays sessions |
| `docs/zero-to-hero.md` | the guide: building and sharing the whitewood's screens and sound |
| `js/` | demos, the BCP codec, tests |

## Build

```sh
./platforms/macos-arm64/external.sh            # QuickJS-ng, stb, wgpu-native, VPX plugin headers
cmake -DPLATFORM=macos -DARCH=arm64 -DCMAKE_BUILD_TYPE=Release -B build/macos-arm64
cmake --build build/macos-arm64                # plugin staged in build/macos-arm64/jsmedia

(cd js && npm install) && ./js/build.sh        # bundles the demos into out/content
```

| Platform | `platforms/` script | CMake | Staged in `jsmedia/` |
|---|---|---|---|
| macOS | `macos-arm64` | `-DPLATFORM=macos -DARCH=arm64` | `plugin-jsmedia.dylib`, `plugin.cfg` |
| Linux | `linux-x64`, `linux-aarch64` | `-DPLATFORM=linux -DARCH=x64\|aarch64` | `plugin-jsmedia.so`, `plugin.cfg` |
| Windows (MSVC) | `windows-x64` | `-DPLATFORM=windows -DARCH=x64 -A x64` | `plugin-jsmedia.dll`, `plugin.cfg` |
| Windows (MinGW, in MSYS2 UCRT64) | `windows-mingw-x64` | `-DPLATFORM=windows-mingw -DARCH=x64` | `plugin-jsmedia.dll`, `plugin.cfg` |
| iOS | `ios-arm64`, `ios-simulator-arm64` | `-DPLATFORM=ios\|ios-simulator -DARCH=arm64` | `libJSMediaPlugin.a`, `libjsrt_full.a` |
| Android | `android-arm64-v8a` (needs `ANDROID_NDK`) | `-DPLATFORM=android -DARCH=arm64-v8a` | `libJSMediaPlugin.a`, `libjsrt.a`, `libwgpu_native.a` |

Desktop builds also produce `jsrt_run`; iOS builds also produce the JSMediaDemo app.
The scripts need `curl` and `unzip`; on Windows (MSVC) they use 7-Zip's `7z` instead.
`VPINBALL_SOURCE_DIR=<vpinball checkout>` makes `external.sh` take the plugin headers from
a local VPX instead of the pinned commit.

`libjsrt_full.a` is the runtime and wgpu-native merged into one archive (Apple only;
elsewhere link `libjsrt.a` and wgpu's `libwgpu_native.a`). Link it with `Metal`,
`QuartzCore`, `Foundation`, `CoreGraphics`, `IOSurface` and `UIKit`/`AppKit`.

On Android, `jsrt_run` runs from `adb shell` in `/data/local/tmp`. The Pixel 9a emulator
only exposes an OpenGL ES 3.0 adapter to wgpu (its Vulkan is rejected), which runs Pixi
and three.js but not compute shaders; phones use Vulkan. `JSRT_WGPU_BACKEND=vulkan|metal|dx12|gl`
forces a backend.

## Try it

```sh
./build/macos-arm64/jsrt_run --root out/content --script effects.js --frames 600 --realtime --shot 300:out/a.png
./build/macos-arm64/jsrt_run --root out/content --script screen-fx.js --frames 600 --realtime --shot 300:out/b.png
./build/macos-arm64/jsrt_run --root out/content --script three.js --frames 240 --realtime --shot 200:out/c.png
./js/tests/bcp-game.sh                         # the whitewood media controller through a scripted game, with sound (out/whitewood.wav); APP=<dir> for another app
./build/macos-arm64/jsrt_run --root js/tests --script basic.js --frames 60 --shot 50:out/basic.png   # raw WebGPU with a Canvas 2D texture
./build/macos-arm64/jsrt_run --root js/tests --script decode.js --frames 120                           # decodeAudioData and playback
./build/macos-arm64/jsrt_run --root js/tests/c2d --script test.js --frames 30 --shot 20:out/c2d.png    # Canvas 2D text; open js/tests/c2d/index.html in Chrome to compare
```

iOS simulator:

```sh
xcrun simctl install <udid> build/ios-simulator-arm64/JSMediaDemo.app
xcrun simctl launch --console-pty <udid> org.vpinball.jsmediademo --script effects.js
xcrun simctl launch --console-pty <udid> org.vpinball.jsmediademo --script app.js --root $PWD/examples/whitewood/media-controller
```

iPhone (needs Xcode signed in to a team account):

```sh
cmake -G Xcode -DPLATFORM=ios -DARCH=arm64 -DJSMEDIA_DEVELOPMENT_TEAM=<team> -DJSMEDIA_DEMO_CONTENT=$PWD/out/content-device -B build/ios-device
open build/ios-device/vpx_jsmedia_plugin.xcodeproj   # run JSMediaDemo with --script effects.js
```

The demo logs frames per second and tick time every 2 s. `--root` points at content
on the Mac (the simulator can read it); a `<script>.messages` file next to the script
(`<ms> <message>` per line) is posted to the page at those times.

## The VPX plugin

The JS Media plugin (id `JSMedia`) overrides `BCP.Controller` and `vpx_bcp_controller.VpxBcpController` (and
registers `JSMedia.Controller`), with the same script API as the native BCP plugin:
`Connect`, `ConnectToBuild`, `ConnectToDebug`, `Send`, `ReadMessage`,
`RegisterDisplay`, `ClearDisplays`, `EnableLogging`, `Disconnect`, `TimeFence`, and `Post` to send
the page a message that is not BCP. A GLF table (newer GLF, `ReadMessage` based) then runs
a JS media controller the way Dark Chaos runs GMC:

```
GLF → BCP lines → plugin → "bcp:<line>" messages → page (examples/whitewood/src/bcp.js) → frames + audio → VPX
```

- the app is `<table dir>/<exe name>/app.js`, `<table dir>/media-controller/app.js`,
  or the `App` setting in `[Plugin.JSMedia]`
- each display the table registers (`RegisterDisplay name, width, height, id, isDmd`, any
  name) is published as `ctrl://jsmedia/display?id=N` and shows the canvas set for that
  name; the first one also shows the unnamed canvas and is offered to the ScoreView
- audio goes to VPX's mixer (backglass device); video is decoded by VPX's media API
- the runtime runs on its own thread behind a time fence, like PinMAME: every frame VPX moves
  the fence to the game time, the media controller runs up to it and then sleeps. When VPX
  pauses, the media controller and its sound stop with it and use no CPU. A script can also
  move the fence itself with `Controller.TimeFence = <seconds>`
- `RecordBcp = 1` under `[Plugin.JSMedia]` writes every BCP message to
  `jsmedia-<date>-<time>.bcp` next to the table, for replaying with `node js/dev.mjs --replay=...`

One command builds everything, installs the plugin and plays the whitewood table
(`examples/whitewood/table`) in VPX:

```sh
VPX_APP=<path to VPinballX_BGFX.app> ./tools/vpx_demo.sh
```

Start begins a game, the plunger shoots the ball, the spinner scores and 25 spins in one ball
pay a jackpot. VPX pauses when its window loses focus (also when the screen is locked),
and the media controller pauses with it.

On mobile, VPX links plugins statically: `JSMediaPluginLoad`/`JSMediaPluginUnload` go in
`VPinballLib::SetupStaticPlugins`, and `libJSMediaPlugin.a` + `libjsrt_full.a` in the app
link. A small VPX patch does this behind `-DVPX_JSMEDIA_DIR=<this repo>/build/ios-simulator-arm64/jsmedia`.
On the iOS simulator a BCP test table runs a full media controller app on the playfield
flasher with video and music decoded by VPX's media API: 60 frames/s, 3.2-3.9 ms per tick.

## The JS side

Pages see a browser-like global scope. Beyond the usual APIs there is `jsrt`:

```js
jsrt.addEventListener('message', (e) => console.log(e.data)) // host → page
jsrt.postMessage('hello')                                   // page → host
jsrt.setScreen(canvas)                                      // the main output (default: the first WebGPU canvas)
jsrt.setScreen(canvas, 'mini')                              // the output for the display named 'mini'
jsrt.screens                                                // the host's displays: [{ name, width, height }]
jsrt.addEventListener('screens', () => {})                  // the display list changed
```

Each named canvas is rendered and handed to the host separately (`jsrt_screen_frame`);
an unnamed one is the default screen (`jsrt_frame`). Visible `<video>` elements are
composited under the first screen (CSS `opacity` with an `opacity` transition, and
`object-fit`, from inline style only).

### Writing portable content

- One canvas, drawn with WebGPU (Pixi `preference: 'webgpu'`). There is no WebGL: every
  target gets WebGPU through wgpu (Metal, Vulkan, D3D12 or OpenGL ES), so one graphics API
  covers them all.
- No HTML/CSS layout for what the player sees. Text through Pixi `Text` (Canvas 2D) or bitmap fonts.
- Video as a texture in the scene is the portable form; a `<video>` element behind the canvas works too.
- Bundle to one IIFE (`esbuild --bundle --format=iife --target=es2022`).
- No Node APIs in the page; anything Node-only stays in the Electron main process.

## Measured (Apple M1 Max, 1280x720)

| Content | macOS tick avg | iOS simulator |
|---|---|---|
| Pixi smoke scene (300 tweened particles, 3 texts, filters) | 6.4 ms | 60 fps, 6-8 ms |
| effects showcase (Pixi + GSAP + Glow/Blur/RGBSplit filters) | 3.4 ms | 55-60 fps, 2.5-5 ms |
| screen-fx (600k GPU particles, compute) | 4.5 ms | 50-58 fps, 3-4 ms |
| whitewood media controller (plasma shader, shockwave, synthesized sound) | 3.8 ms | |
| a full media controller app (Pixi + GSAP, video + audio) | 2.9 ms | 60 fps, 1-5 ms |
| three.js (PBR, shadows, 25 meshes) | 7.9 ms | 60 fps, 7.7 ms |

Tick = JS + command encoding on the runtime thread (QuickJS, no JIT anywhere). Not yet
measured on a physical iPhone. Memory: the effects showcase holds 170 MB; the full app
with video moves between 270 and 380 MB over five minutes. Canvas 2D text matches Chrome
(same `measureText` widths, baselines within a pixel; `js/tests/c2d`).

## Roadmap

- A GMC-compatible media controller library in TypeScript: slides with priority, queue,
  expire and transitions; widgets; sound buses with ducking; player and machine
  variables; event handlers. Then Dark Chaos's slides on it, run from its GLF config.
- Running on Windows and Linux; a WebAssembly build; the plugin inside VPX's Android app.

## Not done

- Canvas 2D `clip()` and patterns, render bundles,
  `Worker`, CSS from stylesheets, DOM layout.
- Frames reach the host as CPU pixels (one readback per frame); a shared texture path
  needs a VPX API for native textures.

## License

GPLv3+, like Visual Pinball. See [LICENSE](LICENSE), which also lists what is not covered: the
downloaded libraries, GLF, and the example table derived from Dark Chaos 3.

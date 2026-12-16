# Zero to hero: screens and sound for a pinball game

You're making a pinball game and you want it to feel like a modern machine: a boot screen, an
attract loop with video, a score that punches when it changes, a jackpot with a callout that
ducks the music, a second little screen on the playfield. You've never written pinball
software.

This guide takes you from nothing to those screens and sounds running in Visual Pinball X, on
any platform, and ready to share with your table. You'll build them in Chrome, where every save
reloads, and the same screens also run a real machine with MPF.

Everything here is in [`examples/whitewood`](../examples/whitewood), a deliberately tiny game
built for this guide, and every picture was taken of it.

![the whitewood in VPX](images/whitewood-cabinet.jpg)

It assumes you can install software and edit text files. Everything else is explained.

## The game

A **whitewood** is an unpainted test playfield. Ours is as small as a game gets, so that
everything interesting is on the screens:

- two flippers, two slingshots, inlanes and outlanes
- a **spinner** in the middle: 100 points a spin, and 25 spins in one ball pay a **jackpot** of
  5,000
- three balls a game
- a **main screen** in the backbox, in the speaker panel where a modern Stern machine has its LCD
- a **mini display**: a small portrait screen standing on the playfield, like the one on the
  modern FunHouse

## The tools

Four tools, each with one job.

**VPX (Visual Pinball X)** plays pinball tables with real ball physics on Windows, macOS, Linux,
iOS and Android. It's where people will play your game.

**GLF (the Game Logic Framework)** writes a table's rules in its script: *when the spinner spins,
add 100 points; after 25 spins, show the jackpot*. It's modelled on MPF, so the same ideas and
names carry over.

**MPF (the Mission Pinball Framework)** runs real machines: it reads the switches, fires the
coils and runs the rules, written as YAML files. You only need it if you build the game for real.

**JS Media** draws the screens and plays the sound. It's a *media controller*: a program that
does nothing on its own and waits to be told what to show. You write it in JavaScript with
ordinary web tools (PixiJS for graphics, GSAP for animation, WebGPU shaders for effects,
WebAudio for sound), and the **same** code runs:

- in Chrome on your desk, where you build it
- inside VPX, on every platform including phones and tablets, driven by GLF
- on a real machine, in a full-screen browser, driven by MPF

### BCP: how the rules talk to the screens

The rules and the screens are separate programs. They talk over **BCP**, the Backbox Control
Protocol: short lines of text like these, from the whitewood:

| Message | Meaning |
|---|---|
| `player_added?player_num=int:1` | a game has started with player 1 |
| `player_variable?name=spins&player_num=int:1&value=int:18` | player 1 has 18 spins toward the jackpot |
| `trigger?json={"name": "slides_play", "settings": {"jackpot": {"expire": 3}}}` | show the slide `jackpot` for 3 seconds |
| `trigger?name=jackpot_slide_done` | (from the media controller) the jackpot slide has finished |

GLF and MPF send these for you; you'll rarely write one by hand.

```
                    rules                         screens and sound
               ┌──────────────┐    BCP     ┌───────────────────────────┐
  in VPX:      │ GLF (table   │ ─────────▶ │ JS Media plugin           │
               │ script)      │ ◀───────── │   runs your media app     │
               └──────────────┘            └───────────────────────────┘
               ┌──────────────┐    BCP     ┌───────────────────────────┐
  real game:   │ MPF          │ ─────────▶ │ browser, full screen      │
               │              │ ◀───────── │   runs the same media app │
               └──────────────┘            └───────────────────────────┘
```

## Part 1: See it run

### Set up (once)

1. **VPX.** Install Visual Pinball X and the JS Media plugin (put the `jsmedia` folder in VPX's
   `plugins` folder; see the [README](../README.md)).
2. **Node.js.** Install the current LTS from nodejs.org. It runs the build and the dev server.
3. **This repository.** Clone it, then install the JavaScript libraries:

   ```sh
   cd js && npm install
   ```

4. **Your project.** Back in the repository's folder, copy the whitewood into a folder of your
   own:

   ```sh
   cp -R examples/whitewood my-whitewood
   ```

   ```
   my-whitewood/
   ├── src/            the media controller: screens and sound, in JavaScript
   ├── media/          the video and sound files it plays
   ├── dev.html        the dev page
   ├── table/          the VPX table, as a folder of plain files
   ├── table.ini       its settings
   ├── vpx-glf.vbs     GLF, which the table's script loads
   └── mpf/            the same rules for MPF
   ```

   Put it under version control (git): `table/` is a VPX table in VPZ folder form, where every
   part, image and the script are separate files, so git shows you exactly what changed.

Run every command below from the repository's folder.

### In Chrome

```sh
node js/dev.mjs --app=my-whitewood
```

Open `http://localhost:8000/`. The dev page shows both screens, buttons that act like the table,
and a log of every message.

![the dev page](images/dev-page.jpg)

Press **Start**, then **Spinner x10** three times: the score counts up, the ring on the mini
display fills, and at 25 spins the jackpot goes off with its callout. Press **Slingshot**, then
**Drain** three times for the game over. You haven't opened VPX yet.

### In VPX

Build the media controller next to the table:

```sh
node js/dev.mjs --build --app=my-whitewood
```

Open `my-whitewood/table` in VPX and play. The backbox lights flicker on, the boot screen checks
itself and says *Game logic: VPX table*, then attract. Press start, shoot the ball, hit the
spinner.

![the game in VPX](images/whitewood-desktop.jpg)

## Part 2: How the pieces talk

Watch the dev page's log while you press the buttons: every line is a BCP message. The rules
never say *draw a gold word with sparks*; they say *play the slide `jackpot`*. The screens never
count spins; they're told *`spins` is now 18*. All the two sides share is a list of names:

| Slides | Sounds | Player variables |
|---|---|---|
| `attract`, `game`, `jackpot`, `sling` | `music`, `start`, `spinner`, `sling`, `jackpot` | `score`, `spins` |

That list is the whole contract. Whoever writes the rules and whoever builds the screens agree on
it, then work separately: the rules can change what earns a jackpot without touching the screens,
and the screens can change how the jackpot looks without touching the rules. A name the media
controller doesn't know is logged and ignored, so neither side breaks the other.

## Part 3: Make your first change

Open `my-whitewood/src/main.js`, find the `jackpot` slide, and change its words:

```js
const text = label('JACKPOT', 0.26, '#ffdd00');
const value = label('SPINNER  +5,000', 0.1, '#ffffff');
```

```js
const text = label('SPIN CITY', 0.26, '#40e0ff');
const value = label('+5,000', 0.1, '#ffffff');
```

Save. The dev page rebuilds and reloads; press **Start** and **Spinner x10** three times, and
there it is. Try the size (`0.26` is a fraction of the screen's height), the colour, or the
`gsap.from(text.scale, ...)` line that slams the text in.

When it looks right, build again and play it in VPX:

```sh
node js/dev.mjs --build --app=my-whitewood
```

That's the loop for every screen: change it in Chrome, check it in VPX.

## Part 4: Add something end to end

Now a new moment in the game, from the rules to the screen to the speakers: every slingshot hit
flashes **SLING!** over the score and plays a short callout that ducks the music. The whitewood
already has it; here's how each piece was added, in the order you'd add it.

### 1. The rule asks for it

In `table/script.vbs`, the `base` mode's slide player and sound player get the slingshots'
events. The slide expires after a second:

```vbscript
With .SlidePlayer()
    ...
    With .EventName("s_left_sling_active")
        .Slide = "sling"
        .Expire = 1
    End With
    With .EventName("s_right_sling_active")
        .Slide = "sling"
        .Expire = 1
    End With
End With
With .SoundPlayer()
    ...
    With .EventName("s_left_sling_active")
        .Sound = "sling"
    End With
    ...
```

and the sound is declared once, on the voice bus:

```vbscript
With CreateGlfSound("sling")
    .File = "sling"
    .Bus = "voice"
End With
```

`s_left_sling_active` is the event the left slingshot's switch posts. The two new names, the
slide `sling` and the sound `sling`, go on the list from Part 2.

### 2. The screen draws it

In `src/main.js`, a slide is a function that builds a PixiJS container. `sling` is just a word
that pops in, drawn over whatever is already showing:

```js
sling() {
   const s = new Container();
   const text = label('SLING!', 0.12, '#40e0ff');
   text.position.set(W / 2, H * 0.33);
   s.addChild(text);
   gsap.from(text.scale, { x: 0.2, y: 0.2, duration: 0.35, ease: 'back.out(3)' });
   return s;
},
```

A slide with an expiry is laid over the slides underneath, and fades out when it expires; a
slide without one replaces them.

![the sling slide over the game](images/screens-sling.jpg)

### 3. The sound plays it

Put the file in `media/` (`sling.m4a`) and load it while the boot screen is up, on the voice bus:

```js
await sounds.load('sling', 'media/sling.m4a', 'voice');
```

Anything on the voice bus ducks the music while it plays (Part 5 shows how), so a callout is
always heard.

### 4. Try it, then play it

The dev page's **Slingshot** button sends what the rules will send (`dev.html` plays the part of
the rules on your desk), so it gets the same two lines:

```js
slide('sling', 1);
sound('sling');
```

Press it in Chrome, then build and hit a slingshot in VPX. If you also use MPF, add the same two
players to `mpf/modes/base/config/base.yaml` (Part 7).

## Part 5: How the whitewood's screens work

The media controller is `src/`: `main.js` (the main screen's slides and the message handling),
`mini.js` (the mini display), `sounds.js` (the mixer), `plasma.js` (a shader) and `bcp.js`
(reading and writing BCP lines). `media/` holds the files it plays. This part walks through
them; borrow whatever you need.

### The boot sequence

When the media controller starts, it doesn't wait in the dark. The `boot` slide comes up first
and reports each part as it actually becomes ready:

```js
bootScreen.check('sound', 'Sound', false);
await sounds.load('jackpot', 'media/jackpot.m4a', 'voice');
await sounds.load('spinner', 'media/spinner.wav', 'sfx');
await sounds.load('sling', 'media/sling.m4a', 'voice');
bootScreen.check('sound', 'Sound: music, effects and voice buses, limiter, 3 files');
```

`check(key, text, false)` shows a grey `[ .... ]` line; calling it again with the same key turns
it green `[ OK ]`. The last line waits for the game logic, so if the rules aren't running (MPF
not started, or crashed), the screen says so instead of staying black:

![the boot screen waiting for the game logic](images/boot-waiting.jpg)

MPF and GLF start the conversation differently. MPF says `hello` first, with its name, and the
media controller answers. GLF waits for the media controller to say `hello` first; the plugin
tells the media controller when the table has connected, so it says hello then and names the
table:

```js
hello: ({ controller_name }) => {
   sayHello();
   logicReady(controller_name || 'connected');
},
...
if (data === 'connect') {
   sayHello();
   return logicReady('VPX table');
}
```

![the boot screen in VPX](images/boot-vpx.jpg)

`logicReady` keeps the boot screen up for at least 3.5 seconds so it can be read, plays a startup
chime, then shows whatever the rules asked for in the meantime (usually `attract`).

### The main screen

![attract, game, jackpot and game over](images/screens-main.jpg)

- **attract** is a looping video with the title over it. The video is `media/attract.mp4`;
  replace it with your own (H.264 in MP4 plays everywhere). In VPX the plugin decodes it; in
  Chrome, the element must be muted and playing before PixiJS uses it, as `main.js` does.
- **game** shows the player, the score and the ball over `plasma.js`, a small WGSL shader. The
  score counts up with GSAP and punches when it changes.
- **jackpot** is a flash, 80 sparks flying out, and a shockwave filter over them, with the text
  in front so the shockwave doesn't bend it:

  ```js
  const wave = new ShockwaveFilter({ center: { x: W / 2, y: H / 2 }, amplitude: 40, wavelength: 180, speed: 900, radius: W });
  burst.filters = [wave];
  gsap.from(text.scale, { x: 4, y: 4, duration: 0.6, ease: 'expo.out' });
  ```

- **game_over** is the media controller's own idea: when `attract` comes back after a game, it
  shows the final score for 4 seconds first. Neither GLF nor MPF has to ask for it.

### The mini display

`mini.js` draws the 480 × 800 portrait screen with its own PixiJS application, and follows the
main screen: when a slide plays, the mini display gets a call with the same name, if it has one.

![the mini display: attract, game, jackpot, game over](images/screens-mini.jpg)

During a ball it shows the spins toward the jackpot as a ring, from the `spins` player variable
the rules keep:

```js
player_variable: ({ name, value }) => {
   if (name === 'spins') state.spins = value;
   ...
```

The rules count, the screen draws.

### Sound: buses, a limiter, and ducking

`sounds.js` mixes three buses, each with its own volume, into a limiter:

| Bus | Volume | What's on it |
|---|---|---|
| `music` | 0.5 | the attract music |
| `sfx` | 0.7 | start, spinner, the boot chime |
| `voice` | 0.9 | the jackpot and slingshot callouts, the game over |

The limiter (a WebAudio `DynamicsCompressorNode` set to −1 dB, ratio 20) keeps the mix from
clipping when everything plays at once.

**Ducking** is what makes a callout understandable: when a sound plays on the voice bus, the
music drops to 12 % for as long as it plays and comes back over 0.4 s:

```js
duck(seconds, { level = 0.12, attack = 0.05, release = 0.4 } = {}) {
   const g = this.buses.music.gain, t = this.ctx.currentTime;
   g.cancelScheduledValues(t);
   g.setTargetAtTime(this.musicLevel * level, t, attack / 3);
   g.setTargetAtTime(this.musicLevel, t + seconds, release / 3);
}
```

Keep a sound that repeats fast short and quiet: the spinner's tick (`media/spinner.wav`) is under
100 ms with peaks around −12 dB, because a fast spinner plays it many times a second and the
limiter would pull the whole mix down if it were loud. The music, the start jingle and the boot
chime are synthesized in `sounds.js`.

## Part 6: Screens in your own table

Nothing about the screens is special to the whitewood. To put them in any table:

1. **A flasher where the screen goes.** Set its **Render mode** to **Display** and its
   **Source** to `ctrl://jsmedia/display?id=N`. The plugin draws display `N` on it, every frame.
   The whitewood has two:

   | Flasher | Source | Where |
   |---|---|---|
   | `ScreenBackbox` | `ctrl://jsmedia/display?id=0` | the 16:9 screen in the backbox's speaker panel |
   | `ScreenMini` | `ctrl://jsmedia/display?id=1` | the front of the mini display on the playfield |

   ![the backbox: speaker grilles and the 16:9 screen](images/whitewood-backbox.jpg)

   ![the mini display](images/whitewood-mini.jpg)

2. **Register the displays in the script.** In `Table1_Init`, before `Glf_Init`, give each
   display a name, a size and the `N` from its flasher, tell GLF which one is the main screen,
   and where the built media controller is:

   ```vbscript
   Set Screens = CreateObject("BCP.Controller")
   Screens.RegisterDisplay "DefaultDisplay", 1280, 720, 0, False
   Screens.RegisterDisplay "mini", 480, 800, 1, False
   bcpDisplaySettings.Add "name", "DefaultDisplay"
   bcpDisplaySettings.Add "width", 1280
   bcpDisplaySettings.Add "height", 720
   bcpDisplaySettings.Add "id", 0
   bcpDisplaySettings.Add "dmdstyle", False
   bcpExeName = "media-controller"
   ```

   The media controller sees these as `jsrt.screens`; `mini.js` draws on the one named `mini`.
   `media-controller` is the folder next to the table the build writes.

3. **Send sounds to the media controller.** Put every sound on a sound bus of type `bcp`, so GLF
   hands it over instead of playing it in VPX:

   ```vbscript
   With CreateGlfSoundBus("voice")
       .SystemType = "bcp"
   End With
   ```

4. **Turn it on in `table.ini`**, next to the table: the plugin, and GLF's **Glf Backbox Control
   Protocol** option, which makes GLF start the media controller and talk to it (it's also in
   the table's options menu in VPX):

   ```ini
   [Plugin.JSMedia]
   Enable = 1

   [TableOption]
   Glf_Backbox_Control_Protocol = 1
   ```

   The whitewood's `table.ini` also turns off VPX's own score view
   (`[ScoreView] ScoreViewOutput = 0`), since the media controller draws the scores, and sets
   the desktop camera to stand in front of the cabinet.

GLF's own [tutorial](https://mpcarr.github.io/vpx-glf/tutorial/) builds a complete game's rules,
one device at a time; everything it builds works with JS Media as the screen. The whitewood's
script loads GLF from its own file, `vpx-glf.vbs`, with `ExecuteGlobal GetTextFile("vpx-glf.vbs")`
instead of pasting it in, so your script stays short and updating GLF means replacing one file.

## Part 7: The same screens with MPF

If you build the game for real, MPF runs the rules and your media controller doesn't change.
The whitewood's MPF configuration is `mpf/`, and its base mode is the GLF one in MPF's words:

```yaml
slide_player:
  mode_base_started: game
  spinner_jackpot:
    jackpot:
      expire: 3s
  s_left_sling_active:
    sling:
      expire: 1s
  ...

sound_player:
  s_spinner_active: spinner
  s_left_sling_active: sling
  spinner_jackpot: jackpot
  ...
```

Same events, same names. When you change a rule, change it in both places.

To try it on your desk, install MPF (see missionpinball.org), start the dev server, and start MPF
without hardware:

```sh
node js/dev.mjs --app=my-whitewood
cd my-whitewood/mpf && mpf -x
```

Open `http://localhost:8000/?mpf`. That page doesn't pretend to be a table; it waits for MPF,
which connects to the dev server on port 5050. The boot screen says *Game logic: Mission
Pinball Framework*, then attract: your real rules are driving your screens.

On the machine, the computer runs MPF, the dev server, and one full-screen browser window per
screen:

```sh
node js/dev.mjs --app=my-whitewood
chromium --kiosk --autoplay-policy=no-user-gesture-required "http://localhost:8000/?kiosk"
chromium --kiosk --autoplay-policy=no-user-gesture-required "http://localhost:8000/?kiosk=mini"
```

`?kiosk` shows the main screen and `?kiosk=mini` the mini display; only the main one answers MPF.

## Part 8: Share it

Build the media controller, then share your table with it:

```sh
node js/dev.mjs --build --app=my-whitewood
```

```
my-game/
├── table/              your table (or your .vpx)
├── table.ini           its settings
├── vpx-glf.vbs         GLF
└── media-controller/   the built media controller: index.html, app.js and media/
```

Zip those and share them. Players install the JS Media plugin once (like any VPX plugin), open
the table, and get your boot screen, slides, mini display and sound, on Windows, macOS, Linux,
iOS or Android. The media controller is plain JavaScript and media files, so the same folder
also runs on a real machine with MPF, and in any browser.

`media-controller/` is a build output, so git ignores it; build it again before you share a new
version.

Share a table you made. The whitewood is built from Dark Chaos 3 by Apophis, which has no
license file; ask its authors before sharing anything built from it.

## Part 9: Every day after that

From here on, a typical change looks like this:

1. **Rules:** change the GLF mode in `table/script.vbs` (and the same thing in MPF's YAML, if
   you use it).
2. **Screens and sound:** run `node js/dev.mjs --app=my-whitewood`, edit `src/`, watch Chrome
   reload.
3. **Check it in VPX:** build, open the table, play.
4. **Commit** the rule, the screen and the sound together.

### When something looks wrong

Record the session where it happened, then replay it on your desk.

| Where it happened | How to record |
|---|---|
| VPX | set `RecordBcp = 1` under `[Plugin.JSMedia]` in `table.ini`; VPX writes `jsmedia-<date>-<time>.bcp` next to the table |
| MPF | `node js/dev.mjs --record=session.bcp` |

A recording is plain text, one message per line, with the time in milliseconds and its direction
(`in` to the media controller, `out` from it):

```
5000 in player_added?player_num=int:1
5000 in trigger?json={"name": "slides_play", "settings": {"game": {"action": "play", "expire": 0}}}
8000 in player_variable?name=spins&player_num=int:1&value=int:1
```

Replay it with `node js/dev.mjs --app=my-whitewood --replay=session.bcp` and open
`http://localhost:8000/?mpf`. The server sends the recorded messages at their recorded times, as
if the table were sending them. Fix the slide, save, and the page reloads; play the recording
again until it looks right.

## Appendix: the whitewood table

You don't need any of this to build screens; it's here for when you open the table in VPX's
editor.

![the whitewood from above](images/whitewood-top.jpg)

**Where it came from.** The table is Dark Chaos 3 (by Apophis, sound and art by Unsavory, GLF by
Flux) stripped back to this layout: its lower playfield, trough and VR cabinet, with the upper
playfield replaced by a plain arch. `tools/whitewood_table.py` rebuilds it from Dark Chaos.

**The switches** have MPF's names, and the rules only ever see those names: `s_spinner`,
`s_left_sling`, `s_right_sling`, `s_left_inlane`, `s_right_inlane`, `s_left_outlane`,
`s_right_outlane` and `s_plunger` (the shooter lane). Each posts an event named after it, such as
`s_spinner_active`, in GLF and MPF alike.

**The backbox lights.** `l_backbox` is a GLF light that's never drawn itself; what you see is
`LM_l_backbox_glass`, a flasher with the backglass art in front of the dark backglass. GLF finds
it by its name (it contains `_l_backbox_`) and gives it the light's colour. A small `backbox`
mode starts when GLF is ready and plays a show that flickers the lamps on like fluorescent tubes
warming up. On a real machine the backbox lamps are wired straight to power, so the MPF
configuration leaves them out.

## Where everything is

| File | What it is |
|---|---|
| `examples/whitewood/src/`, `media/`, `dev.html` | the media controller and its dev page |
| `examples/whitewood/table/` | the VPX table (VPZ folder) and its script, `script.vbs` |
| `examples/whitewood/table.ini` | the table's settings |
| `examples/whitewood/vpx-glf.vbs` | GLF |
| `examples/whitewood/mpf/` | the same rules for MPF |
| `js/dev.mjs` | dev server: build, live reload, BCP bridge to MPF, record and replay |
| `js/tests/bcp-game.sh` | plays a scripted game through the media controller without a window, with screenshots and a WAV of the sound |
| `tools/whitewood_table.py` | rebuilds `table/` from Dark Chaos 3 |
| `tools/whitewood_media.sh` | remakes the attract video and the sound files |

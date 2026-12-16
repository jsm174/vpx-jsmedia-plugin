import { Application, Container, Graphics, Sprite, Text, Texture, VideoSource } from 'pixi.js';
import { ShockwaveFilter } from 'pixi-filters';
import gsap from 'gsap';
import { encodeBcp, parseBcp } from './bcp.js';
import { PlasmaFilter } from './plasma.js';
import { Sounds } from './sounds.js';
import { createMini } from './mini.js';

const send = (command, params) => jsrt.postMessage('bcp:' + encodeBcp(command, params));

const early = [];
let receive = (data) => early.push(data);
jsrt.addEventListener('message', (e) => receive(String(e.data)));

(async () => {
   const app = new Application();
   const main = jsrt.screens[0] ?? { width: innerWidth, height: innerHeight };
   await app.init({ width: main.width, height: main.height, preference: 'webgpu', background: 0x000000, antialias: true });
   document.body.appendChild(app.canvas);
   jsrt.setScreen(app.canvas);
   const W = app.screen.width, H = app.screen.height;

   const miniScreen = jsrt.screens.find((s) => s.name === 'mini');
   const mini = miniScreen ? await createMini(miniScreen) : null;

   const sounds = new Sounds();
   let attractVideo = null;
   const state = { score: 0, shown: 0, ball: 1, player: 1, spins: 0, goal: 25, inGame: false };

   const label = (text, size, fill = '#ffffff') => {
      const t = new Text({ text, style: { fontFamily: 'Arial', fontWeight: 'bold', fontSize: Math.round(H * size), fill, stroke: { color: 0x000000, width: 5 }, dropShadow: { color: fill, blur: 14, distance: 0, alpha: 0.7 }, padding: 28 } });
      t.anchor.set(0.5);
      return t;
   };

   const background = (colorA, colorB) => {
      const c = new Container();
      c.addChild(new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0 }));
      const plasma = new PlasmaFilter({ colorA, colorB, intensity: 0.8 });
      c.filters = [plasma];
      c.filterArea = app.screen;
      c.plasma = plasma;
      return c;
   };

   const slides = {
      boot() {
         const s = new Container();
         const title = label('WHITEWOOD', 0.16, '#ffd040');
         title.position.set(W / 2, H * 0.24);
         const version = label('MEDIA CONTROLLER  v1.0', 0.04, '#8090c0');
         version.position.set(W / 2, H * 0.36);
         const rows = new Container();
         rows.position.set(W * 0.22, H * 0.47);
         const bar = new Graphics();
         bar.position.set(W * 0.22, H * 0.88);
         s.addChild(title, version, rows, bar);
         gsap.from(title, { alpha: 0, duration: 0.8 });
         gsap.from(title.scale, { x: 0.6, y: 0.6, duration: 0.8, ease: 'expo.out' });
         gsap.from(version, { alpha: 0, duration: 0.6, delay: 0.4 });
         const lines = {};
         const progress = { done: 0 };
         const drawBar = () => bar.clear().rect(0, 0, W * 0.56, 6).fill({ color: 0x202840 }).rect(0, 0, W * 0.56 * progress.done, 6).fill({ color: 0xffd040 });
         drawBar();
         s.check = (key, text, ok = true) => {
            let line = lines[key];
            if (!line) {
               line = new Text({ text: '', style: { fontFamily: 'Arial', fontWeight: 'bold', fontSize: Math.round(H * 0.042), fill: '#c0c8e0' } });
               line.y = Object.keys(lines).length * H * 0.075;
               rows.addChild(line);
               lines[key] = line;
               gsap.from(line, { alpha: 0, x: -30, duration: 0.3 });
            }
            line.text = (ok ? '[  OK  ]   ' : '[  ....  ]   ') + text;
            line.style.fill = ok ? '#80f0a0' : '#c0c8e0';
            const total = Object.keys(lines).length;
            const finished = Object.values(lines).filter((l) => l.text.startsWith('[  OK')).length;
            gsap.to(progress, { done: finished / Math.max(4, total), duration: 0.4, onUpdate: drawBar });
         };
         return s;
      },

      attract() {
         const s = new Container();
         const video = new Sprite(attractVideo);
         video.width = W;
         video.height = H;
         const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.35 });
         const title = label('WHITEWOOD', 0.2, '#ffd040');
         title.position.set(W / 2, H * 0.4);
         const sub = label('PRESS START', 0.07);
         sub.position.set(W / 2, H * 0.72);
         s.addChild(video, shade, title, sub);
         s.tl = gsap.timeline({ repeat: -1 })
            .to(title.scale, { x: 1.08, y: 1.08, duration: 0.9, ease: 'sine.inOut', yoyo: true, repeat: 1 })
            .to(sub, { alpha: 0.2, duration: 0.45, yoyo: true, repeat: 3 }, 0);
         return s;
      },

      game() {
         const s = new Container();
         const bg = background(0x001018, 0x004060);
         const player = label('PLAYER ' + state.player, 0.05, '#80c0ff');
         player.position.set(W / 2, H * 0.2);
         const score = label('0', 0.2);
         score.position.set(W / 2, H * 0.5);
         const ball = label('BALL ' + state.ball, 0.05, '#80c0ff');
         ball.position.set(W / 2, H * 0.82);
         s.addChild(bg, player, score, ball);
         s.update = (dt) => {
            bg.plasma.time += dt * 0.5;
            score.text = Math.floor(state.shown).toLocaleString('en-US');
         };
         s.onScore = (gained) => gsap.fromTo(score.scale, { x: gained >= 1000000 ? 1.5 : 1.15, y: gained >= 1000000 ? 1.5 : 1.15 }, { x: 1, y: 1, duration: 0.4, ease: 'back.out(3)' });
         return s;
      },

      jackpot() {
         const s = new Container();
         const backdrop = new Graphics().rect(0, 0, W, H).fill({ color: 0x100800, alpha: 0.94 });
         const flash = new Graphics().rect(0, 0, W, H).fill({ color: 0xffffff });
         const text = label('JACKPOT', 0.26, '#ffdd00');
         text.position.set(W / 2, H / 2);
         const value = label('SPINNER  +5,000', 0.1, '#ffffff');
         value.position.set(W / 2, H * 0.75);
         const sparks = new Container();
         for (let i = 0; i < 80; i++) {
            const p = new Graphics().circle(0, 0, 3 + Math.random() * 5).fill({ color: [0xffdd00, 0xff6040, 0xffffff][i % 3] });
            p.position.set(W / 2, H / 2);
            sparks.addChild(p);
            const a = Math.random() * Math.PI * 2, d = H * (0.3 + Math.random() * 0.6);
            gsap.to(p, { x: W / 2 + Math.cos(a) * d * 1.6, y: H / 2 + Math.sin(a) * d, alpha: 0, duration: 1.2 + Math.random(), ease: 'power3.out' });
         }
         const burst = new Container();
         burst.addChild(backdrop, flash, sparks);
         const wave = new ShockwaveFilter({ center: { x: W / 2, y: H / 2 }, amplitude: 40, wavelength: 180, speed: 900, radius: W });
         burst.filters = [wave];
         burst.filterArea = app.screen;
         s.addChild(burst, text, value);
         gsap.to(flash, { alpha: 0, duration: 0.5 });
         gsap.from(text.scale, { x: 4, y: 4, duration: 0.6, ease: 'expo.out' });
         gsap.from(value, { alpha: 0, y: H, duration: 0.6, delay: 0.3, ease: 'back.out(2)' });
         s.update = (dt) => { wave.time += dt; };
         return s;
      },

      sling() {
         const s = new Container();
         const text = label('SLING!', 0.12, '#40e0ff');
         text.position.set(W / 2, H * 0.33);
         s.addChild(text);
         gsap.from(text.scale, { x: 0.2, y: 0.2, duration: 0.35, ease: 'back.out(3)' });
         return s;
      },

      game_over() {
         const s = new Container();
         const dim = new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.94 });
         const text = label('GAME OVER', 0.2, '#ff4040');
         text.position.set(W / 2, H * 0.42);
         const final = label(Math.floor(state.score).toLocaleString('en-US'), 0.09);
         final.position.set(W / 2, H * 0.65);
         s.addChild(dim, text, final);
         gsap.from(s, { alpha: 0, duration: 0.4 });
         gsap.from(text, { y: -H * 0.3, duration: 0.8, ease: 'bounce.out' });
         return s;
      },
   };

   const stack = [];
   let booting = true;
   const deferred = [];

   const killTweens = (node) => {
      gsap.killTweensOf(node);
      if (node.scale) gsap.killTweensOf(node.scale);
      for (const child of node.children ?? []) killTweens(child);
   };

   const removeSlide = (entry) => {
      const i = stack.indexOf(entry);
      if (i < 0) return;
      stack.splice(i, 1);
      gsap.to(entry.view, { alpha: 0, duration: 0.25, onComplete: () => { entry.view.tl?.kill(); killTweens(entry.view); entry.view.destroy({ children: true }); } });
      if (entry.expired) send('trigger', { name: entry.name + '_slide_done' });
   };

   const playSlide = (name, expire) => {
      if (booting && name !== 'boot') return deferred.push([name, expire]);
      const build = slides[name];
      if (!build) return console.warn('unknown slide ' + name);
      if (!expire) for (const e of [...stack]) removeSlide(e);
      const entry = { name, view: build() };
      mini?.[name]?.();
      app.stage.addChild(entry.view);
      stack.push(entry);
      if (expire > 0) setTimeout(() => { entry.expired = true; removeSlide(entry); }, expire * 1000);
      if (name === 'attract' && state.inGame) {
         state.inGame = false;
         playSlide('game_over', 4);
         sounds.play('game_over');
      }
   };

   app.ticker.add((ticker) => {
      const dt = ticker.deltaMS / 1000;
      for (const e of stack) e.view.update?.(dt);
      mini?.update(dt, state);
   });

   const triggers = {
      slides_play: ({ settings }) => {
         for (const [name, s] of Object.entries(settings ?? {})) {
            if (s.action === 'remove') stack.filter((e) => e.name === name).forEach(removeSlide);
            else playSlide(name, Number(s.expire) || 0);
         }
      },
      sounds_play: ({ settings }) => {
         for (const [name, s] of Object.entries(settings ?? {})) if (s.action !== 'stop') sounds.play(name);
      },
   };

   const finishBoot = async (since) => {
      const wait = Math.max(3500 - (performance.now() - since), 1200);
      await new Promise((r) => setTimeout(r, wait));
      booting = false;
      sounds.play('boot');
      if (!deferred.some(([, expire]) => !expire)) deferred.unshift(['attract', 0]);
      for (const [name, expire] of deferred.splice(0)) playSlide(name, expire);
   };

   const sayHello = () => {
      send('hello', { version: '1.1', controller_name: 'Whitewood media controller', controller_version: '1.0' });
      send('monitor_start', { category: 'player_vars' });
      send('monitor_start', { category: 'core_events' });
   };
   const logicReady = (name) => {
      if (!booting) return;
      bootScreen.check('logic', 'Game logic: ' + name);
      if (!logicSeen) finishBoot(bootStarted);
      logicSeen = true;
   };
   let logicSeen = false;

   const handlers = {
      hello: ({ controller_name }) => {
         sayHello();
         logicReady(controller_name || 'connected');
      },
      reset: () => {
         send('reset_complete');
         logicReady('connected');
      },
      player_added: ({ player_num }) => { state.player = player_num; state.score = state.shown = state.spins = 0; state.inGame = true; },
      ball_start: ({ ball }) => { state.ball = ball; },
      player_variable: ({ name, value }) => {
         if (name === 'spins') state.spins = value;
         if (name !== 'score') return;
         const gained = value - state.score;
         state.score = value;
         gsap.to(state, { shown: value, duration: 0.6, ease: 'power2.out' });
         for (const e of stack) e.view.onScore?.(gained);
      },
      trigger: (params) => triggers[params.name]?.(params),
   };

   const bootStarted = performance.now();
   playSlide('boot', 0);
   const bootScreen = stack.at(-1).view;
   bootScreen.check('screens', 'Screens: ' + (jsrt.screens.map((s) => `${s.name} ${s.width}x${s.height}`).join(', ') || `${W}x${H}`));
   bootScreen.check('sound', 'Sound', false);
   await sounds.load('jackpot', 'media/jackpot.m4a', 'voice');
   await sounds.load('spinner', 'media/spinner.wav', 'sfx');
   await sounds.load('sling', 'media/sling.m4a', 'voice');
   bootScreen.check('sound', 'Sound: music, effects and voice buses, limiter, 3 files');
   bootScreen.check('video', 'Video', false);
   const videoElement = document.createElement('video');
   Object.assign(videoElement, { src: 'media/attract.mp4', muted: true, loop: true, playsInline: true });
   await videoElement.play();
   const videoSource = new VideoSource({ resource: videoElement, autoPlay: true, loop: true, muted: true, playsinline: true });
   await videoSource.load();
   attractVideo = new Texture({ source: videoSource });
   bootScreen.check('video', 'Video: attract.mp4');
   bootScreen.check('logic', 'Game logic: waiting for the table or MPF', false);

   receive = (data) => {
      if (data === 'connect') {
         sayHello();
         return logicReady('VPX table');
      }
      if (!data.startsWith('bcp:')) return;
      const { command, params } = parseBcp(data.slice(4));
      try { handlers[command]?.(params); } catch (err) { console.error(err); }
   };
   early.splice(0).forEach(receive);
})().catch((e) => console.error(e));

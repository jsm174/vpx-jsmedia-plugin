import { Application, Container, Graphics, Text } from 'pixi.js';
import gsap from 'gsap';
import { Effects } from './effects.js';

const PALETTES = [[0x301040, 0x802060], [0x102040, 0x2060a0], [0x103020, 0x208060], [0x402010, 0xa06020]];

(async () => {
   const app = new Application();
   await app.init({ resizeTo: window, preference: 'webgpu', background: 0x000000, antialias: true });
   document.body.appendChild(app.canvas);
   const W = app.screen.width, H = app.screen.height;

   const world = new Container();
   app.stage.addChild(world);
   const backdrop = new Container();
   world.addChild(backdrop);

   const bezel = new Graphics().rect(0, 0, W, H).stroke({ color: 0xc0c0c0, width: 10, alignment: 1 }).rect(12, 12, W - 24, H - 24).stroke({ color: 0x404040, width: 2, alignment: 1 });
   world.addChild(bezel);
   const layer = new Container();
   world.addChild(layer);

   let coverIndex = 0;
   let cover = null;
   const nextCover = () => {
      const [a, b] = PALETTES[coverIndex++ % PALETTES.length];
      const s = new Graphics().rect(-W, -H, W * 2, H * 2).fill({ color: a });
      for (let i = 0; i < 16; i++) {
         const a0 = (i / 16) * Math.PI * 2, a1 = a0 + Math.PI / 16;
         s.moveTo(0, 0).lineTo(Math.cos(a0) * W, Math.sin(a0) * W).lineTo(Math.cos(a1) * W, Math.sin(a1) * W).closePath();
      }
      s.fill({ color: b, alpha: 0.7 });
      s.position.set(W / 2, H / 2);
      const base = 1;
      s.alpha = 0;
      gsap.to(s, { rotation: 0.6, duration: 26, ease: 'none' });
      backdrop.addChild(s);
      gsap.to(s, { alpha: 1, duration: 1 });
      gsap.to(s.scale, { x: base * 1.15, y: base * 1.15, duration: 26, ease: 'none' });
      if (cover) {
         const old = cover;
         gsap.to(old, { alpha: 0, duration: 1, onComplete: () => old.destroy() });
      }
      cover = s;
   };

   const fx = new Effects(app, layer);
   const scoreBox = new Container();
   scoreBox.position.set(W / 2, H * 0.86);
   world.addChild(scoreBox);
   const score = new Text({ text: '0', style: { fontFamily: 'Arial', fontWeight: 'bold', fontSize: Math.round(H * 0.09), fill: '#ffffff', stroke: { color: 0x000000, width: 6 }, dropShadow: { color: '#ff2222', blur: 12, distance: 0, alpha: 0.9 }, padding: 24 } });
   score.anchor.set(0.5);
   scoreBox.addChild(score);
   let points = 0;
   const add = (n, anim) => {
      points += n;
      score.text = points.toLocaleString('en-US');
      fx.scoreAnimation(scoreBox, anim);
      fx.particleBurst(scoreBox.x, scoreBox.y, { count: 24, color: anim === 'boom' ? '#ff3333' : '#ffeb3b', size: 12, duration: 900 });
   };

   const show = () => {
      nextCover();
      const tl = gsap.timeline({ onComplete: show });
      tl.call(() => fx.announce('MULTIBALL!', { color: '#ffffff', animation: 'zoomIn' }), [], 0.3);
      ['pop', 'twist', 'warp', 'glitch', 'tilt', 'boom'].forEach((a, i) => tl.call(() => { add(250000 * (i + 1), a); jsrt.postMessage('score ' + a); }, [], 2.6 + i * 0.7));
      tl.call(() => fx.explosion('10,000,000', { color: '#ffff00' }), [], 7);
      tl.call(() => fx.flash(world), [], 7.5);
      [0, 0.7, 1.4].forEach((d, i) => tl.call(() => fx.randomAnnounce(['JACKPOT', 'COMBO', 'SHOT!'][i]), [], 8.6 + d));
      tl.call(() => fx.multiballScroll('MULTIBALL'), [], 11.2);
      tl.call(() => fx.superJackpot('SUPER JACKPOT'), [], 14);
      tl.call(() => fx.hurryUpText('HURRY UP', { duration: 6000 }), [], 18);
      tl.call(() => { fx.shake(world, { duration: 600, amount: 14 }); fx.flash(world, { duration: 300 }); }, [], 24.2);
      tl.call(() => fx.announce('WIZARD MODE', { color: '#ff3333', animation: 'swirlIn', duration: 2200 }), [], 24.6);
      tl.call(() => fx.announce('BLAST', { color: '#60c0ff', animation: 'blast', duration: 700 }), [], 27.2);
      tl.to({}, { duration: 0.6 }, 27.9);
   };
   show();

   jsrt.addEventListener('message', (e) => {
      const [cmd, ...rest] = String(e.data).split(' ');
      const text = rest.join(' ') || cmd.toUpperCase();
      if (typeof fx[cmd] === 'function') cmd === 'scoreAnimation' ? add(1000, rest[0]) : fx[cmd](text);
   });
})().catch((e) => console.error(e));

import { Application, Container, Graphics, Text } from 'pixi.js';
import { GlitchFilter, PixelateFilter, RGBSplitFilter } from 'pixi-filters';
import gsap from 'gsap';

(async () => {
   const app = new Application();
   await app.init({ resizeTo: window, preference: 'webgpu', background: 0x07070b, antialias: true });
   document.body.appendChild(app.canvas);
   console.log('renderer', app.renderer.name, app.renderer.width, app.renderer.height);

   const W = app.screen.width, H = app.screen.height;
   const stage = new Container();
   app.stage.addChild(stage);

   const rays = new Graphics();
   for (let i = 0; i < 24; i++) {
      const a0 = (i / 24) * Math.PI * 2, a1 = a0 + Math.PI / 48;
      rays.moveTo(0, 0).lineTo(Math.cos(a0) * 2000, Math.sin(a0) * 2000).lineTo(Math.cos(a1) * 2000, Math.sin(a1) * 2000).closePath();
   }
   rays.fill({ color: 0x2a2a60, alpha: 0.6 });
   rays.position.set(W / 2, H / 2);
   stage.addChild(rays);
   gsap.to(rays, { rotation: Math.PI * 2, duration: 20, repeat: -1, ease: 'none' });

   const logo = new Graphics().star(0, 0, 5, H * 0.16, H * 0.07).fill({ color: 0xffd040 }).stroke({ color: 0xff2040, width: 6 });
   logo.position.set(W / 2, H * 0.32);
   stage.addChild(logo);
   gsap.fromTo(logo.scale, { x: 0, y: 0 }, { x: 1, y: 1, duration: 1.2, ease: 'back.out(2)' });
   gsap.to(logo, { rotation: Math.PI * 2, duration: 8, repeat: -1, ease: 'none' });

   const title = new Text({ text: 'MULTIBALL', style: { fontFamily: 'Arial', fontWeight: 'bold', fontSize: Math.round(H * 0.16), fill: 0xffffff, stroke: { color: 0xff2040, width: 6 },
      dropShadow: { color: 0x000000, blur: 8, distance: 6, alpha: 0.8 } } });
   title.anchor.set(0.5);
   title.position.set(W / 2, H * 0.68);
   stage.addChild(title);
   gsap.timeline({ repeat: -1, repeatDelay: 0.5 })
      .fromTo(title.scale, { x: 3, y: 3 }, { x: 1, y: 1, duration: 0.5, ease: 'expo.out' })
      .fromTo(title, { alpha: 0 }, { alpha: 1, duration: 0.3 }, 0)
      .to(title.scale, { x: 1.08, y: 1.08, yoyo: true, repeat: 3, duration: 0.15 });

   const score = new Text({ text: '0', style: { fontFamily: 'Arial', fontWeight: 'bold', fontSize: Math.round(H * 0.08), fill: { fill: 0xffd040 }, letterSpacing: 4 } });
   score.anchor.set(0.5);
   score.position.set(W / 2, H * 0.88);
   stage.addChild(score);
   const tally = { v: 0 };
   gsap.to(tally, { v: 10000000, duration: 4, ease: 'power2.out', repeat: -1, repeatDelay: 1, onUpdate: () => { score.text = Math.floor(tally.v).toLocaleString('en-US'); } });

   const particles = new Container();
   stage.addChild(particles);
   for (let i = 0; i < 300; i++) {
      const p = new Graphics().circle(0, 0, 2 + Math.random() * 4).fill({ color: [0xff4060, 0xffd040, 0x60c0ff][i % 3] });
      p.position.set(W / 2, H / 2);
      particles.addChild(p);
      const a = Math.random() * Math.PI * 2, d = 200 + Math.random() * W * 0.5;
      gsap.to(p, { x: W / 2 + Math.cos(a) * d, y: H / 2 + Math.sin(a) * d, alpha: 0, duration: 1 + Math.random() * 1.5, repeat: -1, delay: Math.random() * 2, ease: 'power3.out' });
   }

   const glitch = new GlitchFilter({ slices: 8, offset: 30, fillMode: 2 });
   const split = new RGBSplitFilter({ red: { x: -6, y: 0 }, green: { x: 0, y: 4 }, blue: { x: 6, y: 0 } });
   const pixelate = new PixelateFilter(8);
   stage.filters = [split];
   let mode = 0;
   setInterval(() => {
      mode = (mode + 1) % 4;
      stage.filters = [[split], [glitch, split], [pixelate], []][mode];
      glitch.refresh();
      jsrt.postMessage('filters ' + mode);
   }, 1500);

   let frames = 0, last = performance.now();
   app.ticker.add(() => {
      if (++frames % 120 === 0) {
         const now = performance.now();
         console.log('fps(sim)', (120000 / (now - last)).toFixed(1), 'jsrt.now', jsrt.now().toFixed(0));
         last = now;
      }
   });
})();

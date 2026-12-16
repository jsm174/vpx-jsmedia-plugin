import { Application, Container, Graphics, Text } from 'pixi.js';
import gsap from 'gsap';

export async function createMini({ name, width: W, height: H }) {
   const app = new Application();
   await app.init({ width: W, height: H, preference: 'webgpu', background: 0x05060a, antialias: true });
   jsrt.setScreen(app.canvas, name);

   const text = (size, fill) => {
      const t = new Text({ text: '', style: { fontFamily: 'Arial', fontWeight: 'bold', fontSize: Math.round(W * size), fill, align: 'center', padding: 12 } });
      t.anchor.set(0.5);
      return t;
   };
   const frame = new Graphics().roundRect(6, 6, W - 12, H - 12, 22).stroke({ color: 0xffb020, width: 6 });
   const flash = new Graphics().rect(0, 0, W, H).fill({ color: 0xffffff });
   flash.alpha = 0;

   const idle = new Container();
   const blade = new Graphics().roundRect(-W * 0.3, -W * 0.07, W * 0.6, W * 0.14, 10).fill({ color: 0xc8ccd8 }).stroke({ color: 0x606878, width: 4 });
   blade.position.set(W / 2, H * 0.42);
   const axle = new Graphics().circle(0, 0, W * 0.035).fill({ color: 0x404858 });
   axle.position.copyFrom(blade.position);
   const title = text(0.13, '#ffd040');
   title.position.set(W / 2, H * 0.14);
   const prompt = text(0.09, '#ffffff');
   prompt.position.set(W / 2, H * 0.72);
   idle.addChild(blade, axle, title, prompt);

   const play = new Container();
   const ball = text(0.08, '#80c0ff');
   ball.position.set(W / 2, H * 0.1);
   const ring = new Graphics();
   ring.position.set(W / 2, H * 0.43);
   const count = text(0.26, '#ffffff');
   count.position.set(W / 2, H * 0.41);
   const of = text(0.07, '#9aa6c8');
   of.position.set(W / 2, H * 0.53);
   const caption = text(0.065, '#ffd040');
   caption.text = 'SPINS TO\nJACKPOT';
   caption.position.set(W / 2, H * 0.74);
   const score = text(0.085, '#ffffff');
   score.position.set(W / 2, H * 0.9);
   play.addChild(ball, ring, count, of, caption, score);

   const banner = text(0.17, '#ffdd00');
   banner.position.set(W / 2, H / 2);
   banner.visible = false;

   app.stage.addChild(flash, idle, play, banner, frame);

   const shown = { fill: 0 };
   let spin = null;
   let lastSpins = 0;
   const drawRing = () => {
      const r = W * 0.34;
      ring.clear().circle(0, 0, r).stroke({ color: 0x1c2234, width: 26 });
      if (shown.fill > 0) ring.moveTo(0, -r).arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, shown.fill)).stroke({ color: 0xffb020, width: 26, cap: 'round' });
   };
   drawRing();

   const showIdle = (head, foot) => {
      idle.visible = true;
      play.visible = false;
      title.text = head;
      prompt.text = foot;
      spin?.kill();
      spin = gsap.to(blade, { rotation: Math.PI * 2, duration: 1.6, ease: 'none', repeat: -1 });
      gsap.killTweensOf(prompt);
      prompt.alpha = 1;
      gsap.to(prompt, { alpha: 0.25, duration: 0.5, yoyo: true, repeat: -1 });
   };
   let hidden = null;
   const showBanner = (label, tint, seconds) => {
      hidden?.kill();
      banner.text = label;
      banner.visible = true;
      const layers = [idle, play].filter((c) => c.visible);
      layers.forEach((c) => { c.alpha = 0; });
      flash.tint = tint;
      gsap.fromTo(flash, { alpha: 1 }, { alpha: 0, duration: 0.8, ease: 'power2.out' });
      gsap.fromTo(banner.scale, { x: 2.5, y: 2.5 }, { x: 1, y: 1, duration: 0.5, ease: 'back.out(2)' });
      hidden = gsap.delayedCall(seconds, () => {
         banner.visible = false;
         layers.forEach((c) => gsap.to(c, { alpha: 1, duration: 0.3 }));
      });
   };

   return {
      boot() { showIdle('WHITE\nWOOD', 'STARTING'); },
      attract() { showIdle('WHITE\nWOOD', 'PRESS\nSTART'); },
      game() {
         spin?.kill();
         idle.visible = false;
         play.visible = true;
      },
      jackpot() { showBanner('JACK\nPOT', 0xffd040, 2.5); },
      game_over() { showBanner('GAME\nOVER', 0xff4040, 3.5); },
      update(dt, state) {
         ball.text = 'BALL ' + state.ball;
         score.text = Math.floor(state.shown).toLocaleString('en-US');
         count.text = String(state.spins);
         of.text = 'OF ' + state.goal;
         if (state.spins !== lastSpins) {
            gsap.to(shown, { fill: state.spins / state.goal, duration: 0.3, ease: 'power2.out', onUpdate: drawRing });
            if (state.spins > lastSpins) gsap.fromTo(count.scale, { x: 1.25, y: 1.25 }, { x: 1, y: 1, duration: 0.3, ease: 'back.out(3)' });
            lastSpins = state.spins;
         }
      },
   };
}

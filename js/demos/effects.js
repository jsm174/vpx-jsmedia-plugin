import { BlurFilter, ColorMatrixFilter, Container, Graphics, Text } from 'pixi.js';
import { GlowFilter, RGBSplitFilter } from 'pixi-filters';
import gsap from 'gsap';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const DEG = Math.PI / 180;

export class Effects {
   constructor(app, layer, fontFamily = 'Arial') {
      this.app = app;
      this.layer = layer;
      this.font = fontFamily;
   }

   get w() { return this.app.screen.width; }
   get h() { return this.app.screen.height; }

   label(text, { size = 0.12, color = '#ffffff', stroke = 6, glow = null, glowBlur = 24 } = {}) {
      const px = Math.round(size < 2 ? this.h * size : size);
      const t = new Text({
         text,
         style: {
            fontFamily: this.font, fontSize: px, fill: color, align: 'center',
            stroke: stroke ? { color: 0x000000, width: stroke, join: 'round' } : undefined,
            dropShadow: glow ? { color: glow, blur: glowBlur, distance: 0, alpha: 1 } : undefined,
            padding: glow ? glowBlur * 2 : 8,
         },
      });
      t.anchor.set(0.5);
      const c = new Container();
      c.addChild(t);
      c.text = t;
      return c;
   }

   center(node, dx = 0, dy = 0) {
      node.position.set(this.w / 2 + dx, this.h / 2 + dy);
      this.layer.addChild(node);
      return node;
   }

   done(node, cb) {
      gsap.killTweensOf(node);
      gsap.killTweensOf(node.scale);
      node.destroy({ children: true });
      cb?.();
   }

   explosion(text, { size = 0.3, color = '#ffff00', duration = 1000, onComplete } = {}) {
      const n = this.center(this.label(text, { size, color, glow: color, glowBlur: 40, stroke: 8 }));
      const glow = new GlowFilter({ color, outerStrength: 2, distance: 24, quality: 0.2 });
      n.filters = [glow];
      n.scale.set(0.5);
      const d = duration / 1000;
      gsap.timeline({ onComplete: () => this.done(n, onComplete) })
         .to(n.scale, { x: 2, y: 2, duration: d / 2, ease: 'power2.out' }, 0)
         .to(n, { rotation: Math.PI * 2, duration: d / 2, ease: 'power2.out' }, 0)
         .to(glow, { outerStrength: 6, duration: d / 2 }, 0)
         .to(n.scale, { x: 3, y: 3, duration: d / 2, ease: 'power2.in' }, d / 2)
         .to(n, { alpha: 0, duration: d / 2, ease: 'power2.in' }, d / 2);
      return n;
   }

   flash(target, { duration = 420 } = {}) {
      const cm = new ColorMatrixFilter();
      const prev = target.filters ? [...target.filters] : [];
      target.filters = [...prev, cm];
      const s = { b: 1 };
      gsap.to(s, {
         b: 2.4, duration: duration / 2000, yoyo: true, repeat: 1, ease: 'sine.inOut',
         onUpdate: () => cm.brightness(s.b, false),
         onComplete: () => { target.filters = prev; cm.destroy(); },
      });
   }

   shake(target, { duration = 500, amount = 10 } = {}) {
      const ox = target.x, oy = target.y;
      const steps = Math.max(2, Math.round(duration / 50));
      const tl = gsap.timeline({ onComplete: () => target.position.set(ox, oy) });
      for (let i = 0; i < steps; i++) tl.to(target, { x: ox + (Math.random() * 2 - 1) * amount, y: oy + (Math.random() * 2 - 1) * amount, duration: 0.05, ease: 'none' });
      return tl;
   }

   entry(n, kind, d) {
      const tl = gsap.timeline();
      if (kind === 'swirlIn') {
         tl.fromTo(n, { rotation: -Math.PI, alpha: 0 }, { rotation: 0, duration: d, ease: 'power2.out' }, 0)
            .to(n, { alpha: 1, duration: d * 0.7 }, 0)
            .fromTo(n.scale, { x: 0.2, y: 0.2 }, { x: 1, y: 1, duration: d, ease: 'power2.out' }, 0);
      } else {
         tl.fromTo(n.scale, { x: 0.4, y: 0.4 }, { x: 1.2, y: 1.2, duration: d * 0.6, ease: 'power2.out' }, 0)
            .fromTo(n, { rotation: -8 * DEG }, { rotation: 3 * DEG, duration: d * 0.6, ease: 'power2.out' }, 0)
            .to(n.scale, { x: 1, y: 1, duration: d * 0.4, ease: 'power1.out' }, d * 0.6)
            .to(n, { rotation: 0, duration: d * 0.4 }, d * 0.6);
      }
      return tl;
   }

   exit(n, kind, d, onComplete) {
      const tl = gsap.timeline({ onComplete: () => this.done(n, onComplete) });
      if (kind === 'blast') {
         const blur = new BlurFilter({ strength: 0, quality: 3 });
         n.filters = [...(n.filters ?? []), blur];
         tl.to(n.scale, { x: 2, y: 2, duration: d, ease: 'power2.in' }, 0).to(n, { alpha: 0, duration: d }, 0).to(blur, { strength: 12, duration: d }, 0);
      } else {
         tl.to(n, { alpha: 0, y: n.y - this.h * 0.2 * n.scale.y, duration: d, ease: 'power2.out' }, 0).to(n.scale, { x: 0.6, y: 0.6, duration: d, ease: 'power2.out' }, 0);
      }
      return tl;
   }

   announce(text, { size = 0.16, color = '#ffffff', animation = 'zoomIn', duration = 2000, onComplete } = {}) {
      const n = this.center(this.label(text, { size, color, glow: color === '#ffffff' ? '#88aaff' : color }));
      if (animation === 'blast') {
         this.exit(n, 'blast', duration / 1000, onComplete);
         return n;
      }
      this.entry(n, animation, 0.8);
      gsap.delayedCall((duration - 600) / 1000, () => this.exit(n, 'zoomOut', 0.6, onComplete));
      return n;
   }

   scoreAnimation(target, type = 'pop') {
      gsap.killTweensOf(target.scale);
      gsap.killTweensOf(target.skew);
      gsap.killTweensOf(target);
      target.scale.set(1);
      target.rotation = 0;
      target.skew.set(0, 0);
      const baseX = target.x;
      const cm = new ColorMatrixFilter();
      const glow = new GlowFilter({ color: 0xff0000, outerStrength: 0, distance: 30, quality: 0.2 });
      const prev = target.filters ? [...target.filters] : [];
      const bright = { b: 1 };
      const tl = gsap.timeline({ onComplete: () => { target.filters = prev; cm.destroy(); glow.destroy(); target.x = baseX; } });
      const setBright = () => cm.brightness(bright.b, false);
      switch (type) {
         case 'twist':
            tl.to(target, { rotation: 14 * DEG, duration: 0.2, ease: 'power2.out' }).to(target.scale, { x: 1.18, y: 1.18, duration: 0.2 }, 0)
               .to(target, { rotation: -8 * DEG, duration: 0.175 }).to(target.scale, { x: 0.98, y: 0.98, duration: 0.175 }, '<')
               .to(target, { rotation: 0, duration: 0.125 }).to(target.scale, { x: 1, y: 1, duration: 0.125 }, '<');
            break;
         case 'warp':
            target.filters = [...prev, cm];
            tl.to(target.skew, { x: -12 * DEG, duration: 0.2, ease: 'power2.out' }).to(target.scale, { x: 1.12, y: 1.12, duration: 0.2 }, 0)
               .to(bright, { b: 1.45, duration: 0.2, onUpdate: setBright }, 0)
               .to(target.skew, { x: 0, duration: 0.3 }).to(target.scale, { x: 1, y: 1, duration: 0.3 }, '<').to(bright, { b: 1, duration: 0.3, onUpdate: setBright }, '<');
            break;
         case 'glitch':
            for (const dx of [4, -5, 4, -3, 0]) tl.to(target, { x: baseX + dx, duration: 0.1, ease: 'steps(1)' });
            break;
         case 'tilt':
            tl.to(target.scale, { y: Math.cos(16 * DEG) * 1.08, x: 1.08, duration: 0.25, ease: 'sine.out' }).to(target.skew, { x: 4 * DEG, duration: 0.25 }, 0)
               .to(target.scale, { x: 1, y: 1, duration: 0.25, ease: 'sine.in' }).to(target.skew, { x: 0, duration: 0.25 }, '<');
            break;
         case 'boom':
            target.filters = [...prev, glow];
            tl.to(target.scale, { x: 1.45, y: 1.45, duration: 0.175, ease: 'power2.out' }).to(target, { rotation: 8 * DEG, duration: 0.175 }, 0).to(glow, { outerStrength: 4, duration: 0.175 }, 0)
               .to(target.scale, { x: 0.92, y: 0.92, duration: 0.15 }).to(target, { rotation: -4 * DEG, duration: 0.15 }, '<').to(glow, { outerStrength: 2, duration: 0.15 }, '<')
               .to(target.scale, { x: 1, y: 1, duration: 0.175 }).to(target, { rotation: 0, duration: 0.175 }, '<').to(glow, { outerStrength: 0, duration: 0.175 }, '<');
            break;
         default:
            target.filters = [...prev, cm];
            tl.to(target.scale, { x: 1.32, y: 1.32, duration: 0.225, ease: 'power2.out' }).to(bright, { b: 1.3, duration: 0.225, onUpdate: setBright }, 0)
               .to(target.scale, { x: 1, y: 1, duration: 0.275 }).to(bright, { b: 1, duration: 0.275, onUpdate: setBright }, '<');
      }
      return tl;
   }

   particleBurst(x, y, { count = 20, color = '#ffff00', size = 10, duration = 1000 } = {}) {
      const g = new Container();
      this.layer.addChild(g);
      for (let i = 0; i < count; i++) {
         const p = new Graphics().circle(0, 0, size / 2).fill({ color });
         p.position.set(x, y);
         g.addChild(p);
         const a = (Math.PI * 2 * i) / count;
         const v = (200 + Math.random() * 100) * (duration / 1000);
         gsap.to(p, { x: x + Math.cos(a) * v, y: y + Math.sin(a) * v, alpha: 0, duration: duration / 1000, ease: 'none' });
      }
      gsap.delayedCall(duration / 1000, () => g.destroy({ children: true }));
      return g;
   }

   textScroll(text, { size = 0.12, color = '#ffffff', duration = 3000, y = 0.5, onComplete } = {}) {
      const n = this.label(text, { size, color, glow: color });
      n.position.set(-this.w * 0.2, this.h * y);
      n.alpha = 0;
      this.layer.addChild(n);
      const d = duration / 1000;
      gsap.timeline({ onComplete: () => this.done(n, onComplete) })
         .to(n, { x: this.w * 1.2, duration: d, ease: 'none' }, 0)
         .to(n, { alpha: 1, duration: d * 0.1 }, 0)
         .to(n, { alpha: 0, duration: d * 0.1 }, d * 0.9);
      return n;
   }

   multiballScroll(text, { color = '#ff8800', duration = 3000, onComplete } = {}) {
      return this.textScroll(text, { size: 0.2, color, duration, onComplete });
   }

   superJackpot(text, { color = '#ffd700', duration = 3500, onComplete } = {}) {
      const n = this.center(this.label(text, { size: 0.18, color, glow: color, glowBlur: 30, stroke: 8 }));
      const glow = new GlowFilter({ color, outerStrength: 3, distance: 28, quality: 0.2 });
      n.filters = [glow];
      const d = duration / 1000;
      gsap.timeline({ onComplete: () => this.done(n, onComplete) })
         .fromTo(n.scale, { x: 0.2, y: 0.2 }, { x: 1.3, y: 1.3, duration: d * 0.3, ease: 'expo.out' }, 0)
         .fromTo(n, { alpha: 0 }, { alpha: 1, duration: d * 0.3 }, 0)
         .to(n.scale, { x: 1.1, y: 1.1, duration: d * 0.3, ease: 'sine.inOut' })
         .to(glow, { outerStrength: 6, duration: d * 0.15, yoyo: true, repeat: 1 }, d * 0.3)
         .to(n.scale, { x: 1.6, y: 1.6, duration: d * 0.4, ease: 'power2.in' })
         .to(n, { alpha: 0, duration: d * 0.4, ease: 'power2.in' }, '<');
      return n;
   }

   randomAnnounce(text, { colors = ['#ffeb3b', '#ffffff', '#ff3333'], minSize = 0.08, maxSize = 0.14, onComplete } = {}) {
      const color = pick(colors);
      const size = Math.max(36, Math.floor(Math.min(this.w, 1920) * (minSize + Math.random() * (maxSize - minSize))));
      const n = this.center(this.label(text, { size, color, glow: color, glowBlur: 20, stroke: 6 }), (Math.random() * 0.4 - 0.2) * this.w, (Math.random() * 0.2 - 0.1) * this.h);
      this.entry(n, pick(['zoomIn', 'swirlIn']), 0.38);
      const stay = pick(['neon', 'chroma']);
      if (stay === 'chroma') {
         const split = new RGBSplitFilter({ red: { x: 0, y: 0 }, green: { x: 0, y: 0 }, blue: { x: 0, y: 0 } });
         n.filters = [split];
         const s = { k: 0 };
         gsap.to(s, { k: 1, duration: 0.6, yoyo: true, repeat: 1, delay: 0.18, ease: 'sine.inOut', onUpdate: () => { split.red = { x: 4 * s.k, y: 0 }; split.blue = { x: -4 * s.k, y: 0 }; } });
      } else {
         const glow = new GlowFilter({ color, outerStrength: 0, distance: 24, quality: 0.2 });
         n.filters = [glow];
         gsap.to(glow, { outerStrength: 4, duration: 0.48, yoyo: true, repeat: 1, delay: 0.18, ease: 'sine.inOut' });
      }
      if (Math.random() < 0.5) {
         const t = n.text;
         gsap.to(t, { keyframes: [{ x: 2, y: -3, duration: 0.27 }, { x: -2, y: 3, duration: 0.27 }, { x: 0, y: 0, duration: 0.36 }], delay: 0.12 });
      }
      gsap.delayedCall(0.9 + Math.random() * 0.8, () => this.exit(n, pick(['zoomOut', 'blast']), 0.52, onComplete));
      return n;
   }

   hurryUpText(text, { duration = 18000, color = '#ff0000', size = 0.2, onComplete } = {}) {
      const n = this.label(text, { size, color, glow: color, glowBlur: 24, stroke: 8 });
      n.position.set(-this.w * 0.6, this.h / 2);
      this.layer.addChild(n);
      const d = duration / 1000, half = d / 2;
      const shake = () => gsap.to(n.text, { keyframes: [{ x: -6, duration: 0.05 }, { x: 6, duration: 0.05 }], repeat: Math.floor((half - 1.5) / 0.1), ease: 'none' });
      gsap.timeline({ onComplete: () => this.done(n, onComplete) })
         .to(n, { x: this.w / 2, duration: 0.8, ease: 'back.out(1.6)' }, 0)
         .add(shake, 1)
         .to(n, { x: -this.w * 0.6, duration: 0.5, ease: 'power2.in' }, half - 0.5)
         .set(n, { x: this.w * 1.6 }, half)
         .to(n, { x: this.w / 2, duration: 0.8, ease: 'back.out(1.6)' }, half)
         .add(shake, half + 1)
         .to(n, { alpha: 0, duration: 0.3 }, d - 0.3);
      return n;
   }
}

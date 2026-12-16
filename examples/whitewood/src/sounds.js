export class Sounds {
   constructor() {
      this.ctx = new AudioContext();
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -1;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0;
      limiter.release.value = 0.1;
      limiter.connect(this.ctx.destination);
      this.buses = {};
      for (const [name, volume] of [['music', 0.5], ['sfx', 0.7], ['voice', 0.9]]) {
         const bus = this.ctx.createGain();
         bus.gain.value = volume;
         bus.connect(limiter);
         this.buses[name] = bus;
      }
      this.musicLevel = this.buses.music.gain.value;
      this.files = {};
   }

   async load(name, url, bus = 'sfx') {
      const data = await (await fetch(url)).arrayBuffer();
      this.files[name] = { buffer: await this.ctx.decodeAudioData(data), bus };
   }

   playFile({ buffer, bus }) {
      if (bus === 'voice') this.duck(buffer.duration);
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(this.buses[bus]);
      source.start();
   }

   duck(seconds, { level = 0.12, attack = 0.05, release = 0.4 } = {}) {
      const g = this.buses.music.gain, t = this.ctx.currentTime;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(this.musicLevel * level, t, attack / 3);
      g.setTargetAtTime(this.musicLevel, t + seconds, release / 3);
   }

   tone(bus, { freq, to = freq, type = 'sine', at = 0, length = 0.2, volume = 0.5 }) {
      const t = this.ctx.currentTime + at;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(to, t + length);
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(volume, t + 0.01);
      env.gain.exponentialRampToValueAtTime(0.001, t + length);
      osc.connect(env).connect(this.buses[bus]);
      osc.start(t);
      osc.stop(t + length);
   }

   music() {
      if (this.playing) return;
      this.playing = true;
      const notes = [110, 110, 165, 147, 110, 110, 196, 165];
      let step = 0;
      setInterval(() => {
         const f = notes[step++ % notes.length];
         this.tone('music', { freq: f, type: 'sawtooth', length: 0.22, volume: 0.35 });
         this.tone('music', { freq: f * 2, type: 'triangle', length: 0.12, volume: 0.2 });
      }, 250);
   }

   play(name) {
      if (this.files[name]) return this.playFile(this.files[name]);
      switch (name) {
      case 'music': return this.music();
      case 'boot': return [196, 262, 330, 392, 523, 784].forEach((f, i) => this.tone('sfx', { freq: f, type: 'triangle', at: i * 0.07, length: i === 5 ? 0.9 : 0.25, volume: 0.35 }));
      case 'start': return [262, 330, 392, 523].forEach((f, i) => this.tone('sfx', { freq: f, type: 'square', at: i * 0.09, length: 0.25, volume: 0.3 }));
      case 'game_over':
         this.duck(1.6);
         return [392, 330, 262, 196].forEach((f, i) => this.tone('voice', { freq: f, type: 'triangle', at: i * 0.25, length: 0.5, volume: 0.8 }));
      default: console.warn('unknown sound ' + name);
      }
   }
}

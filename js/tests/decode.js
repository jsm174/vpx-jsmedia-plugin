const makeWav = (seconds, rate = 44100) => {
   const frames = seconds * rate;
   const view = new DataView(new ArrayBuffer(44 + frames * 4));
   const str = (o, s) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
   str(0, 'RIFF'); view.setUint32(4, 36 + frames * 4, true); str(8, 'WAVEfmt ');
   view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true);
   view.setUint32(24, rate, true); view.setUint32(28, rate * 4, true); view.setUint16(32, 4, true); view.setUint16(34, 16, true);
   str(36, 'data'); view.setUint32(40, frames * 4, true);
   for (let i = 0; i < frames; i++) {
      const t = i / rate;
      view.setInt16(44 + i * 4, Math.sin(2 * Math.PI * 440 * t) * 12000, true);
      view.setInt16(46 + i * 4, Math.sin(2 * Math.PI * 660 * t) * 12000, true);
   }
   return view.buffer;
};

(async () => {
   const ctx = new AudioContext();
   const bytes = makeWav(10);
   const t0 = jsrt.now();
   const buf = await ctx.decodeAudioData(bytes);
   console.log('decoded', buf.duration.toFixed(2), 's', buf.numberOfChannels, 'ch in', (jsrt.now() - t0).toFixed(0), 'ms');
   const src = ctx.createBufferSource();
   src.buffer = buf;
   const g = ctx.createGain();
   g.gain.setValueAtTime(0, ctx.currentTime);
   g.gain.linearRampToValueAtTime(0.8, ctx.currentTime + 1);
   src.connect(g).connect(ctx.destination);
   src.start(ctx.currentTime + 0.5, 2);
   jsrt.postMessage('playing');
})().catch((e) => console.error(e));

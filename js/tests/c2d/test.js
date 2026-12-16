(async () => {
   const canvas = document.createElement('canvas');
   canvas.width = 800;
   canvas.height = 600;
   document.body.appendChild(canvas);
   if (globalThis.jsrt) jsrt.setScreen(canvas);
   const c = canvas.getContext('2d');
   c.fillStyle = '#222';
   c.fillRect(0, 0, 800, 600);
   const guide = (x, y, w, h) => { c.fillStyle = '#e33'; c.fillRect(x, y, w, h); };

   c.font = '28px Arial';
   ['top', 'middle', 'alphabetic', 'bottom'].forEach((b, i) => {
      const x = 20 + i * 195;
      guide(x, 50, 180, 1);
      c.textBaseline = b;
      c.fillStyle = '#fff';
      c.fillText('Hg ' + b, x, 50);
   });

   c.textBaseline = 'alphabetic';
   guide(400, 90, 1, 90);
   c.font = 'bold 26px Arial';
   ['left', 'center', 'right'].forEach((a, i) => {
      c.textAlign = a;
      c.fillStyle = '#9cf';
      c.fillText('align ' + a, 400, 115 + i * 28);
   });
   c.textAlign = 'left';

   c.font = 'bold italic 64px Arial';
   c.lineWidth = 8;
   c.lineJoin = 'round';
   c.strokeStyle = '#000';
   c.strokeText('MULTIBALL', 20, 250);
   c.fillStyle = '#ff3355';
   c.fillText('MULTIBALL', 20, 250);

   c.save();
   c.shadowColor = 'rgba(80,160,255,0.9)';
   c.shadowBlur = 16;
   c.fillStyle = '#fff';
   c.fillText('GLOW', 470, 250);
   c.restore();

   const g = c.createLinearGradient(0, 290, 0, 350);
   g.addColorStop(0, '#ffeb3b');
   g.addColorStop(1, '#ff5722');
   c.fillStyle = g;
   c.font = 'bold 56px Arial';
   c.fillText('JACKPOT 1,000,000', 20, 345);

   c.font = '30px Arial';
   c.fillStyle = '#ccc';
   c.letterSpacing = '6px';
   c.fillText('LETTER SPACING', 20, 410);
   c.letterSpacing = '0px';

   const words = ['Score', '12,345,678', 'Ball 1 of 3', 'WWWWiiii'];
   c.font = '24px Arial';
   words.forEach((w, i) => {
      const y = 460 + i * 34;
      const m = c.measureText(w);
      c.fillStyle = '#3a3';
      c.fillRect(20, y + 4, m.width, 4);
      c.fillStyle = '#eee';
      c.fillText(w, 20, y);
      c.fillText(m.width.toFixed(2), 260, y);
   });
   document.title = 'done';
})();

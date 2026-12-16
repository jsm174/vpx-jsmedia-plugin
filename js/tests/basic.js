(async () => {
   const canvas = document.createElement('canvas');
   canvas.width = innerWidth;
   canvas.height = innerHeight;
   const adapter = await navigator.gpu.requestAdapter();
   console.log('adapter', JSON.stringify(adapter.info), [...adapter.features].join(','));
   const device = await adapter.requestDevice();
   const ctx = canvas.getContext('webgpu');
   const format = navigator.gpu.getPreferredCanvasFormat();
   ctx.configure({ device, format, alphaMode: 'premultiplied' });

   const label = document.createElement('canvas');
   label.width = 512;
   label.height = 128;
   const c2 = label.getContext('2d');
   const g = c2.createLinearGradient(0, 0, 0, 128);
   g.addColorStop(0, '#ff0');
   g.addColorStop(1, '#f40');
   c2.font = 'bold 72px sans-serif';
   c2.textBaseline = 'middle';
   c2.textAlign = 'center';
   c2.shadowColor = 'rgba(0,0,0,0.8)';
   c2.shadowBlur = 8;
   c2.shadowOffsetX = 4;
   c2.shadowOffsetY = 4;
   c2.lineWidth = 8;
   c2.strokeStyle = '#000';
   c2.strokeText('JSRT 1234', 256, 64);
   c2.shadowColor = 'transparent';
   c2.fillStyle = g;
   c2.fillText('JSRT 1234', 256, 64);
   console.log('measure', JSON.stringify(c2.measureText('JSRT 1234')));

   const tex = device.createTexture({ size: [512, 128], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
   device.queue.copyExternalImageToTexture({ source: label }, { texture: tex, premultipliedAlpha: true }, [512, 128]);

   const module = device.createShaderModule({ code: `
      struct VSOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) color: vec3f };
      @group(0) @binding(0) var<uniform> time: vec4f;
      @group(0) @binding(1) var samp: sampler;
      @group(0) @binding(2) var img: texture_2d<f32>;
      @vertex fn vs(@builtin(vertex_index) i: u32) -> VSOut {
         var p = array<vec2f, 3>(vec2f(0.0, 0.7), vec2f(-0.7, -0.6), vec2f(0.7, -0.6));
         let a = time.x;
         let r = mat2x2f(cos(a), sin(a), -sin(a), cos(a));
         var o: VSOut;
         o.pos = vec4f(r * p[i] * vec2f(0.5625, 1.0), 0.0, 1.0);
         o.uv = p[i];
         o.color = vec3f(f32(i == 0u), f32(i == 1u), f32(i == 2u));
         return o;
      }
      @fragment fn fs(in: VSOut) -> @location(0) vec4f { return vec4f(in.color, 1.0); }
      @vertex fn vsq(@builtin(vertex_index) i: u32) -> VSOut {
         var p = array<vec2f, 4>(vec2f(-0.8, -0.4), vec2f(0.8, -0.4), vec2f(-0.8, -0.85), vec2f(0.8, -0.85));
         var o: VSOut;
         o.pos = vec4f(p[i], 0.0, 1.0);
         o.uv = vec2f(f32(i & 1u), f32(i >> 1u));
         o.color = vec3f(1.0);
         return o;
      }
      @fragment fn fsq(in: VSOut) -> @location(0) vec4f { return textureSample(img, samp, in.uv); }
   ` });
   const blend = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
   const tri = device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format }] } });
   const quad = device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'vsq' }, fragment: { module, entryPoint: 'fsq', targets: [{ format, blend }] }, primitive: { topology: 'triangle-strip' } });
   const ubo = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
   const triGroup = device.createBindGroup({ layout: tri.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubo } }] });
   const quadGroup = device.createBindGroup({ layout: quad.getBindGroupLayout(0), entries: [{ binding: 1, resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }) }, { binding: 2, resource: tex.createView() }] });

   let frames = 0;
   const frame = (t) => {
      device.queue.writeBuffer(ubo, 0, new Float32Array([t / 1000, 0, 0, 0]));
      const enc = device.createCommandEncoder();
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0.05, 0.05, 0.12, 1] }] });
      pass.setPipeline(tri);
      pass.setBindGroup(0, triGroup);
      pass.draw(3);
      pass.setPipeline(quad);
      pass.setBindGroup(0, quadGroup);
      pass.draw(4);
      pass.end();
      device.queue.submit([enc.finish()]);
      if (++frames === 60) jsrt.postMessage('60 frames');
      requestAnimationFrame(frame);
   };
   requestAnimationFrame(frame);
})();

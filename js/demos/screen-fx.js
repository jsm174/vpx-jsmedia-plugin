const WGSL_NOISE = /* wgsl */ `
fn mod289_3(x: vec3f) -> vec3f { return x - floor(x * (1.0 / 289.0)) * 289.0; }
fn mod289_4(x: vec4f) -> vec4f { return x - floor(x * (1.0 / 289.0)) * 289.0; }
fn permute(x: vec4f) -> vec4f { return mod289_4(((x * 34.0) + 1.0) * x); }
fn taylorInvSqrt(r: vec4f) -> vec4f { return 1.79284291400159 - 0.85373472095314 * r; }
fn snoise(v: vec3f) -> f32 {
  let C = vec2f(1.0 / 6.0, 1.0 / 3.0);
  let D = vec4f(0.0, 0.5, 1.0, 2.0);
  var i = floor(v + dot(v, C.yyy));
  let x0 = v - i + dot(i, C.xxx);
  let g = step(x0.yzx, x0.xyz);
  let l = 1.0 - g;
  let i1 = min(g.xyz, l.zxy);
  let i2 = max(g.xyz, l.zxy);
  let x1 = x0 - i1 + C.xxx;
  let x2 = x0 - i2 + C.yyy;
  let x3 = x0 - D.yyy;
  i = mod289_3(i);
  let p = permute(permute(permute(i.z + vec4f(0.0, i1.z, i2.z, 1.0)) + i.y + vec4f(0.0, i1.y, i2.y, 1.0)) + i.x + vec4f(0.0, i1.x, i2.x, 1.0));
  let n_ = 0.142857142857;
  let ns = n_ * D.wyz - D.xzx;
  let j = p - 49.0 * floor(p * ns.z * ns.z);
  let x_ = floor(j * ns.z);
  let y_ = floor(j - 7.0 * x_);
  let x = x_ * ns.x + ns.yyyy;
  let y = y_ * ns.x + ns.yyyy;
  let h = 1.0 - abs(x) - abs(y);
  let b0 = vec4f(x.xy, y.xy);
  let b1 = vec4f(x.zw, y.zw);
  let s0 = floor(b0) * 2.0 + 1.0;
  let s1 = floor(b1) * 2.0 + 1.0;
  let sh = -step(h, vec4f(0.0));
  let a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  let a1 = b1.xzyw + s1.xzyw * sh.zzww;
  var p0 = vec3f(a0.xy, h.x);
  var p1 = vec3f(a0.zw, h.y);
  var p2 = vec3f(a1.xy, h.z);
  var p3 = vec3f(a1.zw, h.w);
  let norm = taylorInvSqrt(vec4f(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  var m = max(0.6 - vec4f(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), vec4f(0.0));
  m = m * m;
  return 42.0 * dot(m * m, vec4f(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
fn hash(n0: u32) -> f32 {
  var n = n0 * 747796405u + 2891336453u;
  n = ((n >> ((n >> 28u) + 4u)) ^ n) * 277803737u;
  n = (n >> 22u) ^ n;
  return f32(n) / 4294967295.0;
}
`;

const SIM = /* wgsl */ `
struct U {
  time: f32, dt: f32, aspect: f32, pull: f32,
  turb: f32, clump: f32, swirl: f32, scale: f32,
  seed: f32, rays: f32, rayF: f32, coreSize: f32,
  coreH: f32, ring: f32, jitter: f32, count: f32,
  core: vec2f, pad: vec2f,
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> state: array<vec4f>;
${WGSL_NOISE}
fn field(p: vec2f) -> f32 {
  return snoise(vec3f(p * u.scale, u.time * 0.11)) + 0.5 * snoise(vec3f(p * u.scale * 2.3 + 7.1, u.time * 0.19));
}
fn rayN(a: f32) -> f32 { return snoise(vec3f(cos(a) * u.rayF, sin(a) * u.rayF, u.time * 0.15)); }
@compute @workgroup_size(256) fn init(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (f32(i) >= u.count) { return; }
  let life = 3.0 + hash(i * 4u + 1u) * 7.0;
  state[i] = vec4f((hash(i * 4u + 2u) * 2.0 - 1.0) * u.aspect, hash(i * 4u + 3u) * 2.0 - 1.0, hash(i * 4u) * life, life);
}
@compute @workgroup_size(256) fn update(@builtin(global_invocation_id) gid: vec3u) {
  let vid = gid.x;
  if (f32(vid) >= u.count) { return; }
  let s = state[vid];
  var p = s.xy;
  var age = s.z + u.dt;
  var life = s.w;
  let e = 0.01;
  let n = field(p);
  let nx = (field(p + vec2f(e, 0.0)) - n) / e;
  let ny = (field(p + vec2f(0.0, e)) - n) / e;
  let d = u.core + vec2f(0.0, clamp(p.y - u.core.y, -u.coreH, u.coreH)) - p;
  let r = length(d) + 1e-4;
  let dir = d / r;
  let rr = r - u.ring;
  let ar = abs(rr);
  let fall = smoothstep(0.0, u.coreSize, ar);
  let near = 1.0 + 2.5 * (1.0 - smoothstep(0.0, u.coreSize * 1.3, ar));
  let ang = atan2(-d.y, -d.x);
  let dr = (rayN(ang + 0.02) - rayN(ang)) / 0.02;
  let v = vec2f(ny, -nx) * u.turb * near - vec2f(nx, ny) * n * u.clump * 3.0
    + dir * sign(rr) * u.pull * fall * (0.35 + 0.25 / (ar + 0.25))
    + vec2f(dir.y, -dir.x) * dr * u.rays * 0.02 * fall
    + vec2f(-dir.y, dir.x) * u.swirl / (r + 0.3);
  p += v * u.dt;
  let jid = vid * 2u + u32(u.seed) * 7u;
  let ja = hash(jid) * 6.2831853;
  p += vec2f(cos(ja), sin(ja)) * u.jitter * (1.0 + 12.0 * (1.0 - fall)) * sqrt(u.dt) * sqrt(-2.0 * log(hash(jid + 1u) + 1e-6));
  if (age > life || abs(p.x) > u.aspect * 1.08 || abs(p.y) > 1.08) {
    let id = vid * 3u + u32(u.seed);
    let a = hash(id);
    let b = hash(id + 1u);
    let c = hash(id + 2u);
    if (u.pull < 0.0) {
      let an = a * 6.2831853;
      p = u.core + vec2f(0.0, (c * 2.0 - 1.0) * u.coreH) + vec2f(cos(an), sin(an)) * (u.ring + b * b * 0.12);
    } else {
      p = vec2f((a * 2.0 - 1.0) * u.aspect, b * 2.0 - 1.0) * 1.05;
    }
    age = 0.0;
    life = 3.0 + c * 7.0;
  }
  state[vid] = vec4f(p, age, life);
}
`;

const DRAW = /* wgsl */ `
struct D { aspect: f32, size: f32, alpha: f32, pad: f32, viewport: vec2f, pad2: vec2f };
@group(0) @binding(0) var<uniform> d: D;
@group(0) @binding(1) var<storage, read> state: array<vec4f>;
${WGSL_NOISE}
struct VOut { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) a: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let s = state[ii];
  let age = s.z;
  let life = s.w;
  let k = hash(ii);
  var o: VOut;
  o.a = smoothstep(0.0, 0.8, age) * (1.0 - smoothstep(life - 0.8, life, age)) * (0.35 + 0.65 * k);
  let corner = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let size = d.size * (0.7 + 0.9 * k * k);
  o.pos = vec4f(s.x / d.aspect + corner.x * size / d.viewport.x, s.y + corner.y * size / d.viewport.y, 0.0, 1.0);
  o.q = corner * 0.5;
  return o;
}
@fragment fn fs(in: VOut) -> @location(0) vec4f {
  let a = in.a * d.alpha * smoothstep(0.5, 0.15, length(in.q));
  return vec4f(a, a, a, 1.0);
}
`;

const FULLSCREEN = /* wgsl */ `
struct VOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VOut {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  var o: VOut;
  o.pos = vec4f(p, 0.0, 1.0);
  o.uv = vec2f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  return o;
}
`;

const MIP = /* wgsl */ `${FULLSCREEN}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@fragment fn fs(in: VOut) -> @location(0) vec4f { return textureSampleLevel(src, samp, in.uv, 0.0); }
`;

const GLOW = /* wgsl */ `${FULLSCREEN}
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@fragment fn fs(in: VOut) -> @location(0) vec4f {
  let d = textureSampleLevel(tex, samp, in.uv, 2.0).r;
  return vec4f(vec3f(1.0 - exp(-d * 0.6)), 1.0);
}
`;

const POST = /* wgsl */ `${FULLSCREEN}
struct P {
  gain: f32, glow: f32, level: f32, flash: f32,
  statik: f32, rays: f32, rayF: f32, time: f32,
  aspect: f32, coreH: f32, grain: f32, glowLevels: f32,
  core: vec2f, pad: vec2f,
  tint: vec4f,
};
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var glowTex: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var<uniform> u: P;
${WGSL_NOISE}
@fragment fn fs(in: VOut) -> @location(0) vec4f {
  let d = textureSampleLevel(tex, samp, in.uv, 0.0).r;
  var g = 0.0;
  for (var i = 0; i < 6; i++) {
    g += textureSampleLevel(glowTex, samp, in.uv, min(f32(i), u.glowLevels - 1.0)).r;
  }
  g *= 1.2;
  var x = d * u.gain + g * u.glow;
  if (u.statik > 0.0) {
    let p = vec2f(in.uv.x * 2.0 - 1.0, 1.0 - in.uv.y * 2.0) * vec2f(u.aspect, 1.0);
    var q = p - u.core;
    q.y -= clamp(q.y, -u.coreH, u.coreH);
    let r = length(q);
    let a = atan2(q.y, q.x);
    let ray = smoothstep(-0.3, 0.8, snoise(vec3f(cos(a) * u.rayF, sin(a) * u.rayF, u.time * 0.15)));
    let lobes = 0.55 + 0.45 * snoise(vec3f(p * 1.1, u.time * 0.08));
    let c = vec2u(in.pos.xy / u.grain);
    let h = hash(c.x + c.y * 4099u + u32(u.time * 24.0) * 7919u * 4099u);
    x += u.statik * h * h * h * h * 2.6 * lobes * mix(1.0, 0.2 + 2.0 * ray * ray, clamp(u.rays, 0.0, 1.0)) * (0.45 + 0.55 / (1.0 + 1.5 * r)) * (1.0 + g * 1.5);
  }
  let a = 1.0 - exp(-x);
  let w = 1.0 - exp(-x * 0.12);
  var col = mix(u.tint.rgb * a, vec3f(1.0), w);
  col += u.tint.rgb * u.flash * 0.35;
  return vec4f(col * u.level, 1.0);
}
`;

const BASE = {
   count: 600000, pull: 0.8, turb: 0.1, clump: 0.01, swirl: 0.08, scale: 1.1,
   rays: 0, rayFreq: 3, coreSize: 0.3, coreH: 0, ring: 0, static: 0, jitter: 0.02,
   size: 1.6, alpha: 0.4, gain: 1.0, glow: 0.35, flicker: 0,
};
const PRESETS = {
   Fan: { pull: 1.1, turb: 0.03, clump: 0.004, swirl: 0, rays: 1, rayFreq: 3.5, coreSize: 0.4, coreH: 0.1, static: 1.3, jitter: 0.03, alpha: 0.3, flicker: 0.25 },
   Plasma: { count: 350000, pull: 0.9, turb: 0.16, clump: 0.03, swirl: 0.25, scale: 1.6, coreSize: 0.5, coreH: 0.15, glow: 0.45, alpha: 0.3 },
   Static: { count: 300000, pull: 0.25, turb: 0.05, rays: 0.25, coreSize: 0.15, coreH: 0.5, static: 1.5, jitter: 0.04, alpha: 0.25 },
   Ring: { count: 300000, pull: 1.4, turb: 0.06, swirl: 0.5, coreSize: 0.1, ring: 0.3, glow: 0.4, jitter: 0.012 },
   Web: { pull: 0.12, turb: 0.04, clump: 0.07, scale: 1.7, static: 0.3, jitter: 0.012 },
   Pillar: { pull: 1.0, turb: 0.05, rays: 0.3, coreSize: 0.22, coreH: 0.7, static: 0.4, alpha: 0.3 },
   Emit: { pull: -0.9, turb: 0.04, rays: 1, coreSize: 0.2, static: 0.6, jitter: 0.03, alpha: 0.3 },
};
const beat = (t) => [
   [t, 'burst', 0.12, 0.8], [t, 'cut', 1], [t, 'fade', 0.45, 0.5],
   [t + 0.28, 'burst', 0.1, 0.5], [t + 0.28, 'cut', 0.85], [t + 0.28, 'fade', 0.4, 0.9],
];
const ANIMS = {
   Ignite: { length: 12, cues: [
      [0, 'cut', 0], [0, 'core', 0, 0, 0.1], [0, 'preset', 'Pillar'], [0.3, 'fade', 1, 2.5],
      [4, 'burst', 0.6, 1.2], [4.1, 'preset', 'Fan', 1], [8, 'strobe', 0.9, 14], [9, 'fade', 0, 1.5],
   ] },
   Collapse: { length: 15, cues: [
      [0, 'cut', 1], [0, 'core', 0, 0, 0.1], [0, 'preset', 'Fan'], [0, 'flash'], [4, 'preset', 'Ring', 1.5],
      [6.5, 'fade', 0, 1], [7.6, 'preset', 'Emit'], [8.8, 'cut', 1], [8.8, 'flash'], [8.8, 'burst', 0.5, 1],
      [11.5, 'preset', 'Fan', 1.5], [13, 'fade', 0, 0.8],
   ] },
   Heartbeat: { length: 9.6, cues: [
      [0, 'cut', 0], [0, 'core', 0, 0, 0.1], [0, 'preset', 'Plasma'], [0, 'fade', 1, 1.5], [1.5, 'fade', 0.45, 0.5],
      ...beat(2), ...beat(3.6), ...beat(5.2), ...beat(6.8), [8.2, 'fade', 0, 0.8],
   ] },
   Blackout: { length: 16, cues: [
      [0, 'cut', 0], [0, 'core', 0, 0, 0.1], [0, 'preset', 'Fan'], [2, 'cut', 1], [2, 'flash'], [3.4, 'cut', 0],
      [3.5, 'preset', 'Pillar'], [5.2, 'cut', 1], [6.2, 'cut', 0], [6.3, 'preset', 'Fan'], [7.8, 'cut', 1],
      [7.8, 'flash'], [10.5, 'preset', 'Ring', 1.2], [12.5, 'cut', 0], [12.6, 'preset', 'Static'],
      [13.6, 'cut', 1], [13.6, 'flash'], [15.2, 'cut', 0],
   ] },
   Supernova: { length: 15, cues: [
      [0, 'cut', 0], [0, 'core', 0, 0, 0.1], [0, 'preset', 'Ring'], [0.2, 'fade', 1, 2],
      [4, 'set', { ring: 0.04, pull: 1.5, swirl: 0.6 }, 1.2], [5.6, 'flash', 1.5], [5.6, 'burst', 1, 1.4],
      [5.7, 'preset', 'Emit', 0.5], [9, 'preset', 'Static', 2], [11.5, 'fade', 0, 2.5],
   ] },
   Drift: { length: 16, cues: [
      [0, 'cut', 0], [0, 'preset', 'Web'], [0, 'core', -0.6, 0, 0.1], [0.3, 'fade', 1, 2],
      [2.5, 'preset', 'Plasma', 2], [3, 'core', 0.6, 0.2, 4], [7.5, 'burst', 0.5, 1], [7.5, 'flash'],
      [8, 'core', 0, 0, 2], [8, 'preset', 'Pillar', 2], [11, 'fade', 0.25, 1], [12.2, 'cut', 1],
      [12.2, 'burst', 0.4, 1], [12.2, 'flash'], [14, 'fade', 0, 1.5],
   ] },
   Strobe: { length: 10, cues: [
      [0, 'cut', 1], [0, 'core', 0, 0, 0.1], [0, 'preset', 'Fan'], [0, 'strobe', 1.5, 12], [2.5, 'burst', 0.3, 1],
      [3, 'strobe', 0.6, 18], [4.5, 'preset', 'Emit', 0.6], [5, 'strobe', 1.2, 10], [6.5, 'cut', 0],
      [6.6, 'preset', 'Fan'], [7.4, 'cut', 1], [7.4, 'flash'], [7.4, 'burst', 0.25, 1], [9, 'fade', 0, 0.6],
   ] },
};
for (const a of Object.values(ANIMS)) a.cues.sort((x, y) => x[0] - y[0]);

export async function startScreenFx(options = {}) {
   const MAX = options.max ?? 1500000;
   const canvas = options.canvas ?? document.createElement('canvas');
   if (!canvas.parentNode && !options.canvas) document.body.appendChild(canvas);
   const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
   const device = await adapter.requestDevice();
   const context = canvas.getContext('webgpu');
   const format = navigator.gpu.getPreferredCanvasFormat();
   context.configure({ device, format, alphaMode: 'opaque' });

   const P = { ...BASE };
   const T = { ...BASE };
   const core = { x: 0, y: 0, tx: 0, ty: 0, rate: 2.5 };
   const fx = { burst: 0, flash: 0, black: false, level: 1, auto: false, next: 3, flick: 1, flickT: 0, burstK: 1, dim: 1, dimTarget: 1, dimRate: 1, strobe: 0, strobeHz: 12, morph: 1.8 };
   const anim = { name: null, t: 0, i: 0, cycle: !!options.cycle };
   let aspect = 1, time = 0, width = 0, height = 0;

   const stateBuf = device.createBuffer({ size: MAX * 16, usage: GPUBufferUsage.STORAGE });
   const simU = device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
   const drawU = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
   const postU = device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
   const linear = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });

   const simModule = device.createShaderModule({ code: SIM, label: 'sim' });
   const simLayout = device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
   ] });
   const simPipeLayout = device.createPipelineLayout({ bindGroupLayouts: [simLayout] });
   const initPipe = device.createComputePipeline({ layout: simPipeLayout, compute: { module: simModule, entryPoint: 'init' } });
   const updatePipe = device.createComputePipeline({ layout: simPipeLayout, compute: { module: simModule, entryPoint: 'update' } });
   const simGroup = device.createBindGroup({ layout: simLayout, entries: [{ binding: 0, resource: { buffer: simU } }, { binding: 1, resource: { buffer: stateBuf } }] });

   const drawModule = device.createShaderModule({ code: DRAW, label: 'draw' });
   const additive = { color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' } };
   const drawPipe = device.createRenderPipeline({
      layout: 'auto', primitive: { topology: 'triangle-strip' },
      vertex: { module: drawModule, entryPoint: 'vs' },
      fragment: { module: drawModule, entryPoint: 'fs', targets: [{ format: 'rgba16float', blend: additive }] },
   });
   const drawGroup = device.createBindGroup({ layout: drawPipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: drawU } }, { binding: 1, resource: { buffer: stateBuf } }] });

   const mipModule = device.createShaderModule({ code: MIP, label: 'mip' });
   const mipPipes = {};
   const mipPipe = (fmt) => mipPipes[fmt] ??= device.createRenderPipeline({ layout: 'auto', vertex: { module: mipModule, entryPoint: 'vs' }, fragment: { module: mipModule, entryPoint: 'fs', targets: [{ format: fmt }] } });
   const glowModule = device.createShaderModule({ code: GLOW, label: 'glow' });
   const glowPipe = device.createRenderPipeline({ layout: 'auto', vertex: { module: glowModule, entryPoint: 'vs' }, fragment: { module: glowModule, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] } });
   const postModule = device.createShaderModule({ code: POST, label: 'post' });
   const postPipe = device.createRenderPipeline({ layout: 'auto', vertex: { module: postModule, entryPoint: 'vs' }, fragment: { module: postModule, entryPoint: 'fs', targets: [{ format }] } });

   let density, glowTex, densityLevels, glowLevels, mipChains, glowGroup, postGroup;
   const makeChain = (tex, fmt, levels) => {
      const steps = [];
      for (let l = 1; l < levels; l++) {
         steps.push({
            target: tex.createView({ baseMipLevel: l, mipLevelCount: 1 }),
            group: device.createBindGroup({ layout: mipPipe(fmt).getBindGroupLayout(0), entries: [
               { binding: 0, resource: tex.createView({ baseMipLevel: l - 1, mipLevelCount: 1 }) },
               { binding: 1, resource: linear },
            ] }),
            pipe: mipPipe(fmt),
         });
      }
      return steps;
   };
   const resize = () => {
      const w = Math.max(2, Math.floor(innerWidth)), h = Math.max(2, Math.floor(innerHeight));
      if (w === width && h === height) return;
      width = canvas.width = w;
      height = canvas.height = h;
      aspect = w / h;
      density?.destroy();
      glowTex?.destroy();
      densityLevels = 3;
      density = device.createTexture({ size: [w, h], format: 'rgba16float', mipLevelCount: densityLevels, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      const gw = Math.max(1, w >> 2), gh = Math.max(1, h >> 2);
      glowLevels = Math.min(6, Math.floor(Math.log2(Math.max(gw, gh))) + 1);
      glowTex = device.createTexture({ size: [gw, gh], format: 'rgba8unorm', mipLevelCount: glowLevels, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      mipChains = { density: makeChain(density, 'rgba16float', densityLevels), glow: makeChain(glowTex, 'rgba8unorm', glowLevels) };
      glowGroup = device.createBindGroup({ layout: glowPipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: density.createView() }, { binding: 1, resource: linear }] });
      postGroup = device.createBindGroup({ layout: postPipe.getBindGroupLayout(0), entries: [
         { binding: 0, resource: density.createView() }, { binding: 1, resource: glowTex.createView() },
         { binding: 2, resource: linear }, { binding: 3, resource: { buffer: postU } },
      ] });
   };

   const simData = new Float32Array(20);
   const writeSim = (dt, pull, count) => {
      simData.set([time, dt, aspect, pull, P.turb, P.clump, P.swirl, P.scale, Math.floor(Math.random() * 1e6), P.rays, P.rayFreq, P.coreSize, P.coreH, P.ring, P.jitter, count, core.x, core.y, 0, 0]);
      device.queue.writeBuffer(simU, 0, simData);
   };
   const dispatch = (enc, pipe, count) => {
      const pass = enc.beginComputePass();
      pass.setPipeline(pipe);
      pass.setBindGroup(0, simGroup);
      pass.dispatchWorkgroups(Math.ceil(count / 256));
      pass.end();
   };
   const runMips = (enc, chain) => {
      for (const s of chain) {
         const pass = enc.beginRenderPass({ colorAttachments: [{ view: s.target, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
         pass.setPipeline(s.pipe);
         pass.setBindGroup(0, s.group);
         pass.draw(3);
         pass.end();
      }
   };

   const applyPreset = (name, snap) => {
      Object.assign(T, BASE, PRESETS[name]);
      T.count = Math.min(T.count, MAX);
      if (snap) Object.assign(P, T);
   };
   const ACTIONS = {
      preset(name, secs) { applyPreset(name, !secs); fx.morph = secs ? 3 / secs : 1.8; },
      set(values, secs) { Object.assign(T, values); if (!secs) Object.assign(P, values); else fx.morph = 3 / secs; },
      fade(level, secs) { fx.dimTarget = level; fx.dimRate = Math.abs(level - fx.dim) / Math.max(secs, 0.001); },
      cut(level) { fx.dim = fx.dimTarget = level; },
      burst(secs = 0.7, k = 1) { fx.burst = secs; fx.burstK = k; },
      flash(amount = 1) { fx.flash = amount; },
      core(x, y, secs = 1) { core.tx = x * aspect; core.ty = y; core.rate = 3 / secs; },
      strobe(secs, hz = 12) { fx.strobe = secs; fx.strobeHz = hz; },
   };
   const burst = () => { fx.burst = 0.7; fx.burstK = 1; fx.flash = 1; };
   const playAnim = (name) => {
      anim.name = ANIMS[name] ? name : null;
      anim.t = 0;
      anim.i = 0;
      fx.dim = fx.dimTarget = 1;
      fx.strobe = 0;
      fx.burst = 0;
      fx.morph = 1.8;
      core.rate = 2.5;
      if (!anim.name) { core.tx = 0; core.ty = 0; }
   };
   const animNames = Object.keys(ANIMS);
   const animStep = (dt) => {
      const a = ANIMS[anim.name];
      while (anim.i < a.cues.length && a.cues[anim.i][0] <= anim.t) {
         const [, action, ...args] = a.cues[anim.i++];
         ACTIONS[action](...args);
      }
      anim.t += dt;
      if (anim.t >= a.length) {
         if (anim.cycle) {
            playAnim(animNames[(animNames.indexOf(anim.name) + 1) % animNames.length]);
            globalThis.jsrt?.postMessage('anim ' + anim.name);
         } else {
            anim.t -= a.length;
            anim.i = 0;
         }
      }
   };
   const autoStep = (t) => {
      if (t < fx.next) return;
      fx.next = t + 2.5 + Math.random() * 5;
      const r = Math.random();
      if (r < 0.35) burst();
      else if (r < 0.6) { fx.black = true; setTimeout(() => { fx.black = false; fx.flash = 0.8; }, 250 + Math.random() * 900); }
      else if (r < 0.85) { core.tx = (Math.random() * 2 - 1) * aspect * 0.55; core.ty = (Math.random() * 2 - 1) * 0.4; }
      else { core.tx = 0; core.ty = 0; burst(); }
   };

   const command = (c) => {
      if (typeof c === 'string') {
         const [cmd, ...rest] = c.trim().split(/\s+/);
         c = { [cmd]: rest.length ? (rest.length === 1 ? rest[0] : rest.map(Number)) : true };
      }
      if (c.anim !== undefined) playAnim(c.anim === true ? null : c.anim);
      if (c.cycle !== undefined) { anim.cycle = !!c.cycle; if (anim.cycle && !anim.name) playAnim(animNames[0]); }
      if (c.preset) { fx.morph = 1.8; applyPreset(c.preset, false); }
      if (c.burst) burst();
      if (c.black !== undefined) fx.black = c.black === 'toggle' ? !fx.black : !!c.black;
      if (c.auto !== undefined) fx.auto = c.auto === 'toggle' ? !fx.auto : !!c.auto;
      if (c.core) { core.tx = c.core[0] * aspect; core.ty = c.core[1]; }
      if (c.set) Object.assign(T, c.set);
   };

   resize();
   applyPreset(options.preset && PRESETS[options.preset] ? options.preset : 'Fan', true);
   writeSim(0, P.pull, MAX);
   {
      const enc = device.createCommandEncoder();
      dispatch(enc, initPipe, MAX);
      device.queue.submit([enc.finish()]);
   }
   for (let i = 0; i < (options.warmup ?? 200); i++) {
      time += 1 / 30;
      writeSim(1 / 30, P.pull, P.count);
      const enc = device.createCommandEncoder();
      dispatch(enc, updatePipe, P.count);
      device.queue.submit([enc.finish()]);
   }
   if (options.anim) playAnim(options.anim);
   else if (anim.cycle) playAnim(animNames[0]);
   if (options.auto) fx.auto = true;

   const drawData = new Float32Array(8);
   const postData = new Float32Array(20);
   let last = null;
   const frame = (now) => {
      const dt = last === null ? 1 / 60 : Math.min((now - last) / 1000, 0.05);
      last = now;
      time += dt;
      resize();
      if (anim.name) animStep(dt);
      else if (fx.auto) autoStep(time);
      const k = 1 - Math.exp(-dt * fx.morph);
      for (const key in T) P[key] += (T[key] - P[key]) * k;
      P.count = Math.min(MAX, Math.round(P.count));
      core.x += (core.tx - core.x) * Math.min(1, dt * core.rate);
      core.y += (core.ty - core.y) * Math.min(1, dt * core.rate);
      fx.burst = Math.max(0, fx.burst - dt);
      fx.flash *= Math.exp(-dt * 5);
      fx.flickT -= dt;
      if (fx.flickT <= 0) {
         fx.flickT = 1 / 15;
         fx.flick = Math.random() < 0.35 ? 1 - P.flicker * Math.random() : 1;
      }
      const dimStep = fx.dimRate * dt;
      fx.dim += Math.max(-dimStep, Math.min(dimStep, fx.dimTarget - fx.dim));
      fx.strobe = Math.max(0, fx.strobe - dt);
      const strobe = fx.strobe > 0 && (time * fx.strobeHz) % 1 > 0.5 ? 0 : 1;
      fx.level += ((fx.black ? 0 : fx.flick * fx.dim * strobe) - fx.level) * Math.min(1, dt * 40);
      const pull = fx.burst > 0 ? -(2.2 + Math.abs(P.pull)) * fx.burstK : P.pull;

      writeSim(dt, pull, P.count);
      drawData.set([aspect, P.size, P.alpha, 0, width, height, 0, 0]);
      device.queue.writeBuffer(drawU, 0, drawData);
      postData.set([P.gain, P.glow, fx.level, fx.flash, P.static, P.rays, P.rayFreq, time, aspect, P.coreH, Math.max(1, Math.round(P.size)), glowLevels, core.x, core.y, 0, 0, 0.70, 0.72, 1.0, 1]);
      device.queue.writeBuffer(postU, 0, postData);

      const enc = device.createCommandEncoder();
      dispatch(enc, updatePipe, P.count);
      const dpass = enc.beginRenderPass({ colorAttachments: [{ view: density.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
      dpass.setPipeline(drawPipe);
      dpass.setBindGroup(0, drawGroup);
      dpass.draw(4, P.count);
      dpass.end();
      runMips(enc, mipChains.density);
      const gpass = enc.beginRenderPass({ colorAttachments: [{ view: glowTex.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
      gpass.setPipeline(glowPipe);
      gpass.setBindGroup(0, glowGroup);
      gpass.draw(3);
      gpass.end();
      runMips(enc, mipChains.glow);
      const ppass = enc.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
      ppass.setPipeline(postPipe);
      ppass.setBindGroup(0, postGroup);
      ppass.draw(3);
      ppass.end();
      device.queue.submit([enc.finish()]);
      requestAnimationFrame(frame);
   };
   requestAnimationFrame(frame);

   addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.key === ' ') burst();
      else if (e.key === 'b') fx.black = !fx.black;
      else if (e.key === 'a') fx.auto = !fx.auto;
      else if (e.key === 's' && anim.name) playAnim(null);
      else if (e.key >= '1' && e.key <= '7') applyPreset(Object.keys(PRESETS)[+e.key - 1], false);
   });
   globalThis.jsrt?.addEventListener('message', (e) => {
      try { command(e.data.trim().startsWith('{') ? JSON.parse(e.data) : e.data); } catch (err) { console.warn('screen-fx command', err); }
   });
   return { command, playAnim, burst, presets: Object.keys(PRESETS), anims: animNames };
}

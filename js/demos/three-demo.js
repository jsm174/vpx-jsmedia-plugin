import * as THREE from 'three/webgpu';

(async () => {
   const W = innerWidth, H = innerHeight;
   const renderer = new THREE.WebGPURenderer({ antialias: true });
   renderer.setSize(W, H);
   renderer.shadowMap.enabled = true;
   renderer.toneMapping = THREE.ACESFilmicToneMapping;
   document.body.appendChild(renderer.domElement);
   await renderer.init();
   console.log('three', THREE.REVISION, 'backend', renderer.backend.isWebGPUBackend ? 'webgpu' : 'other');

   const scene = new THREE.Scene();
   scene.background = new THREE.Color(0x07070b);
   scene.fog = new THREE.Fog(0x07070b, 8, 22);
   const camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 100);
   camera.position.set(0, 3.2, 9);
   camera.lookAt(0, 0.6, 0);

   scene.add(new THREE.HemisphereLight(0x8899ff, 0x110814, 0.6));
   const key = new THREE.DirectionalLight(0xffffff, 2.2);
   key.position.set(4, 8, 5);
   key.castShadow = true;
   key.shadow.mapSize.set(1024, 1024);
   scene.add(key);
   const red = new THREE.PointLight(0xff2040, 30, 12);
   red.position.set(-3, 2, 1);
   scene.add(red);

   const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0x2a2a38, roughness: 0.8, metalness: 0.1 }));
   floor.rotation.x = -Math.PI / 2;
   floor.receiveShadow = true;
   scene.add(floor);

   const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(1, 0.32, 220, 32), new THREE.MeshPhysicalMaterial({ color: 0x8090ff, metalness: 0.4, roughness: 0.25, clearcoat: 1 }));
   knot.position.y = 1.6;
   knot.castShadow = true;
   scene.add(knot);

   const balls = [];
   for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 32, 16), new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(i / 24, 0.8, 0.55), metalness: 0.9, roughness: 0.15, emissive: new THREE.Color().setHSL(i / 24, 0.9, 0.12) }));
      m.castShadow = true;
      scene.add(m);
      balls.push(m);
   }

   const start = performance.now();
   renderer.setAnimationLoop(() => {
      const t = (performance.now() - start) / 1000;
      knot.rotation.set(t * 0.4, t * 0.7, 0);
      red.position.x = Math.sin(t) * 4;
      balls.forEach((b, i) => {
         const a = t * 0.8 + (i / balls.length) * Math.PI * 2;
         b.position.set(Math.cos(a) * 3.6, 0.25 + Math.abs(Math.sin(t * 3 + i)) * 1.2, Math.sin(a) * 3.6);
      });
      renderer.render(scene, camera);
   });
})().catch((e) => console.error(e));

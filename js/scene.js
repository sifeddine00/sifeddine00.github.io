/* =====================================================================
   3D background — glass code sphere, orbit ring, floating rocks,
   rocky ground and twinkling stars. Reacts to pointer, scroll and an
   intro fly-in triggered by js/site.js ("intro:start").
   ===================================================================== */

// Classic script (not a module) so the scene also runs when index.html is
// opened straight from disk: Chrome blocks local module files on file://.
(() => {
"use strict";

const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
let THREE, ACCENT, BG;

const canvas = document.getElementById("scene");
const veil = document.querySelector(".scene-veil");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isSmall = () => window.innerWidth < 900;
const lowPower = window.matchMedia("(pointer: coarse)").matches || (navigator.hardwareConcurrency || 8) <= 4;
const saveData = !!(navigator.connection && navigator.connection.saveData);
const allow3D = !reducedMotion && !saveData;


/* ---------- small deterministic noise ---------- */

const rand = (() => {
  let s = 1337;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
})();

function hash3(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
    w
  );
}

function fbm(x, y, z, oct = 4) {
  let a = 0.5, f = 1, sum = 0, norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += a * noise3(x * f, y * f, z * f);
    norm += a;
    a *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}

const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/* ---------- textures ---------- */

function radialTexture(inner, outer = "rgba(0,0,0,0)", size = 256) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, inner);
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function glyphTexture() {
  const size = 512;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const draw = () => {
    g.clearRect(0, 0, size, size);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "700 190px 'JetBrains Mono', ui-monospace, monospace";
    g.shadowColor = "rgba(59,130,246,1)";
    g.shadowBlur = 40;
    g.fillStyle = "#82b2ff";
    g.fillText("</>", size / 2, size / 2 + 6);
    g.shadowBlur = 14;
    g.fillStyle = "#b0ceff";
    g.fillText("</>", size / 2, size / 2 + 6);
  };
  draw();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  // don't hold the page for the web font: redraw once it arrives
  if (document.fonts && document.fonts.load) {
    document.fonts.load("700 190px 'JetBrains Mono'").then(() => { draw(); tex.needsUpdate = true; }).catch(() => {});
  }
  return tex;
}

/* ---------- build ---------- */

// give the browser a turn between heavy build steps (short tasks, not one long one)
const yieldTask = () => new Promise((r) => setTimeout(r, 0));

async function start() {
  let renderer;
  try {
    // MSAA is the single biggest cost here; dense screens don't need it
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower && (window.devicePixelRatio || 1) < 1.5, powerPreference: "high-performance" });
  } catch (e) {
    document.documentElement.classList.add("no-webgl");
    window.dispatchEvent(new CustomEvent("scene:ready", { detail: { ok: false } }));
    return;
  }

  // phones are 2-3x screens: 1x looked blurry. Start at 1.5x and let adapt()
  // go up to 2x when frames are fast, or down when they are slow.
  const maxPR = Math.min(window.devicePixelRatio || 1, lowPower ? 1 : 1.5);
  let pixelRatio = Math.min(maxPR, lowPower ? 1 : 1.25);
  renderer.setPixelRatio(pixelRatio);
  renderer.setClearColor(BG, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.autoClear = false;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(BG, 0.042);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  const camBase = new THREE.Vector3(0, 0.35, 11);
  camera.position.copy(camBase);

  /* lights */
  scene.add(new THREE.AmbientLight(0x263650, 0.35));
  const rim = new THREE.DirectionalLight(0x3b82f6, 4.2);
  rim.position.set(6, 4, -7);
  scene.add(rim);
  const key = new THREE.DirectionalLight(0xbfdbfe, 0.6);
  key.position.set(-6, 7, 8);
  scene.add(key);
  const under = new THREE.DirectionalLight(0x4b8af0, 0.5);
  under.position.set(0, -3, 4);
  scene.add(under);

  /* ----- hero group: sphere + ring + glyph ----- */
  const hero = new THREE.Group();
  scene.add(hero);

  const sphereR = 1.35;
  const sphereMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: { uColor: { value: ACCENT }, uTime: { value: 0 }, uOpacity: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime; uniform float uOpacity;
      varying vec3 vN; varying vec3 vV;
      void main() {
        vec3 n = normalize(vN); vec3 v = normalize(vV);
        float ndv = max(dot(n, v), 0.0);
        float fr = pow(1.0 - ndv, 2.4);
        float bottom = smoothstep(0.15, -0.95, n.y);
        float side = smoothstep(-0.2, 0.9, n.x);
        vec3 col = vec3(0.006, 0.006, 0.018);
        // inner volume: faint violet haze, stronger toward the lit bottom
        col += uColor * (0.035 + 0.12 * bottom) * (1.0 - fr) * (0.9 + 0.1 * sin(uTime * 1.3));
        // fresnel rim, mostly bottom-right like a back light wrapping the glass
        float wrap = clamp(0.15 + 1.25 * bottom + 0.55 * side, 0.0, 1.6);
        col += uColor * pow(fr, 1.35) * wrap * 0.85;
        float edge = smoothstep(0.86, 1.0, 1.0 - ndv);
        col += mix(vec3(0.8, 0.78, 1.0), uColor, 0.35) * edge * (0.25 + 0.6 * bottom);
        // glossy reflections: crisp key highlight + soft window sheen
        vec3 L = normalize(vec3(-0.5, 0.8, 0.5));
        float nh = max(dot(n, normalize(L + v)), 0.0);
        col += vec3(1.0) * pow(nh, 260.0) * 1.4;
        col += vec3(0.55, 0.55, 0.8) * pow(nh, 18.0) * 0.06;
        float a = clamp(0.93 + fr * 0.2, 0.0, 1.0);
        gl_FragColor = vec4(col * uOpacity, a * uOpacity);
      }`,
  });
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(sphereR, 96, 64), sphereMat);
  sphere.renderOrder = 1;
  hero.add(sphere);

  const glyph = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 1.75),
    new THREE.MeshBasicMaterial({
      map: glyphTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    })
  );
  glyph.renderOrder = 5;
  hero.add(glyph);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialTexture("rgba(59,130,246,0.55)"),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.55,
    })
  );
  halo.scale.setScalar(7.5);
  halo.renderOrder = 0;
  hero.add(halo);

  const sphereLight = new THREE.PointLight(0x3b82f6, 30, 12, 1.8);
  hero.add(sphereLight);

  const ringTilt = new THREE.Group();
  ringTilt.rotation.set(Math.PI / 2 - 0.3, 0.12, 0.2);
  hero.add(ringTilt);

  const ringMat = (opacity) =>
    new THREE.MeshBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: true,
      toneMapped: false,
    });

  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.007, 8, 256), ringMat(0.6));
  ring.renderOrder = 2;
  ringTilt.add(ring);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.15, 0.004, 6, 256), ringMat(0.18));
  ring2.renderOrder = 2;
  ringTilt.add(ring2);

  const spark = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialTexture("rgba(219,234,254,1)", "rgba(59,130,246,0)", 128),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    })
  );
  spark.scale.setScalar(0.32);
  spark.renderOrder = 4;
  ringTilt.add(spark);

  await yieldTask();

  /* ----- rocks ----- */
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x2a2748,
    roughness: 0.78,
    metalness: 0.18,
    flatShading: true,
  });

  function makeRock(seed, detail) {
    const geo = new THREE.IcosahedronGeometry(1, detail);
    const pos = geo.attributes.position;
    const p = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      const n = fbm(p.x * 1.4 + seed, p.y * 1.4 + seed * 0.7, p.z * 1.4 - seed, 4);
      const sharp = noise3(p.x * 3.1 + seed, p.y * 3.1, p.z * 3.1) * 0.18;
      p.multiplyScalar(0.72 + n * 0.62 + sharp);
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  const rockDefs = [
    // x, y, z, scale, [sx, sy, sz]
    [-2.6, 1.9, -1.2, 0.62, [1.1, 0.9, 0.85]],
    [6.6, 3.0, -3.5, 1.05, [1.0, 1.2, 0.9]],
    [-1.1, 2.9, -6, 0.32, [1, 1, 1]],
    [0.4, 1.0, -2.5, 0.14, [1, 0.8, 1]],
    [7.8, -0.6, 1.2, 0.22, [1, 0.8, 1]],
    [-6.5, -0.4, -4, 0.48, [1.2, 0.8, 1]],
    [4.4, 3.4, 1.4, 0.16, [1, 1, 1]],
    [-4.4, 3.6, -8, 0.7, [1, 0.9, 1.1]],
  ];

  const rocks = (lowPower ? rockDefs.slice(0, 5) : rockDefs).map(([x, y, z, s, k], i) => {
    const m = new THREE.Mesh(makeRock(i * 7.31 + 3, s > 0.5 && !lowPower ? 3 : 2), rockMat);
    m.position.set(x, y, z);
    m.scale.set(s * k[0], s * k[1], s * k[2]);
    m.rotation.set(rand() * 6, rand() * 6, rand() * 6);
    m.userData = {
      base: m.position.clone(),
      spin: new THREE.Vector3((rand() - 0.5) * 0.12, (rand() - 0.5) * 0.16, (rand() - 0.5) * 0.08),
      phase: rand() * Math.PI * 2,
      amp: 0.08 + rand() * 0.16,
      depth: 0.4 + (z + 10) / 14,
    };
    scene.add(m);
    return m;
  });

  await yieldTask();

  /* ----- terrain ----- */
  const segX = lowPower ? 64 : 120;
  const segZ = lowPower ? 36 : 64;
  const terrainGeo = new THREE.PlaneGeometry(90, 50, segX, segZ);
  terrainGeo.rotateX(-Math.PI / 2);
  const tp = terrainGeo.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i);
    const z = tp.getZ(i) - 17; // shift back: spans z in [-42, 8]
    const ridged = 1 - Math.abs(fbm(x * 0.075, 0.5, z * 0.075, 5) * 2 - 1);
    const detail = fbm(x * 0.35, 4.2, z * 0.35, 3);
    const far = smooth(2, -22, z);
    const sides = 0.45 + 0.9 * smooth(-4, 12, Math.abs(x - 1.5));
    const h = Math.pow(ridged, 2.0) * 3.8 * (0.12 + 1.9 * far) * sides + detail * 1.2 * far;
    tp.setXYZ(i, x, h, z);
  }
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(
    terrainGeo,
    new THREE.MeshStandardMaterial({ color: 0x0a0916, roughness: 0.9, metalness: 0.25, flatShading: true })
  );
  terrain.position.y = -3.35;
  scene.add(terrain);

  const floorGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 9),
    new THREE.MeshBasicMaterial({
      map: radialTexture("rgba(59,130,246,0.6)"),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      opacity: 0.35,
    })
  );
  floorGlow.rotation.x = -Math.PI / 2;
  scene.add(floorGlow);

  await yieldTask();

  /* ----- stars ----- */
  const starCount = lowPower ? 700 : 1800;
  const sPos = new Float32Array(starCount * 3);
  const sSize = new Float32Array(starCount);
  const sPhase = new Float32Array(starCount);
  for (let i = 0; i < starCount; i++) {
    const r = 40 + rand() * 60;
    const th = rand() * Math.PI * 2;
    const ph = Math.acos(rand() * 1.4 - 0.4); // bias toward upper hemisphere
    sPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    sPos[i * 3 + 1] = r * Math.cos(ph) - 4;
    sPos[i * 3 + 2] = -Math.abs(r * Math.sin(ph) * Math.sin(th)) * 0.9 - 8;
    sSize[i] = rand() < 0.06 ? 2.6 + rand() * 2 : 0.7 + rand() * 1.3;
    sPhase[i] = rand() * 100;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
  starGeo.setAttribute("aSize", new THREE.BufferAttribute(sSize, 1));
  starGeo.setAttribute("aPhase", new THREE.BufferAttribute(sPhase, 1));
  const starMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPR: { value: renderer.getPixelRatio() }, uWarp: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aSize; attribute float aPhase;
      uniform float uTime; uniform float uPR; uniform float uWarp;
      varying float vA; varying float vBig;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPR * (60.0 / -mv.z) * 1.6 * (1.0 + uWarp * 1.2);
        vA = (0.45 + 0.55 * sin(uTime * (0.6 + fract(aPhase) * 1.4) + aPhase)) * (1.0 + uWarp * 0.8);
        vBig = step(2.5, aSize);
      }`,
    fragmentShader: /* glsl */ `
      varying float vA; varying float vBig;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float core = smoothstep(0.5, 0.0, d);
        float cross = vBig * (smoothstep(0.06, 0.0, abs(c.x)) + smoothstep(0.06, 0.0, abs(c.y))) * smoothstep(0.5, 0.1, d) * 0.6;
        float a = (pow(core, 2.2) + cross) * vA;
        gl_FragColor = vec4(mix(vec3(0.78, 0.75, 1.0), vec3(1.0), core), a);
      }`,
  });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);
  await yieldTask();

  /* =====================================================================
     Section stations: 3D pieces that fill the empty areas of the lower
     sections. Each follows an invisible .scene-anchor box in the page
     (positioned in css/site.css), so it sits in the free space at any
     screen size and in RTL. They hang off the camera: scrolling the page
     moves them with their section, whatever the camera does.
     They live in their own scene, drawn after the main one with a fresh
     depth buffer, so the terrain never hides them.
     ===================================================================== */
  const overlay = new THREE.Scene();
  const rig = new THREE.Object3D(); // follows the camera every frame
  overlay.add(rig);
  const ST_DEPTH = 10;
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const view = { w: 1, h: 1, px: 0.01 }; // px = world units per CSS pixel at ST_DEPTH

  const dotTex = radialTexture("rgba(224,236,255,1)", "rgba(59,130,246,0)", 64);
  const haloTex = radialTexture("rgba(59,130,246,0.5)");
  const noFog = (m) => { m.fog = false; m.toneMapped = false; return m; };
  const lineMat = (opacity) => new THREE.LineBasicMaterial({
    color: 0x93c5fd, transparent: true, opacity, blending: THREE.AdditiveBlending,
    depthWrite: false, fog: false, toneMapped: false,
  });
  const spriteMat = (map, opacity = 1) => new THREE.SpriteMaterial({
    map, transparent: true, opacity, blending: THREE.AdditiveBlending,
    depthWrite: false, fog: false, toneMapped: false,
  });
  const pointsMat = (size, opacity = 1) => new THREE.PointsMaterial({
    map: dotTex, size, transparent: true, opacity, blending: THREE.AdditiveBlending,
    depthWrite: false, fog: false, toneMapped: false, sizeAttenuation: true,
  });
  const glassMat = () => sphereMat.clone();
  const uniqueVerts = (geo) => {
    const seen = new Map();
    const a = geo.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const k = `${a.getX(i).toFixed(3)},${a.getY(i).toFixed(3)},${a.getZ(i).toFixed(3)}`;
      if (!seen.has(k)) seen.set(k, new THREE.Vector3(a.getX(i), a.getY(i), a.getZ(i)));
    }
    return new THREE.BufferGeometry().setFromPoints([...seen.values()]);
  };
  const circle = (r, n = 128) => {
    const pts = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0)); }
    return new THREE.BufferGeometry().setFromPoints(pts);
  };

  const stations = [];
  function station(name, build) {
    const el = document.querySelector(`.scene-anchor[data-scene="${name}"]`);
    if (!el) return;
    const group = new THREE.Group();
    rig.add(group);
    const fades = [];
    // register a material whose opacity follows the station's presence
    const fade = (m, base = 1) => { fades.push([m, base]); return m; };
    const st = { el, group, fades, p: 0, box: null };
    if (name === "journey") st.rows = [...document.querySelectorAll(".journey__row")];
    st.tick = build(group, fade);
    for (const [m] of fades) { if (m.uniforms) m.uniforms.uOpacity.value = 0; else m.opacity = 0; }
    stations.push(st);
  }

  /* About: a small glass moon with its own orbit */
  station("about", (g, fade) => {
    const body = new THREE.Group();
    g.add(body);
    const moon = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), fade(glassMat()));
    moon.renderOrder = 1;
    body.add(moon);
    const halo = new THREE.Sprite(fade(spriteMat(haloTex), 0.75));
    halo.scale.setScalar(4.4);
    body.add(halo);
    const tilt = new THREE.Group();
    tilt.rotation.set(Math.PI / 2 - 0.45, 0.1, 0.35);
    body.add(tilt);
    tilt.add(new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.014, 6, 160), fade(noFog(ringMat(0.7)), 0.7)));
    const sat = new THREE.Sprite(fade(spriteMat(dotTex)));
    sat.scale.setScalar(0.38);
    tilt.add(sat);
    return (size, r, e, t) => {
      body.scale.setScalar((size / 4.2) * (0.7 + 0.3 * e));
      body.position.y = Math.sin(t * 0.9) * 0.05 * size;
      body.rotation.set(pointer.y * 0.2, pointer.x * 0.3, 0);
      moon.material.uniforms.uTime.value = t;
      const a = t * 0.8;
      sat.position.set(Math.cos(a) * 1.75, Math.sin(a) * 1.75, 0);
    };
  });

  /* Skills: a network constellation around a glass core */
  station("skills", (g, fade) => {
    const body = new THREE.Group();
    g.add(body);
    const icoGeo = new THREE.IcosahedronGeometry(1, 1);
    const core = new THREE.Group();
    core.add(new THREE.LineSegments(new THREE.EdgesGeometry(icoGeo), fade(lineMat(0.5), 0.5)));
    core.add(new THREE.Points(uniqueVerts(icoGeo), fade(pointsMat(0.2), 0.95)));
    body.add(core);
    const shellGeo = new THREE.IcosahedronGeometry(1.75, 0);
    const shell = new THREE.Group();
    shell.add(new THREE.LineSegments(new THREE.EdgesGeometry(shellGeo), fade(lineMat(0.15), 0.15)));
    shell.add(new THREE.Points(uniqueVerts(shellGeo), fade(pointsMat(0.3), 0.85)));
    body.add(shell);
    const heart = new THREE.Mesh(new THREE.SphereGeometry(0.45, 40, 28), fade(glassMat()));
    heart.renderOrder = 1;
    body.add(heart);
    const halo = new THREE.Sprite(fade(spriteMat(haloTex), 0.45));
    halo.scale.setScalar(4.2);
    body.add(halo);
    const orbits = [0, 1, 2].map((k) => {
      const tilt = new THREE.Group();
      tilt.rotation.set(1.1 + k * 0.55, k * 0.9, k * 0.4);
      const r = 2.15 + k * 0.28;
      tilt.add(new THREE.LineLoop(circle(r), fade(lineMat(0.12), 0.12)));
      const sat = new THREE.Sprite(fade(spriteMat(dotTex)));
      sat.scale.setScalar(0.26);
      tilt.add(sat);
      body.add(tilt);
      return { sat, r, speed: 0.5 - k * 0.12, phase: k * 2.1 };
    });
    return (size, r, e, t) => {
      body.scale.setScalar((size / 5.4) * (0.75 + 0.25 * e));
      body.rotation.set(pointer.y * 0.25, pointer.x * 0.35, 0);
      core.rotation.set(t * 0.11, t * 0.17, 0);
      shell.rotation.set(-t * 0.05, -t * 0.08, t * 0.03);
      heart.material.uniforms.uTime.value = t;
      for (const o of orbits) {
        const a = t * o.speed + o.phase;
        o.sat.position.set(Math.cos(a) * o.r, Math.sin(a) * o.r, 0);
      }
    };
  });

  /* Journey: a glowing double helix, one node per timeline row and a
     light that follows the reading position */
  station("journey", (g, fade) => {
    const rows = [...document.querySelectorAll(".journey__row")];
    const self = stations.length; // index this station will get
    const helix = new THREE.Group();
    g.add(helix);
    const N = 360, TURNS = 7;
    const strand = (off) => {
      const pts = [];
      for (let i = 0; i <= N; i++) {
        const y = i / N - 0.5;
        const a = y * TURNS * Math.PI * 2 + off;
        pts.push(new THREE.Vector3(Math.cos(a), y, Math.sin(a)));
      }
      return pts;
    };
    const s1 = strand(0), s2 = strand(Math.PI);
    const strandMat = fade(lineMat(0.5), 0.5);
    helix.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(s1), strandMat));
    helix.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(s2), strandMat));
    const rungs = [], beads = [];
    for (let i = 0; i <= N; i += 6) rungs.push(s1[i], s2[i]);
    for (let i = 0; i <= N; i += 3) beads.push(s1[i], s2[i]);
    helix.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(rungs), fade(lineMat(0.12), 0.12)));
    helix.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(beads), fade(pointsMat(0.09), 0.7)));

    const nodeTex = radialTexture("rgba(191,219,254,1)", "rgba(59,130,246,0)", 128);
    const nodes = rows.map(() => {
      const sp = new THREE.Sprite(spriteMat(nodeTex, 0));
      g.add(sp);
      return sp;
    });
    const traveler = new THREE.Sprite(spriteMat(dotTex, 0));
    g.add(traveler);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
    const trail = new THREE.Line(trailGeo, fade(lineMat(0.7), 0.7));
    trail.frustumCulled = false;
    g.add(trail);

    return (size, r, e, t, p) => {
      const rad = Math.min(r.width * view.px * 0.3, 0.9);
      const H = r.height * view.px;
      helix.scale.set(rad * (0.6 + 0.4 * e), H, rad * (0.6 + 0.4 * e));
      helix.rotation.y = t * 0.35 + pointer.x * 0.4;
      const cy = r.top + r.height / 2;
      const toY = (py) => -(py - cy) * view.px;
      const st = stations[self];
      rows.forEach((row, i) => {
        const rr = toScreen(st.rowBoxes[i], st.scrollY);
        const yc = rr.top + Math.min(rr.height * 0.3, 40);
        const focus = 1 - Math.min(1, Math.abs(yc - view.h * 0.5) / (view.h * 0.45));
        nodes[i].position.set(0, toY(yc), 0.2);
        nodes[i].scale.setScalar(rad * (0.55 + 0.6 * focus) * (1 + 0.08 * Math.sin(t * 2 + i)));
        nodes[i].material.opacity = (0.3 + 0.5 * focus) * p;
      });
      const yv = Math.min(Math.max(view.h * 0.5, r.top), r.bottom);
      traveler.position.set(0, toY(yv), 0.3);
      traveler.scale.setScalar(rad * 0.9 * (1 + 0.15 * Math.sin(t * 3)));
      traveler.material.opacity = p;
      const a = trailGeo.attributes.position;
      a.setXYZ(0, 0, toY(r.top), 0.25);
      a.setXYZ(1, 0, toY(yv), 0.25);
      a.needsUpdate = true;
    };
  });

  /* Contact: a wireframe glass planet with rings, half behind the form */
  station("contact", (g, fade) => {
    const body = new THREE.Group();
    g.add(body);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), fade(glassMat()));
    globe.renderOrder = 1;
    body.add(globe);
    const pts = [];
    const P = (phi, th) => new THREE.Vector3(Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th)).multiplyScalar(1.004);
    for (let k = 1; k < 9; k++) {
      const phi = (k / 9) * Math.PI;
      for (let j = 0; j < 72; j++) pts.push(P(phi, (j / 72) * Math.PI * 2), P(phi, ((j + 1) / 72) * Math.PI * 2));
    }
    for (let m = 0; m < 12; m++) {
      const th = (m / 12) * Math.PI * 2;
      for (let j = 0; j < 36; j++) pts.push(P((j / 36) * Math.PI, th), P(((j + 1) / 36) * Math.PI, th));
    }
    const grid = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), fade(lineMat(0.3), 0.3));
    grid.renderOrder = 2;
    body.add(grid);
    const halo = new THREE.Sprite(fade(spriteMat(haloTex), 0.6));
    halo.scale.setScalar(5);
    body.add(halo);
    const tilt = new THREE.Group();
    tilt.rotation.set(Math.PI / 2 - 0.32, 0.05, -0.28);
    body.add(tilt);
    tilt.add(new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.01, 6, 200), fade(noFog(ringMat(0.6)), 0.6)));
    tilt.add(new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.005, 6, 200), fade(noFog(ringMat(0.22)), 0.22)));
    const sat = new THREE.Sprite(fade(spriteMat(dotTex)));
    sat.scale.setScalar(0.3);
    tilt.add(sat);
    const moonlet = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 16), fade(glassMat()));
    tilt.add(moonlet);
    return (size, r, e, t) => {
      body.scale.setScalar((size / 4.6) * (0.7 + 0.3 * e));
      body.rotation.set(pointer.y * 0.15, pointer.x * 0.25, 0);
      globe.rotation.y = grid.rotation.y = t * 0.08;
      globe.material.uniforms.uTime.value = t;
      moonlet.material.uniforms.uTime.value = t;
      const a = t * 0.6;
      sat.position.set(Math.cos(a) * 1.6, Math.sin(a) * 1.6, 0);
      const b = -t * 0.35 + 2;
      moonlet.position.set(Math.cos(b) * 2.05, Math.sin(b) * 2.05, 0);
    };
  });

  // page positions are cached (no layout reads per frame); the screen
  // rect is then just the cached box shifted by the scroll
  // offsets, not getBoundingClientRect: they ignore the reveal transforms
  const pageBox = (el) => {
    let top = 0, left = 0;
    for (let e = el; e; e = e.offsetParent) { top += e.offsetTop; left += e.offsetLeft; }
    return { left, top, width: el.offsetWidth, height: el.offsetHeight };
  };
  const toScreen = (b, sy) => ({
    left: b.left, width: b.width, height: b.height,
    top: b.top - sy, bottom: b.top - sy + b.height,
  });
  function measure() {
    for (const st of stations) {
      st.box = pageBox(st.el);
      if (st.rows) st.rowBoxes = st.rows.map(pageBox);
    }
  }
  window.addEventListener("load", measure);
  window.addEventListener("langchange", () => requestAnimationFrame(measure));
  // debounced: while the page loads the body resizes many times
  let measureT = 0;
  const remeasure = () => { clearTimeout(measureT); measureT = setTimeout(measure, 150); };
  if ("ResizeObserver" in window) new ResizeObserver(remeasure).observe(document.body);

  function updateStations(dt, t) {
    const k = Math.min(1, dt * 5);
    const sy = window.scrollY;
    for (const st of stations) {
      if (!st.box) measure();
      const r = toScreen(st.box, sy);
      st.rect = r;
      st.scrollY = sy;
      let target = 0;
      if (r.width > 0) {
        const overlap = Math.min(r.bottom, view.h) - Math.max(r.top, 0);
        target = smooth(0, Math.min(r.height * 0.25, 300), overlap);
      }
      st.p += (target - st.p) * (reducedMotion ? 1 : k);
      if (target === 0 && st.p < 0.004) { st.p = 0; st.group.visible = false; continue; }
      st.group.visible = true;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      st.group.position.set(
        (cx / view.w * 2 - 1) * tanHalf * ST_DEPTH * camera.aspect,
        -(cy / view.h * 2 - 1) * tanHalf * ST_DEPTH,
        -ST_DEPTH
      );
      for (const [m, base] of st.fades) {
        if (m.uniforms) m.uniforms.uOpacity.value = base * st.p;
        else m.opacity = base * st.p;
      }
      st.tick(Math.min(r.width, r.height) * view.px, r, easeOut(st.p), t, st.p);
    }
  }

  /* drifting dust for depth in every section (hidden in the hero) */
  const dustCount = lowPower ? 70 : 260;
  const dPos = new Float32Array(dustCount * 3);
  const dSize = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    dPos[i * 3] = rand() * 2 - 1;
    dPos[i * 3 + 1] = rand() * 2 - 1;
    dPos[i * 3 + 2] = 4 + rand() * 16; // depth
    dSize[i] = 0.6 + rand() * (rand() < 0.1 ? 3 : 1.4);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dPos, 3));
  dustGeo.setAttribute("aSize", new THREE.BufferAttribute(dSize, 1));
  const dustMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uScroll: { value: 0 }, uH: { value: 1 }, uTan: { value: tanHalf }, uAspect: { value: 1 },
      uFade: { value: 0 }, uTime: { value: 0 }, uPR: { value: renderer.getPixelRatio() }, uWarp: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      uniform float uScroll, uH, uTan, uAspect, uTime, uPR;
      varying float vA;
      void main() {
        float d = position.z;
        float hh = uTan * d * 1.1;
        // same world offset for every depth: perspective turns it into parallax
        float y = mod(position.y * hh + uScroll * 4.8 * uTan / uH + uTime * 0.04 + hh, 2.0 * hh) - hh;
        float x = position.x * hh * uAspect + sin(uTime * 0.2 + aSize * 9.0) * 0.15;
        vec4 mv = modelViewMatrix * vec4(x, y, -d, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPR * (36.0 / d);
        vA = (0.35 + 0.4 * sin(uTime * 0.8 + aSize * 20.0)) * smoothstep(21.0, 9.0, d);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uFade; uniform float uWarp;
      varying float vA;
      void main() {
        float c = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(vec3(0.72, 0.68, 1.0), pow(c, 1.8) * vA * uFade * (1.0 + uWarp * 1.5));
      }`,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  rig.add(dust);

  /* warp: light streaks that rush past the camera when the page is scrolled
     fast (a flick, a nav jump). Invisible, and skipped, the rest of the time. */
  const warpCount = lowPower ? 0 : 260;
  const wPos = new Float32Array(warpCount * 6);
  const wSeed = new Float32Array(warpCount * 2);
  for (let i = 0; i < warpCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = 2.5 + Math.pow(rand(), 0.7) * 6.5;
    const sd = rand();
    for (let k = 0; k < 2; k++) {
      wPos[i * 6 + k * 3] = Math.cos(a) * r;
      wPos[i * 6 + k * 3 + 1] = Math.sin(a) * r;
      wPos[i * 6 + k * 3 + 2] = k; // 0 = tail, 1 = head
      wSeed[i * 2 + k] = sd;
    }
  }
  const warpGeo = new THREE.BufferGeometry();
  warpGeo.setAttribute("position", new THREE.BufferAttribute(wPos, 3));
  warpGeo.setAttribute("aSeed", new THREE.BufferAttribute(wSeed, 1));
  const warpMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTravel: { value: 0 }, uWarp: { value: 0 }, uDir: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTravel, uWarp, uDir;
      varying float vA; varying float vEnd;
      void main() {
        float end = position.z;
        float z = -62.0 + fract(aSeed * 13.7 + uTravel * (0.6 + fract(aSeed * 7.3) * 0.8)) * 60.0;
        float len = (1.5 + 22.0 * uWarp) * (0.4 + fract(aSeed * 3.1) * 0.6);
        z -= (1.0 - end) * len * uDir;
        vec4 mv = modelViewMatrix * vec4(position.xy, z, 1.0);
        gl_Position = projectionMatrix * mv;
        vEnd = uDir > 0.0 ? end : 1.0 - end;
        vA = uWarp * smoothstep(-62.0, -42.0, z) * smoothstep(-1.0, -7.0, z);
      }`,
    fragmentShader: /* glsl */ `
      varying float vA; varying float vEnd;
      void main() {
        vec3 c = mix(vec3(0.49, 0.42, 1.0), vec3(1.0), vEnd);
        gl_FragColor = vec4(c, min(1.0, vA * 1.4 * (0.15 + 0.85 * vEnd)));
      }`,
  });
  const warpLines = new THREE.LineSegments(warpGeo, warpMat);
  warpLines.frustumCulled = false;
  warpLines.visible = false;
  warpLines.renderOrder = -1;
  rig.add(warpLines);
  const warpVignette = document.querySelector(".warp-vignette");

  await yieldTask();

  /* ---------- layout ---------- */
  const heroBase = new THREE.Vector3();
  let heroScale = 1;

  function layout() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    if (isSmall()) {
      heroBase.set(0, 1.85, -1.5);
      heroScale = Math.min(0.82, 0.55 + camera.aspect * 0.35);
    } else {
      // keep the sphere in the right half regardless of aspect
      const halfW = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camBase.z * camera.aspect;
      // the copy sits on the reading-start side, so the sphere takes the other one
      const side = document.documentElement.dir === "rtl" ? -1 : 1;
      heroBase.set(side * Math.min(halfW * 0.5, 3.9), 0.55, 0);
      heroScale = 1;
    }
    floorGlow.position.set(heroBase.x, terrain.position.y + 0.25, heroBase.z - 1);
    view.w = w;
    view.h = h;
    view.px = (2 * tanHalf * ST_DEPTH) / h;
    dustMat.uniforms.uH.value = h;
    dustMat.uniforms.uAspect.value = camera.aspect;
  }
  layout();
  window.addEventListener("resize", layout);
  window.addEventListener("langchange", layout);

  /* ---------- input ---------- */
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  if (!reducedMotion) {
    window.addEventListener("pointermove", (e) => {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
    }, { passive: true });
  }

  let scrollP = 0;
  const readScroll = () => {
    scrollP = Math.min(window.scrollY / window.innerHeight, 2);
    if (veil) veil.style.opacity = (Math.min(scrollP, 1) * 0.3).toFixed(3);
  };
  window.addEventListener("scroll", readScroll, { passive: true });
  readScroll();

  /* ---------- intro ---------- */
  let introStart = reducedMotion ? -1e9 : null;
  const INTRO = 2.2;
  const beginIntro = () => { if (introStart === null) introStart = performance.now(); };
  window.addEventListener("intro:start", beginIntro);
  // the page may already be revealed if this module loaded late (slow network)
  if (document.documentElement.classList.contains("is-ready")) beginIntro();
  const easeOut = (t) => 1 - Math.pow(1 - t, 4);

  /* ---------- loop ---------- */
  const clock = new THREE.Clock();
  let time = 0;
  const lookTarget = new THREE.Vector3();
  let running = true;
  const FOV = camera.fov;
  let warp = 0, warpDir = 1, warpTravel = 0, lastScrollY = window.scrollY, lastVignette = "";

  document.addEventListener("visibilitychange", () => {
    running = !document.hidden;
    if (running) { clock.getDelta(); fStart = 0; slowRuns = 0; lastScrollY = window.scrollY; requestAnimationFrame(tick); }
  });

  // phones: no frame while the chat sheet or the terminal covers the scene,
  // and 30 fps while nothing moves (no scroll or touch for 2 s)
  let lastActive = performance.now();
  let oddFrame = false;
  if (lowPower) {
    const wake = () => { lastActive = performance.now(); };
    for (const ev of ["scroll", "touchstart", "touchmove", "pointermove"]) window.addEventListener(ev, wake, { passive: true });
  }
  const skipFrame = () => {
    if (!lowPower || !shown) return false;
    const covered = document.body.classList.contains("chat-open") || document.documentElement.classList.contains("term-open");
    if (!covered) {
      const idle = performance.now() - lastActive > 2000 && warp === 0 && introStart !== null && performance.now() - introStart > INTRO * 1000;
      if (!idle) return false;
      oddFrame = !oddFrame;
      if (!oddFrame) return false;
    }
    fStart = 0; // these frames say nothing about render cost
    return true;
  };

  function tick() {
    if (!running) return;
    if (skipFrame()) { requestAnimationFrame(tick); return; }
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!reducedMotion) time += dt;

    let intro = 1;
    if (introStart === null) intro = 0;
    else intro = easeOut(Math.min((performance.now() - introStart) / 1000 / INTRO, 1));

    // warp: how fast the page is moving, in screen heights per second
    const sy = window.scrollY;
    if (dt > 0 && !reducedMotion) {
      const dy = sy - lastScrollY;
      const v = Math.abs(dy) / view.h / dt;
      const target = smooth(1.2, 5, v);
      warp += (target - warp) * Math.min(1, dt * (target > warp ? 10 : 2.6));
      if (Math.abs(dy) > 1) warpDir += ((dy > 0 ? 1 : -1) - warpDir) * Math.min(1, dt * 6);
      warpTravel += dt * (0.02 + warp * 1.4) * Math.sign(warpDir || 1);
    }
    lastScrollY = sy;
    if (warp < 0.003) warp = 0;

    pointer.x += (pointer.tx - pointer.x) * 0.045;
    pointer.y += (pointer.ty - pointer.y) * 0.045;

    // camera: intro dolly + pointer parallax + scroll rise
    const s = scrollP;
    camera.position.set(
      camBase.x + pointer.x * 0.55,
      camBase.y - pointer.y * 0.3 + s * 1.6 + (1 - intro) * 1.2,
      camBase.z + (1 - intro) * 7 - s * 1.2 - warp * 0.6
    );
    lookTarget.set(pointer.x * 0.15, -s * 1.4 - (1 - intro) * 0.6, 0);
    camera.lookAt(lookTarget);

    // hero
    const bob = Math.sin(time * 0.8) * 0.12;
    hero.position.set(heroBase.x, heroBase.y + bob + s * 2.2, heroBase.z);
    const sc = heroScale * (0.55 + 0.45 * intro);
    hero.scale.setScalar(sc);
    sphere.rotation.y = time * 0.12;
    glyph.quaternion.copy(camera.quaternion);
    glyph.rotateY(pointer.x * 0.25);
    glyph.rotateX(pointer.y * 0.18);
    glyph.material.opacity = intro;
    ringTilt.rotation.z = 0.2 + time * 0.06;
    ringTilt.rotation.x = Math.PI / 2 - 0.3 + pointer.y * 0.06;
    const a = time * 0.55;
    spark.position.set(Math.cos(a) * 2.45, Math.sin(a) * 2.45, 0);
    sphereMat.uniforms.uTime.value = time;
    sphereLight.intensity = 28 + Math.sin(time * 1.3) * 5;
    halo.material.opacity = 0.45 + 0.1 * Math.sin(time * 1.1);

    // rocks drift
    for (const r of rocks) {
      const u = r.userData;
      r.position.x = u.base.x - pointer.x * 0.25 * u.depth;
      r.position.y = u.base.y + Math.sin(time * 0.6 + u.phase) * u.amp + pointer.y * 0.15 * u.depth + s * 0.8 * u.depth;
      r.rotation.x += u.spin.x * dt;
      r.rotation.y += u.spin.y * dt;
      r.rotation.z += u.spin.z * dt;
    }

    stars.rotation.y = time * 0.006;
    starMat.uniforms.uTime.value = time;
    floorGlow.material.opacity = 0.32 * (0.9 + 0.1 * Math.sin(time * 1.3));

    // the hero set is off screen and behind the veil: don't pay for it
    const heroOn = s < 1.3;
    if (hero.visible !== heroOn) {
      hero.visible = terrain.visible = floorGlow.visible = heroOn;
      for (const r of rocks) r.visible = heroOn;
    }

    // lower sections
    updateStations(dt, time);
    dustMat.uniforms.uScroll.value = window.scrollY;
    dustMat.uniforms.uTime.value = time;
    dustMat.uniforms.uFade.value = smooth(0.35, 1.1, window.scrollY / view.h);

    rig.position.copy(camera.position);
    rig.quaternion.copy(camera.quaternion);
    warpMat.uniforms.uWarp.value = warp;
    warpMat.uniforms.uTravel.value = warpTravel;
    warpMat.uniforms.uDir.value = warpDir >= 0 ? 1 : -1;
    warpLines.visible = warp > 0.01;
    starMat.uniforms.uWarp.value = warp;
    dustMat.uniforms.uWarp.value = warp;
    if (warpVignette) {
      const o = (warp * 0.55).toFixed(2);
      if (o !== lastVignette) { warpVignette.style.opacity = o; lastVignette = o; }
    }

    renderer.clear();
    // the field of view punches out with the warp for the world only: the
    // stations stay locked to their page anchors
    const fov = FOV + warp * 14;
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
    renderer.render(scene, camera);
    if (camera.fov !== FOV) { camera.fov = FOV; camera.updateProjectionMatrix(); }
    renderer.clearDepth();
    renderer.render(overlay, camera);
    adapt(performance.now() / 1000);
    if (!shown) { shown = true; canvas.classList.add("is-on"); }
    requestAnimationFrame(tick);
  }

  // automatic quality: keep frames under ~22 ms by trading resolution
  let fFrames = 0, fStart = 0, fastRuns = 0, slowRuns = 0, adaptFrom = 0;
  const SLOW_MS = lowPower ? 34 : 22;
  const FAST_MS = lowPower ? 20 : 12;
  function adapt(now) {
    // the first seconds (shader warm-up, intro) are not representative
    if (!adaptFrom) adaptFrom = now + 3.5;
    if (now < adaptFrom) return;
    if (!fStart) { fStart = now; fFrames = 0; return; }
    fFrames++;
    const span = now - fStart;
    if (span < 1) return;
    const ms = (span * 1000) / fFrames;
    fStart = now; fFrames = 0;
    let next = pixelRatio;
    if (ms > SLOW_MS && pixelRatio > 0.75) {
      fastRuns = 0;
      if (++slowRuns >= 2) { next = Math.max(0.75, pixelRatio * 0.85); slowRuns = 0; }
    } else if (ms < FAST_MS && pixelRatio < maxPR) {
      slowRuns = 0;
      if (++fastRuns >= 3) { next = Math.min(maxPR, pixelRatio / 0.85); fastRuns = 0; }
    } else { fastRuns = 0; slowRuns = 0; }
    if (Math.abs(next - pixelRatio) > 0.01) {
      pixelRatio = next;
      renderer.setPixelRatio(pixelRatio);
      starMat.uniforms.uPR.value = pixelRatio;
      dustMat.uniforms.uPR.value = pixelRatio;
      layout();
    }
  }

  let shown = false;
  const go = () => {
    requestAnimationFrame(tick);
    window.dispatchEvent(new CustomEvent("scene:ready", { detail: { ok: true } }));
  };
  // compile shaders off the main thread where the browser supports it,
  // so the first frame doesn't freeze the page
  // (with a timeout: never let a slow or stuck compile keep the scene hidden)
  let went = false;
  const goOnce = () => { if (!went) { went = true; go(); } };
  if (renderer.compileAsync) {
    Promise.all([renderer.compileAsync(scene, camera), renderer.compileAsync(overlay, camera)]).catch(() => {}).then(goOnce);
    setTimeout(goOnce, 1500);
  } else {
    goOnce();
  }
}

const fail = () => {
  document.documentElement.classList.add("no-webgl");
  window.dispatchEvent(new CustomEvent("scene:ready", { detail: { ok: false } }));
};

/* ---------- boot ----------
   The 3D is decoration: it never competes with the page's first render.
   It starts on the visitor's first interaction (mouse move, touch, scroll,
   key), so the page is shown at once with the CSS gradient behind it.
   three.js is prefetched at idle so that start is quick.
   - mouse/trackpad: a first mouse move comes almost immediately; if the
     visitor does not move at all, it still starts a few seconds after load
   - touch screens: only on the first touch/scroll (saves phone CPU/battery) */
let booted = false;
function boot() {
  if (booted) return;
  booted = true;
  import(THREE_URL)
    .then((mod) => {
      THREE = mod;
      ACCENT = new THREE.Color("#3b82f6");
      BG = new THREE.Color("#0b1120");
      return start();
    })
    .catch((err) => {
      console.error("3D scene: could not start", err);
      fail();
    });
}

const idle = (fn, timeout) =>
  "requestIdleCallback" in window ? requestIdleCallback(fn, { timeout }) : setTimeout(fn, 200);
const afterLoad = (fn) =>
  document.readyState === "complete" ? fn() : window.addEventListener("load", fn, { once: true });

if (!canvas) {
  fail();
} else if (!allow3D) {
  // Respect reduced-motion/save-data: keep the static CSS background, skip WebGL.
  fail();
} else {
  const touch = window.matchMedia("(pointer: coarse)").matches;
  const events = ["pointerdown", "touchstart", "wheel", "scroll", "keydown"];
  const onFirst = () => {
    events.forEach((e) => window.removeEventListener(e, onFirst, true));
    boot();
  };
  events.forEach((e) => window.addEventListener(e, onFirst, { capture: true, passive: true }));
  afterLoad(() => {
    idle(() => {
      const l = document.createElement("link");
      l.rel = "prefetch";
      l.as = "script";
      l.crossOrigin = "anonymous";
      l.href = THREE_URL;
      document.head.appendChild(l);
    }, 3000);
    // Desktop fallback: start when idle instead of on raw mousemove (avoids hitch).
    if (!touch) setTimeout(() => idle(boot, 2500), 3500);
  });
}
})();

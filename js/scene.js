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
    g.shadowColor = "rgba(124,108,255,1)";
    g.shadowBlur = 40;
    g.fillStyle = "#8f82ff";
    g.fillText("</>", size / 2, size / 2 + 6);
    g.shadowBlur = 14;
    g.fillStyle = "#b9b0ff";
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

function start() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, powerPreference: "high-performance" });
  } catch (e) {
    document.documentElement.classList.add("no-webgl");
    window.dispatchEvent(new CustomEvent("scene:ready", { detail: { ok: false } }));
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, lowPower ? 1.25 : 1.75));
  renderer.setClearColor(BG, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(BG, 0.042);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  const camBase = new THREE.Vector3(0, 0.35, 11);
  camera.position.copy(camBase);

  /* lights */
  scene.add(new THREE.AmbientLight(0x2a2650, 0.35));
  const rim = new THREE.DirectionalLight(0x7c6cff, 4.2);
  rim.position.set(6, 4, -7);
  scene.add(rim);
  const key = new THREE.DirectionalLight(0xc8ccff, 0.6);
  key.position.set(-6, 7, 8);
  scene.add(key);
  const under = new THREE.DirectionalLight(0x5b4bf0, 0.5);
  under.position.set(0, -3, 4);
  scene.add(under);

  /* ----- hero group: sphere + ring + glyph ----- */
  const hero = new THREE.Group();
  scene.add(hero);

  const sphereR = 1.35;
  const sphereMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: { uColor: { value: ACCENT }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime;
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
        gl_FragColor = vec4(col, a);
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
      map: radialTexture("rgba(124,108,255,0.55)"),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.55,
    })
  );
  halo.scale.setScalar(7.5);
  halo.renderOrder = 0;
  hero.add(halo);

  const sphereLight = new THREE.PointLight(0x7c6cff, 30, 12, 1.8);
  hero.add(sphereLight);

  const ringTilt = new THREE.Group();
  ringTilt.rotation.set(Math.PI / 2 - 0.3, 0.12, 0.2);
  hero.add(ringTilt);

  const ringMat = (opacity) =>
    new THREE.MeshBasicMaterial({
      color: 0xa79bff,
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
      map: radialTexture("rgba(225,220,255,1)", "rgba(124,108,255,0)", 128),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    })
  );
  spark.scale.setScalar(0.32);
  spark.renderOrder = 4;
  ringTilt.add(spark);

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

  const rocks = rockDefs.map(([x, y, z, s, k], i) => {
    const m = new THREE.Mesh(makeRock(i * 7.31 + 3, s > 0.5 ? 3 : 2), rockMat);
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

  /* ----- terrain ----- */
  const segX = lowPower ? 110 : 180;
  const segZ = lowPower ? 60 : 96;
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
      map: radialTexture("rgba(124,108,255,0.6)"),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      opacity: 0.35,
    })
  );
  floorGlow.rotation.x = -Math.PI / 2;
  scene.add(floorGlow);

  /* ----- stars ----- */
  const starCount = lowPower ? 900 : 1800;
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
    uniforms: { uTime: { value: 0 }, uPR: { value: renderer.getPixelRatio() } },
    vertexShader: /* glsl */ `
      attribute float aSize; attribute float aPhase;
      uniform float uTime; uniform float uPR;
      varying float vA; varying float vBig;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPR * (60.0 / -mv.z) * 1.6;
        vA = 0.45 + 0.55 * sin(uTime * (0.6 + fract(aPhase) * 1.4) + aPhase);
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
    if (veil) veil.style.opacity = (Math.min(scrollP, 1) * 0.5).toFixed(3);
  };
  window.addEventListener("scroll", readScroll, { passive: true });
  readScroll();

  /* ---------- intro ---------- */
  let introStart = reducedMotion ? -1e9 : null;
  const INTRO = 3.2;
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

  document.addEventListener("visibilitychange", () => {
    running = !document.hidden;
    if (running) { clock.getDelta(); requestAnimationFrame(tick); }
  });

  function tick() {
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!reducedMotion) time += dt;

    let intro = 1;
    if (introStart === null) intro = 0;
    else intro = easeOut(Math.min((performance.now() - introStart) / 1000 / INTRO, 1));

    pointer.x += (pointer.tx - pointer.x) * 0.045;
    pointer.y += (pointer.ty - pointer.y) * 0.045;

    // camera: intro dolly + pointer parallax + scroll rise
    const s = scrollP;
    camera.position.set(
      camBase.x + pointer.x * 0.55,
      camBase.y - pointer.y * 0.3 + s * 1.6 + (1 - intro) * 1.2,
      camBase.z + (1 - intro) * 7 - s * 1.2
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

    renderer.render(scene, camera);
    if (!shown) { shown = true; canvas.classList.add("is-on"); }
    requestAnimationFrame(tick);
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
    renderer.compileAsync(scene, camera).catch(() => {}).then(goOnce);
    setTimeout(goOnce, 1500);
  } else {
    goOnce();
  }
}

const fail = () => {
  document.documentElement.classList.add("no-webgl");
  window.dispatchEvent(new CustomEvent("scene:ready", { detail: { ok: false } }));
};

if (!canvas) {
  fail();
} else {
  import(THREE_URL)
    .then((mod) => {
      THREE = mod;
      ACCENT = new THREE.Color("#7c6cff");
      BG = new THREE.Color("#05060c");
      start();
    })
    .catch((err) => {
      console.error("3D scene: could not load three.js", err);
      fail();
    });
}
})();

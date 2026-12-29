/* Robot Run: the site's robot jumps over bugs. One control: jump
   (twice for a double jump; landing on a bug squashes it).
   Loaded on first use by js/terminal.js (command: play), drawn on a small
   canvas inside the terminal window; styles are in css/terminal.css. */
(() => {
  "use strict";

  const BEST_KEY = "sif_run_best";
  const VIEW_H = 240;
  const GROUND = 204;
  const ROBOT_X = 52;
  const ROBOT_W = 34; // hit box, a little smaller than the drawing
  const ROBOT_H = 48;
  const GRAVITY = 2200;
  const JUMP = 780;
  const JUMP_AIR = 640;
  const BOUNCE = 600;
  const BOUNCE_TIME = 2 * BOUNCE / GRAVITY;
  const SPEED_MIN = 330;
  const SPEED_MAX = 680;
  const POWER_TIME = 5;
  const SIZES = { bug: [36, 26], fly: [36, 24], 404: [40, 42], error: [58, 38] };
  const C = { gold: "#f2b33d", soft: "#ffd98a", mint: "#7ee0b5", red: "#ff8a8a", dark: "#051814" };

  /* the parcours along the road, oldest first: [timeline key, badge] in
     js/i18n.js, so the texts are always those of the page */
  const STEPS = [["t6", "education"], ["t4", "education"], ["t5", "internship"], ["t1", "education"], ["t3", "distinction"], ["t2", "internship"]];
  const readSteps = (s) => {
    const t = (k) => window.i18n.t(`timeline.${k}`);
    return [
      ...STEPS.map(([k, badge]) => {
        const date = t(`${k}_date`);
        return { date, year: (date.match(/20\d\d/) || [""])[0], title: t(`${k}_title`), place: t(`${k}_place`), badge: t(`badge_${badge}`) };
      }),
      { date: "", year: "?", ...s.next },
    ];
  };

  const STR = {
    fr: {
      title: "Robot Run",
      rule: "Sautez sur les bugs pour les écraser. Évitez les panneaux 404 et les erreurs. En route, vous croiserez mon parcours.",
      how: "Touchez l'écran, cliquez ou appuyez sur Espace pour sauter. Deux fois : double saut.",
      sound: ["Son : non", "Son : oui"],
      start: "Jouer", again: "Rejouer", projects: "Voir mes projets", contact: "Me contacter",
      score: "Score", best: "Record", record: "Nouveau record !", canvas: "Jeu : le robot court et saute par-dessus les bugs",
      power: "INVINCIBLE", fast: "Plus vite !",
      steps: "Mon parcours", more: "Rejouez pour voir la suite.",
      next: { title: "Prochaine étape : votre équipe ?", place: "Je suis disponible immédiatement.", badge: "À suivre" },
      dead: {
        bug: ["Ce n'est pas un bug, c'est une fonctionnalité.", "Pourtant, ça marchait sur ma machine.", "Mise en production un vendredi soir…"],
        404: ["404 : robot introuvable.", "La page n'existe pas. Le mur, si."],
        error: ["Tué par un point-virgule manquant.", "Avez-vous essayé d'éteindre et de rallumer ?", "Erreur ligne 1. Le fichier est vide."],
      },
    },
    en: {
      title: "Robot Run",
      rule: "Jump on the bugs to squash them. Avoid the 404 signs and the errors. My journey is along the road.",
      how: "Tap, click or press Space to jump. Twice: double jump.",
      sound: ["Sound: off", "Sound: on"],
      start: "Play", again: "Play again", projects: "See my projects", contact: "Contact me",
      score: "Score", best: "Best", record: "New record!", canvas: "Game: the robot runs and jumps over bugs",
      power: "INVINCIBLE", fast: "Faster!",
      steps: "My journey", more: "Play again to see the rest.",
      next: { title: "Next stop: your team?", place: "I am available immediately.", badge: "Up next" },
      dead: {
        bug: ["It's not a bug, it's a feature.", "But it worked on my machine.", "Deployed on a Friday evening…"],
        404: ["404: robot not found.", "The page doesn't exist. The wall does."],
        error: ["Killed by a missing semicolon.", "Have you tried turning it off and on again?", "Error on line 1. The file is empty."],
      },
    },
    ar: {
      title: "الروبوت العدّاء",
      rule: "اقفز على الحشرات لتسحقها، وتجنب لوحات 404 ونوافذ الخطأ. وعلى الطريق ستكتشف مسيرتي.",
      how: "المس الشاشة أو انقر أو اضغط على زر المسافة للقفز. مرتين: قفزة مزدوجة.",
      sound: ["الصوت: لا", "الصوت: نعم"],
      start: "العب", again: "العب مجدداً", projects: "مشاهدة مشاريعي", contact: "تواصل معي",
      score: "النتيجة", best: "الرقم القياسي", record: "رقم قياسي جديد!", canvas: "لعبة: الروبوت يجري ويقفز فوق الأخطاء",
      power: "لا يُقهر", fast: "أسرع!",
      steps: "مسيرتي", more: "العب مجدداً لترى البقية.",
      next: { title: "المحطة القادمة: فريقكم؟", place: "أنا متاح فوراً.", badge: "يتبع" },
      dead: {
        bug: ["هذا ليس خطأ، بل ميزة.", "لكنه كان يعمل على جهازي.", "نشر المشروع مساء الجمعة…"],
        404: ["404: الروبوت غير موجود.", "الصفحة غير موجودة، لكن الجدار موجود."],
        error: ["قضت عليه فاصلة منقوطة ناقصة.", "هل جربت إطفاءه وتشغيله من جديد؟", "خطأ في السطر 1. الملف فارغ."],
      },
    },
  };

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const rand = (a, b) => a + Math.random() * (b - a);
  /* sky [top, bottom] and lit windows: one per step of the parcours */
  const SKIES = [
    ["#0b2a3a", "#1d5a5a", "#ffd98a"], ["#123a4a", "#c98a4a", "#fff3c4"], ["#0f4a52", "#3fa88a", "#eafff5"], ["#143a5a", "#5aa0b8", "#ffffff"],
    ["#3a1f3f", "#d9694a", "#ffe3a0"], ["#1a1440", "#6a3f8a", "#ffd98a"], ["#3a2a08", "#e0a030", "#fff8dc"],
  ];
  const readBest = () => { try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; } };
  const saveBest = (n) => { try { localStorage.setItem(BEST_KEY, n); } catch { /* private mode */ } };
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  /* ---------- rules (no drawing here) ---------- */
  // step: how many flags of the parcours are already passed
  const newRun = (viewW, step = 0) => ({
    viewW, t: 0, dist: 0, score: 0, speed: SPEED_MIN, y: 0, vy: 0, wantJump: 0, power: 0, happy: 0,
    foes: [], items: [], bits: [], notes: [], nextFoe: 0.9, nextItem: 1.6, nextPower: rand(10, 14), level: 0, dead: null,
    signs: [], step, nextSign: 1.2, planted: step, airJump: true, combo: 0, squash: 0, shake: 0, deadFor: 0,
    fx: [], // sounds to play: the rules never touch the audio
  });
  const say = (g, text, x, y, color) => g.notes.push({ text, x, y, color, life: 1 });
  const burst = (g, x, y, color) => {
    for (let i = 0; i < 12; i++) g.bits.push({ x, y, vx: rand(-160, 160), vy: rand(-260, -40), color, life: 0.6 });
  };

  function step(g, dt, s) {
    g.t += dt;
    g.speed = Math.min(SPEED_MAX, SPEED_MIN + g.t * 7);
    const move = g.speed * dt * (g.power ? 1.4 : 1); // the golden ; is a rush
    g.dist += move;
    g.score += dt * 10;
    g.power = Math.max(0, g.power - dt);
    g.happy = Math.max(0, g.happy - dt);
    if (Math.floor(g.t / 15) > g.level) {
      g.level++;
      say(g, s.fast, g.viewW / 2, 70, C.soft);
    }

    // a press just before landing still counts
    g.wantJump = Math.max(0, g.wantJump - dt);
    if (g.wantJump && g.y === 0) { g.vy = JUMP; g.wantJump = 0; g.airJump = true; g.fx.push("jump"); }
    else if (g.wantJump && g.airJump && (g.vy > 0 || g.y > 26)) {
      g.vy = JUMP_AIR; g.wantJump = 0; g.airJump = false; g.fx.push("jump2");
      burst(g, ROBOT_X, GROUND - g.y, C.mint);
    }
    const falling = g.y > 0;
    g.vy -= GRAVITY * dt;
    g.y = Math.max(0, g.y + g.vy * dt);
    if (g.y === 0) {
      g.vy = 0;
      g.combo = 0;
      if (falling) g.squash = 0.14;
    }
    g.squash = Math.max(0, g.squash - dt);
    g.shake = Math.max(0, g.shake - dt);

    g.nextFoe -= dt;
    if (g.nextFoe <= 0) {
      const kind = pick(g.t < 5 ? ["bug", "bug", 404] : ["bug", "bug", "fly", "fly", 404, "error"]);
      const [w, h] = SIZES[kind];
      g.foes.push({ kind, w, h, x: g.viewW + 20, y: kind === "fly" ? 62 : 0, walk: kind === "bug" ? 35 : 0 });
      // a train of bugs, each one where the bounce on the last one lands
      const train = kind === "bug" && Math.random() < 0.45 ? pick([1, 2, 3]) : 0;
      for (let i = 1; i <= train; i++) g.foes.push({ kind, w, h, x: g.viewW + 20 + i * BOUNCE_TIME * (g.speed + 35), y: 0, walk: 35 });
      g.nextFoe = rand(Math.max(0.85, 1.1 - g.t / 200), 1.9 - Math.min(0.6, g.t / 90)) + train * BOUNCE_TIME;
    }
    g.nextItem -= dt;
    if (g.nextItem <= 0) {
      const gold = g.t > g.nextPower; // takes the place of a coffee
      if (gold) g.nextPower = g.t + rand(18, 28);
      const x = g.viewW + 20;
      if (gold) g.items.push({ gold, x, y: 90 });
      else if (Math.random() < 0.5) [60, 100, 118, 100, 60].forEach((y, i) => g.items.push({ x: x + i * 38, y })); // along a jump
      else [22, 22, 22].forEach((y, i) => g.items.push({ x: x + i * 34, y }));
      g.nextItem = rand(1.4, 2.6);
    }

    g.nextSign -= dt;
    if (g.nextSign <= 0 && g.planted <= STEPS.length) {
      g.signs.push({ n: g.planted++, x: g.viewW + 50 });
      g.nextSign = 6; // time to read one before the next
    }
    for (const p of g.signs) {
      p.x -= move;
      if (p.n === g.step && p.x < ROBOT_X) { g.step++; g.happy = 0.7; g.score += 100; g.fx.push("step"); burst(g, p.x, GROUND - 90, C.mint); }
    }
    g.signs = g.signs.filter((p) => p.x > -60);

    for (const f of g.foes) f.x -= move + f.walk * dt;
    for (const i of g.items) {
      i.x -= move;
      if (g.power && i.x < ROBOT_X + 170) { i.x += (ROBOT_X - i.x) * dt * 9; i.y += (g.y + 24 - i.y) * dt * 9; } // magnet
    }
    for (const b of g.bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 700 * dt; b.life -= dt; }
    for (const n of g.notes) { n.y -= 34 * dt; n.life -= dt; }

    const left = ROBOT_X - ROBOT_W / 2;
    const right = ROBOT_X + ROBOT_W / 2;
    g.items = g.items.filter((i) => {
      if (i.x + 12 > left && i.x - 12 < right && i.y + 12 > g.y && i.y - 12 < g.y + ROBOT_H) {
        g.happy = 0.7;
        g.score += i.gold ? 100 : 20;
        g.fx.push(i.gold ? "power" : "coffee");
        if (i.gold) {
          g.power = POWER_TIME;
          say(g, s.power, g.viewW / 2, 70, C.soft);
          burst(g, i.x, GROUND - i.y, C.gold);
        }
        return false;
      }
      return i.x > -30;
    });
    g.foes = g.foes.filter((f) => {
      if (f.x + 5 < right && f.x + f.w - 5 > left && g.y < f.y + f.h - 5 && g.y + ROBOT_H > f.y + 5) {
        const soft = f.kind === "bug" || f.kind === "fly";
        // just landed right in front of a bug: be kind, it still counts
        const stomp = soft && ((g.vy < 0 && g.y > f.y + 4) || (f.kind === "bug" && g.squash > 0.05));
        if (!g.power && !stomp) {
          g.dead = f.kind;
          g.vy = 520;
          g.shake = 0.35;
          g.fx.push("dead");
          return true;
        }
        if (stomp) { g.vy = BOUNCE; g.airJump = true; }
        g.combo++;
        const points = 30 * g.combo;
        g.score += points;
        g.shake = 0.1;
        g.fx.push(`hit${Math.min(5, g.combo)}`);
        say(g, g.combo > 1 ? `+${points} x${g.combo}` : `+${points}`, f.x + 20, GROUND - f.y - f.h - 18, g.combo > 1 ? C.soft : C.mint);
        burst(g, f.x + f.w / 2, GROUND - f.y - f.h / 2, C.red);
        return false;
      }
      return f.x > -80;
    });
    g.bits = g.bits.filter((b) => b.life > 0);
    g.notes = g.notes.filter((n) => n.life > 0);
  }

  // after a hit the robot hops and falls off the road
  function fall(g, dt) {
    g.deadFor += dt;
    g.shake = Math.max(0, g.shake - dt);
    g.vy -= GRAVITY * dt;
    g.y += g.vy * dt;
    for (const b of g.bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 700 * dt; b.life = Math.max(0, b.life - dt); }
  }

  /* ---------- sounds: short beeps made by the browser, no file ---------- */
  let audio = null;
  let soundOn = false; // off until the visitor asks for it
  const TONES = {
    jump: [300, 560, 0.1], jump2: [460, 820, 0.1], coffee: [880, 1180, 0.06], step: [520, 1040, 0.28], power: [300, 1200, 0.45], dead: [320, 60, 0.5],
    hit1: [240, 120, 0.09], hit2: [340, 170, 0.09], hit3: [440, 220, 0.1], hit4: [560, 280, 0.1], hit5: [700, 350, 0.12],
  };
  function beep(name) {
    if (!soundOn || !audio) return;
    const [from, to, time] = TONES[name];
    const now = audio.currentTime;
    const osc = audio.createOscillator();
    const vol = audio.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(to, now + time);
    vol.gain.setValueAtTime(0.05, now);
    vol.gain.exponentialRampToValueAtTime(0.001, now + time);
    osc.connect(vol).connect(audio.destination);
    osc.start(now);
    osc.stop(now + time);
  }

  /* ---------- drawing ---------- */
  const line = (c, color, w, ...p) => {
    c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
    c.stroke();
  };
  const disc = (c, color, x, y, r) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
  const box = (c, fill, stroke, x, y, w, h, r) => {
    c.beginPath(); c.roundRect(x, y, w, h, r);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 2; c.stroke(); }
  };
  const label = (c, text, x, y, size, color, align = "center") => {
    c.font = `700 ${size}px "JetBrains Mono", "IBM Plex Sans Arabic", monospace`;
    c.textAlign = align; c.fillStyle = color; c.fillText(text, x, y);
  };

  function drawRobot(c, g) {
    const air = g.y > 0;
    const legs = Math.sin(g.dist / 13) * 7;
    const main = g.power ? (g.power < 1.2 && Math.floor(g.t * 10) % 2 ? C.gold : "#fff3c4") : C.gold;
    c.save();
    c.translate(ROBOT_X, GROUND - g.y);
    // legs
    const flat = g.squash / 0.14; // squashed on landing, stretched on the way up
    if (g.dead) c.rotate(-g.deadFor * 5);
    else if (!reducedMotion) c.scale(1 + flat * 0.16, 1 - flat * 0.16 + (air && g.vy > 200 ? 0.07 : 0));
    if (g.dead) { line(c, main, 4, -7, -9, -13, -2); line(c, main, 4, 7, -9, 13, -2); }
    else if (air) { line(c, main, 4, -7, -10, -11, -4); line(c, main, 4, 7, -10, 3, -3); }
    else { line(c, main, 4, -6, -9, -6 + legs, -2); line(c, main, 4, 6, -9, 6 - legs, -2); }
    c.translate(0, -30);
    c.rotate(g.dead ? -0.35 : air ? Math.max(-0.22, Math.min(0.2, -g.vy / 3200)) : 0);
    if (g.power) disc(c, "rgba(255, 217, 138, 0.25)", 0, 0, 31);
    // antenna, ears, arm
    line(c, main, 2.5, 0, -21, air ? -5 : 0, -29);
    disc(c, C.soft, air ? -5 : 0, -31, 4);
    box(c, "#865e09", main, -25, -7, 6, 14, 3);
    line(c, main, 4, 19, 3, 27, air || g.happy ? -9 : 8);
    // head
    disc(c, main, 0, 0, 22);
    disc(c, "#0f3129", 0, 0, 20);
    disc(c, C.dark, 1, 0, 17);
    // face, turned to the road
    c.lineCap = "round";
    for (const x of [-4, 9]) {
      if (g.dead) { line(c, C.red, 3, x - 3.5, -6, x + 3.5, 1); line(c, C.red, 3, x + 3.5, -6, x - 3.5, 1); }
      else if (g.happy) line(c, C.soft, 3, x - 4, 0, x, -5, x + 4, 0);
      else if (air) disc(c, C.soft, x, -3, 5);
      else if (g.t % 3 > 2.88) line(c, C.soft, 3, x - 3, -2, x + 3, -2);
      else box(c, C.soft, null, x - 3, -8, 6, 11, 3);
    }
    if (g.dead) line(c, C.mint, 2.5, -1, 9, 2, 7, 5, 9);
    else if (air) disc(c, C.mint, 3, 8, 3);
    else line(c, C.mint, 2.5, -1, 7, 2, 9, 6, 7);
    c.restore();
  }

  function drawFoe(c, f, t) {
    const y = GROUND - f.h - (f.y || 0);
    if (f.kind === "fly") {
      const flap = Math.sin(t * 40) * 7;
      const mx = f.x + 18;
      c.fillStyle = "rgba(255, 255, 255, 0.55)";
      for (const d of [-4, 8]) { c.beginPath(); c.ellipse(mx + d, y - 1, 5, 9 + flap / 2, d / 14, 0, 7); c.fill(); }
      c.fillStyle = "#b06fd0"; c.beginPath(); c.ellipse(mx, y + 13, 16, 10, 0, 0, 7); c.fill();
      line(c, "#5c2f73", 2.5, mx + 2, y + 5, mx + 2, y + 21);
      line(c, "#5c2f73", 2.5, mx + 8, y + 6, mx + 8, y + 20);
      disc(c, "#fff", f.x + 8, y + 10, 4.5);
      disc(c, C.dark, f.x + 6.5, y + 10, 2);
      line(c, C.dark, 2, f.x + 3, y + 3, f.x + 12, y + 6);
    } else if (f.kind === "bug") {
      const mx = f.x + f.w / 2;
      for (let i = 0; i < 3; i++) {
        const k = Math.sin(t * 22 + i * 2) * 3;
        line(c, C.red, 2.5, mx - 7 + i * 7, GROUND - 8, mx - 10 + i * 9 + k, GROUND - 1);
      }
      line(c, C.red, 2, f.x + 9, y + 8, f.x + 3, y - 3);
      line(c, C.red, 2, f.x + 14, y + 6, f.x + 12, y - 5);
      c.fillStyle = "#d95f5f"; c.beginPath(); c.ellipse(mx + 2, GROUND - 13, 16, 11, 0, 0, 7); c.fill();
      line(c, "#7c2f2f", 2, mx + 3, GROUND - 23, mx + 3, GROUND - 3);
      disc(c, "#7c2f2f", mx + 10, GROUND - 14, 2.5);
      disc(c, "#7c2f2f", mx - 3, GROUND - 9, 2);
      disc(c, "#fff", f.x + 7, GROUND - 16, 4.5);
      disc(c, C.dark, f.x + 5.5, GROUND - 16, 2);
      line(c, C.dark, 2, f.x + 2, GROUND - 23, f.x + 11, GROUND - 20); // angry eyebrow
    } else if (f.kind === 404) {
      line(c, "#94a398", 4, f.x + f.w / 2, GROUND, f.x + f.w / 2, y + 22);
      box(c, "#3b1d1d", C.red, f.x, y, f.w, 24, 5);
      label(c, "404", f.x + f.w / 2, y + 17, 14, "#ffc9c9");
    } else {
      box(c, "#2a1717", C.red, f.x, y, f.w, f.h, 5);
      c.fillStyle = C.red; c.fillRect(f.x, y + 3, f.w, 9);
      label(c, "x", f.x + f.w - 7, y + 11, 10, "#3b1d1d");
      label(c, "ERROR", f.x + f.w / 2, y + 29, 13, "#ffc9c9");
    }
  }

  // a flag of the parcours: scenery only, the robot runs in front of it
  function drawSign(c, p, step) {
    const top = GROUND - 118;
    line(c, C.mint, 3, p.x, GROUND, p.x, top);
    disc(c, C.mint, p.x, GROUND + 3, 8);
    disc(c, C.dark, p.x, GROUND + 3, 4);
    box(c, "#12443a", C.mint, p.x, top, 78, 38, [0, 8, 8, 0]);
    label(c, step.year, p.x + 39, top + 18, 16, "#fff");
    label(c, step.badge, p.x + 39, top + 32, 10, "#b9f3da");
  }

  function drawItem(c, i, t) {
    const y = GROUND - i.y + (reducedMotion ? 0 : Math.sin(t * 4 + i.x / 60) * 3);
    if (i.gold) {
      disc(c, "rgba(255, 217, 138, 0.22)", i.x, y, 19);
      label(c, ";", i.x, y + 10, 34, C.soft);
      return;
    }
    box(c, null, "#eff5ee", i.x + 6, y - 5, 8, 9, 4);
    box(c, "#eff5ee", null, i.x - 10, y - 8, 18, 17, [2, 2, 6, 6]);
    c.fillStyle = "#6b4423"; c.fillRect(i.x - 8, y - 6, 14, 4);
    line(c, "rgba(255, 255, 255, 0.4)", 1.5, i.x - 4, y - 12, i.x - 2, y - 15, i.x - 4, y - 18);
    line(c, "rgba(255, 255, 255, 0.4)", 1.5, i.x + 2, y - 12, i.x + 4, y - 15, i.x + 2, y - 18);
  }

  const mix = (a, b, k) => `rgb(${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k))})`;
  // Casablanca by the road: far and near blocks, and one tall minaret
  function drawCity(c, g, glow) {
    const drift = reducedMotion ? 0 : g.dist;
    for (const [speed, gap, low, color] of [[0.12, 62, 34, "rgba(5, 24, 20, 0.35)"], [0.3, 84, 20, "rgba(5, 24, 20, 0.62)"]]) {
      const from = Math.floor(drift * speed / gap);
      for (let n = from; n < from + g.viewW / gap + 2; n++) {
        const x = n * gap - drift * speed;
        const h = low + ((n * 37) % 5) * 11;
        c.fillStyle = color;
        if (speed < 0.2 && n % 9 === 5) {
          c.fillRect(x + 20, GROUND - 128, 20, 128);
          c.fillRect(x + 25, GROUND - 144, 10, 18);
          disc(c, glow, x + 30, GROUND - 149, 2);
          continue;
        }
        c.fillRect(x, GROUND - h, gap - 8, h);
        if (speed < 0.2) continue;
        c.fillStyle = glow;
        c.globalAlpha = 0.5;
        for (let w = 0; w < 6; w++) if ((n * 7 + w * 5) % 3) c.fillRect(x + 10 + (w % 3) * 22, GROUND - h + 9 + Math.floor(w / 3) * 14, 6, 6);
        c.globalAlpha = 1;
      }
    }
  }

  function draw(c, g, s, best, steps) {
    // the sky slides to the next colour after each flag
    const goal = Math.min(g.step, SKIES.length - 1);
    g.sky = g.sky === undefined || reducedMotion ? goal : g.sky + (goal - g.sky) * 0.03;
    const a = SKIES[Math.floor(g.sky)];
    const b = SKIES[Math.min(Math.floor(g.sky) + 1, SKIES.length - 1)];
    const k = g.sky % 1;
    const sky = c.createLinearGradient(0, 0, 0, GROUND);
    sky.addColorStop(0, mix(a[0], b[0], k));
    sky.addColorStop(1, mix(a[1], b[1], k));
    c.fillStyle = sky;
    c.fillRect(0, 0, g.viewW, VIEW_H);
    c.lineJoin = c.lineCap = "round";
    c.save();
    if (g.shake && !reducedMotion) c.translate(rand(-4, 4), rand(-3, 3));
    drawCity(c, g, mix(a[2], b[2], k));
    c.fillStyle = "#08251f";
    c.fillRect(-6, GROUND + 2, g.viewW + 12, VIEW_H);
    if (g.power && !reducedMotion) for (let i = 0; i < 7; i++) {
      const x = g.viewW - ((g.dist * 2.2 + i * 137) % (g.viewW + 120));
      line(c, "rgba(255, 243, 196, 0.45)", 2, x, 40 + i * 21, x + 70, 40 + i * 21);
    }
    // the road is a git line: one commit every 90 steps
    line(c, "rgba(126, 224, 181, 0.55)", 2, 0, GROUND + 3, g.viewW, GROUND + 3);
    for (let x = 90 - (g.dist % 90); x < g.viewW; x += 90) {
      disc(c, C.mint, x, GROUND + 3, 5);
      disc(c, "#0d2722", x, GROUND + 3, 2.5);
    }
    g.signs.forEach((p) => drawSign(c, p, steps[p.n]));
    g.items.forEach((i) => drawItem(c, i, g.t));
    g.foes.forEach((f) => drawFoe(c, f, g.t));
    drawRobot(c, g);
    for (const b of g.bits) { c.globalAlpha = b.life / 0.6; c.fillStyle = b.color; c.fillRect(b.x - 2, b.y - 2, 5, 5); }
    for (const n of g.notes) { c.globalAlpha = Math.min(1, n.life * 2); label(c, n.text, n.x, n.y, 15, n.color); }
    c.globalAlpha = 1;
    c.restore();
    label(c, String(Math.floor(g.score)).padStart(5, "0"), g.viewW - 10, 24, 17, "#fff", "right");
    if (best) label(c, `${s.best} ${best}`, 10, 24, 12, "#e4efe8", "left");
    if (g.power) {
      c.fillStyle = "rgba(255, 255, 255, 0.12)"; c.fillRect(g.viewW / 2 - 60, 14, 120, 5);
      c.fillStyle = C.gold; c.fillRect(g.viewW / 2 - 60, 14, 120 * g.power / POWER_TIME, 5);
    }
  }

  /* ---------- screens ---------- */
  /* Draws the game in host. onLeave gets "projects" or "contact". */
  function start(host, lang, onLeave) {
    const s = STR[lang] || STR.fr;
    const steps = readSteps(s);
    let seen = 0; // a new try continues the parcours where the last one stopped
    const root = el("div", "game");
    root.lang = STR[lang] ? lang : "fr";
    const canvas = el("canvas", "game__view");
    canvas.tabIndex = -1; // keeps the focus (and Escape) in the window during a run
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", s.canvas);
    const panel = el("div", "game__panel");
    panel.dir = lang === "ar" ? "rtl" : "ltr";
    root.append(canvas, panel);
    host.appendChild(root);

    const c = canvas.getContext("2d");
    let g = null;
    let playing = false;
    let frame = 0;

    const fit = () => {
      const w = root.clientWidth;
      const h = Math.max(150, Math.min(VIEW_H, host.clientHeight - 40));
      // narrow or low screens: draw smaller, so there is still road ahead
      const zoom = Math.min(h / VIEW_H, Math.max(0.7, Math.min(1, w / 560)));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = w * dpr;
      canvas.height = VIEW_H * zoom * dpr;
      canvas.style.height = `${VIEW_H * zoom}px`;
      c.setTransform(zoom * dpr, 0, 0, zoom * dpr, 0, 0);
      if (g) { g.viewW = w / zoom; draw(c, g, s, readBest(), steps); }
      return w / zoom;
    };

    const button = (text, fn, main) => {
      const b = el("button", main ? "game__btn game__btn--main" : "game__btn", text);
      b.type = "button";
      b.addEventListener("click", fn);
      return b;
    };
    const row = (...buttons) => { const r = el("div", "game__row"); r.append(...buttons); return r; };

    const soundButton = () => {
      const b = button(s.sound[Number(soundOn)], () => {
        soundOn = !soundOn;
        if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
        audio.resume();
        b.textContent = s.sound[Number(soundOn)];
        beep("coffee");
      });
      return b;
    };

    // the step just passed, in full under the road
    function tell(step) {
      const title = el("p", "game__title");
      if (step.date) title.append(el("bdi", "game__date", step.date), " ");
      title.append(step.title);
      panel.replaceChildren(title, el("p", "game__score", step.place));
    }

    function play() {
      if (seen > STEPS.length) seen = 0; // all seen: from the start again
      const best = readBest();
      panel.replaceChildren(el("p", "game__text", s.how));
      canvas.focus({ preventScroll: true });
      host.scrollTop = 0;
      g = newRun(fit(), seen);
      playing = true;
      host.classList.add("is-running");
      let last = performance.now();
      const loop = (now) => {
        // a slow or hidden tab never makes the robot skip ahead
        let dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        for (; dt > 0; dt -= 1 / 120) (g.dead ? fall : step)(g, Math.min(dt, 1 / 120), s);
        g.fx.splice(0).forEach(beep);
        draw(c, g, s, best, steps);
        if (g.step > seen) { seen = g.step; tell(steps[seen - 1]); }
        // long enough that a late tap does not press a button
        if (g.dead) playing = false;
        if (g.deadFor > 0.8) finish(best);
        else frame = requestAnimationFrame(loop);
      };
      frame = requestAnimationFrame(loop);
    }

    function finish(best) {
      host.classList.remove("is-running");
      const score = Math.floor(g.score);
      const record = score > best;
      if (record) saveBest(score);
      const again = button(s.again, play, true);
      const points = el("p", "game__score", `${s.score} `);
      points.append(el("b", "", score), record ? ` ${s.record}` : ` ${s.best} ${best}`);
      const count = Math.min(seen, STEPS.length);
      const journey = el("p", "game__score", `${s.steps} `);
      journey.append(el("bdi", "", `${count}/${STEPS.length}`), count < STEPS.length ? `. ${s.more}` : ".");
      const end = el("div");
      end.setAttribute("role", "status");
      end.append(el("p", "game__title", pick(s.dead[g.dead])), points, journey);
      panel.replaceChildren(end, row(
        again,
        button(s.projects, () => leave("projects")),
        button(s.contact, () => leave("contact")),
        soundButton(),
      ));
      again.focus();
    }

    const jump = () => { if (playing) g.wantJump = 0.12; };
    const onKey = (e) => {
      if (!playing || e.target.closest(".term__close")) return;
      if (e.key !== " " && e.key !== "ArrowUp" && e.key !== "Enter") return;
      e.preventDefault();
      if (!e.repeat) jump();
    };
    const onTap = (e) => { if (playing) { e.preventDefault(); jump(); } };
    const onResize = () => fit();
    document.addEventListener("keydown", onKey);
    host.addEventListener("pointerdown", onTap);
    window.addEventListener("resize", onResize);

    function stop() {
      cancelAnimationFrame(frame);
      playing = false;
      host.classList.remove("is-running");
      document.removeEventListener("keydown", onKey);
      host.removeEventListener("pointerdown", onTap);
      window.removeEventListener("resize", onResize);
      root.remove();
    }
    function leave(where) { stop(); onLeave(where); }

    // first screen: a taste of the road
    g = newRun(fit());
    g.foes.push({ kind: "bug", w: 36, h: 26, x: g.viewW * 0.42 }, { kind: "fly", w: 36, h: 24, x: g.viewW * 0.54, y: 78 }, { kind: 404, w: 40, h: 42, x: g.viewW * 0.66 });
    g.items.push({ x: g.viewW * 0.42 + 18, y: 84 }, { gold: true, x: g.viewW * 0.88, y: 70 });
    draw(c, g, s, readBest(), steps);
    const go = button(s.start, play, true);
    panel.replaceChildren(el("h2", "game__title", s.title), el("p", "game__text", `${s.rule} ${s.how}`), row(go, soundButton()));
    go.focus();
    return stop;
  }

  window.portfolioGame = { start };
})();

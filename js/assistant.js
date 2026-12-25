/* Assistant extras, loaded by js/chat.js on first use:
   - show(target): scrolls to a part of the page and spotlights it
   - tour: a guided tour of the portfolio, narrated with pre-recorded voices
   - speak: reads text aloud with the browser's own speech synthesis
     (Web Speech API: free, nothing is sent to our server; off in Arabic,
     where browsers have no good Arabic or Darija voice) */
(() => {
  "use strict";

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lang = () => (window.i18n ? window.i18n.getLang() : "fr");
  const t = (k, v) => (window.i18n ? window.i18n.t(k, v) : k);
  const chat = () => window.portfolioChat || null;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  /* =====================================================================
     Voice out
     ===================================================================== */
  const synth = window.speechSynthesis || null;
  const SPEECH_LANG = { fr: "fr-FR", en: "en-US", ar: "ar-SA" };
  let voices = [];
  const loadVoices = () => { if (synth) voices = synth.getVoices(); };
  loadVoices();
  if (synth && "onvoiceschanged" in synth) synth.onvoiceschanged = loadVoices;

  function pickVoice(code) {
    const base = code.slice(0, 2);
    const mine = voices.filter((v) => (v.lang || "").toLowerCase().startsWith(base));
    if (!mine.length) return null;
    const score = (v) =>
      (/natural|neural|online|google|premium|enhanced/i.test(v.name) ? 4 : 0) +
      ((v.lang || "").replace("_", "-") === code ? 2 : 0) +
      (v.localService ? 0 : 1);
    return mine.sort((a, b) => score(b) - score(a))[0];
  }

  // the text a voice should read: no markdown, links, emoji or URLs
  const forSpeech = (md) => String(md || "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_`#>|~]/g, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

  let speakToken = 0;
  function stopSpeaking() {
    speakToken++;
    if (synth) synth.cancel();
    const c = chat();
    if (c) c.setState("speaking", false);
  }

  // speaks text; resolves when done (or stopped)
  function speak(text) {
    stopSpeaking();
    const clean = forSpeech(text);
    if (!synth || !clean || lang() === "ar") return Promise.resolve();
    const token = speakToken;
    const code = SPEECH_LANG[lang()] || "fr-FR";
    const voice = pickVoice(code);
    // Chrome stops long utterances after ~15 s: read sentence by sentence
    const parts = clean.match(/[^.!?؟…]+[.!?؟…]*\s*/g) || [clean];
    const c = chat();
    if (c) c.setState("speaking", true);
    return new Promise((resolve) => {
      let i = 0;
      const next = () => {
        if (token !== speakToken) { resolve(); return; }
        if (i >= parts.length) {
          if (c) c.setState("speaking", false);
          resolve();
          return;
        }
        const u = new SpeechSynthesisUtterance(parts[i++].trim());
        u.lang = code;
        if (voice) u.voice = voice;
        u.rate = 1.02;
        u.onboundary = () => {
          const fab = document.querySelector(".chat-fab");
          if (!fab) return;
          fab.classList.add("is-word");
          setTimeout(() => fab.classList.remove("is-word"), 130);
        };
        u.onend = next;
        u.onerror = next;
        synth.speak(u);
      };
      next();
    });
  }

  /* =====================================================================
     Spotlight: scroll to a part of the page and light it up
     ===================================================================== */
  const SECTION_SEL = {
    home: ".hero__copy",
    about: "#about .container",
    skills: "#skills .skills",
    projects: "#projects .projects",
    journey: ".journey",
    contact: "#contact .container",
  };

  function resolveTarget(target) {
    if (!target) return null;
    if (target.el) return target.el;
    if (target.project) {
      const a = document.querySelector(`.project a[href="${target.project}"]`);
      return a ? a.closest(".project") : null;
    }
    if (target.all) {
      // several elements, framed together (e.g. a row of cards)
      const els = Array.from(document.querySelectorAll(target.all));
      const pick = (target.pick ? target.pick.map((i) => els[i]) : els).filter(Boolean);
      return pick.length > 1 ? pick : pick[0] || null;
    }
    if (target.selector) return document.querySelector(target.selector);
    // the content of a section, not the full-width band, so the glow shows
    if (target.section) return document.querySelector(SECTION_SEL[target.section] || "#" + target.section) || document.getElementById(target.section);
    return null;
  }

  // bounding box of one element or of a group of elements
  function rectOf(el) {
    if (!Array.isArray(el)) return el.getBoundingClientRect();
    const rs = el.map((e) => e.getBoundingClientRect());
    const top = Math.min(...rs.map((r) => r.top));
    const left = Math.min(...rs.map((r) => r.left));
    const bottom = Math.max(...rs.map((r) => r.bottom));
    const right = Math.max(...rs.map((r) => r.right));
    return { top, left, bottom, right, width: right - left, height: bottom - top };
  }

  // scrolls so the element sits in the free part of the screen; resolves once still
  async function scrollToEl(el, bottomGap = 0) {
    const navH = (document.getElementById("nav") || { offsetHeight: 70 }).offsetHeight;
    const goal = () => {
      const r = rectOf(el);
      const room = window.innerHeight - navH - bottomGap;
      const top = r.height < room * 0.9
        ? r.top + window.scrollY - navH - (room - r.height) / 2
        : r.top + window.scrollY - navH - 16;
      return Math.max(0, Math.min(top, document.documentElement.scrollHeight - window.innerHeight));
    };
    // sections off screen are only rendered when near (content-visibility),
    // so their real height can move the target: settle, then correct once
    for (let pass = 0; pass < 3; pass++) {
      const top = goal();
      if (pass > 0 && Math.abs(top - window.scrollY) < 12) break;
      window.scrollTo({ top, behavior: reduced || pass > 0 ? "auto" : "smooth" });
      // wait until the page stops moving
      let last = -1, still = 0;
      for (let i = 0; i < 60; i++) {
        await wait(50);
        if (Math.abs(window.scrollY - last) < 1) { if (++still >= 3) break; } else still = 0;
        last = window.scrollY;
      }
    }
  }

  let spot = null;
  let spotTimer = null;
  let unplace = null;
  function clearSpot() {
    clearTimeout(spotTimer);
    if (unplace) { unplace(); unplace = null; }
    if (!spot) return;
    const old = spot;
    spot = null;
    old.classList.remove("is-on");
    setTimeout(() => old.remove(), 350);
  }

  function drawSpot(el, label, bottomGap = 0) {
    clearSpot();
    const pad = 12;
    const f = document.createElement("div");
    f.className = "ai-spot";
    f.setAttribute("aria-hidden", "true");
    // measured again on scroll, resize and once the layout settles; a block
    // taller than the screen is framed only where it is visible, so the glow
    // and its label stay in view
    const place = () => {
      const r = rectOf(el);
      const navH = (document.getElementById("nav") || { offsetHeight: 70 }).offsetHeight;
      const top = Math.max(r.top - pad, navH + 14);
      const bottom = Math.min(r.bottom + pad, window.innerHeight - bottomGap - 10);
      f.style.top = `${top + window.scrollY}px`;
      f.style.left = `${r.left + window.scrollX - pad}px`;
      f.style.width = `${r.width + pad * 2}px`;
      f.style.height = `${Math.max(80, bottom - top)}px`;
    };
    let raf = 0;
    const onMove = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; place(); }); };
    const settle = setTimeout(place, 450);
    window.addEventListener("scroll", onMove, { passive: true });
    window.addEventListener("resize", onMove);
    unplace = () => {
      clearTimeout(settle);
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onMove);
      window.removeEventListener("resize", onMove);
    };
    place();
    if (label) {
      const l = document.createElement("span");
      l.className = "ai-spot__label";
      l.textContent = label;
      f.appendChild(l);
    }
    document.body.appendChild(f);
    requestAnimationFrame(() => f.classList.add("is-on"));
    spot = f;
    return f;
  }

  const labelFor = (target, el) => {
    if (target.name) return target.name;
    if (target.section) {
      const link = document.querySelector(`.nav__link[href$="#${target.section}"]`);
      if (link) return link.textContent.trim();
    }
    const h = (Array.isArray(el) ? el[0] : el).querySelector("h2, h3");
    return h ? h.textContent.trim() : "";
  };

  // the visitor's next action ends a spotlight
  const endOnInput = () => {
    const end = () => { clearSpot(); off(); };
    const off = () => ["wheel", "touchstart", "keydown", "pointerdown"].forEach((ev) => window.removeEventListener(ev, end));
    ["wheel", "touchstart", "keydown", "pointerdown"].forEach((ev) => window.addEventListener(ev, end, { passive: true, once: true }));
  };

  let showSeq = 0;
  async function show(target, { duration = 3400, bottomGap = 0, keep = false } = {}) {
    const seq = ++showSeq;
    window.dispatchEvent(new Event("projects:reset")); // a filtered-out project cannot be shown
    const el = resolveTarget(target);
    if (!el) {
      // not on this page (a project page): go to it on the home page
      if (target.project) window.location.href = target.project;
      else if (target.section) window.location.href = `index.html#${target.section}`;
      return;
    }
    const c = chat();
    if (c && c.isOpen() && window.innerWidth <= 900) c.close();
    clearSpot();
    await scrollToEl(el, bottomGap);
    if (seq !== showSeq) return; // a newer show() took over while scrolling
    drawSpot(el, labelFor(target, el), bottomGap);
    if (!keep) {
      spotTimer = setTimeout(clearSpot, duration);
      setTimeout(endOnInput, 400);
    }
  }

  /* =====================================================================
     Guided tour
     ===================================================================== */
  // one step per item, so the tour explains each part of every section
  const CHAPTERS = ["home", "about", "skills", "projects", "journey", "contact"];
  const STEPS = [
    { section: "home", selector: ".hero__copy", text: {
      fr: "Bienvenue ! Je suis l'assistant de Sif-Eddine. Je vous fais visiter son portfolio, partie par partie.",
      en: "Welcome! I'm Sif-Eddine's assistant. Let me walk you through his portfolio, part by part.",
      ar: "مرحبا بيك! أنا المساعد ديال سيف الدين. غادي نورّيك البورتفوليو ديالو، جزء بجزء.",
    } },
    { section: "home", selector: ".stats", text: {
      fr: "En chiffres : top 5 sur 85 au hackathon Capgemini, 4 projets livrés, plus de 15 technologies et 2 stages en entreprise.",
      en: "By the numbers: top 5 out of 85 at the Capgemini hackathon, 4 projects delivered, 15+ technologies and 2 company internships.",
      ar: "بالأرقام: وصل للـ Top 5 من 85 فالهاكاثون ديال Capgemini، دار 4 ديال المشاريع، كيخدم بأكثر من 15 تكنولوجيا، ودوّز جوج ستاجات فالشركات.",
    } },
    { section: "about", selector: "#about .about__text", text: {
      fr: "Sif-Eddine est développeur full stack junior à Casablanca. Curieux, rigoureux et autonome, il cherche un poste pour mettre ses compétences au service de projets innovants.",
      en: "Sif-Eddine is a junior full stack developer in Casablanca. Curious, rigorous and autonomous, he's looking for a full stack role on innovative projects.",
      ar: "سيف الدين ديفلوبور full stack من الدار البيضاء. فضولي، منظم وكيعرف يخدم بوحدو، وكيقلب على خدمة فين يبيّن المهارات ديالو فمشاريع جديدة.",
    } },
    { section: "skills", all: "#skills .skill", pick: [0, 1, 2], text: {
      fr: "Côté technique, il couvre tout le cycle : React, JavaScript et Bootstrap pour l'interface ; Spring Boot, Laravel, Node.js et PHP pour le serveur ; PostgreSQL, MySQL, MongoDB et Oracle pour les données.",
      en: "On the technical side he covers the whole cycle: React, JavaScript and Bootstrap for the interface; Spring Boot, Laravel, Node.js and PHP for the server; PostgreSQL, MySQL, MongoDB and Oracle for data.",
      ar: "من الناحية التقنية كيغطي كلشي: React و JavaScript و Bootstrap للواجهة، Spring Boot و Laravel و Node.js و PHP للسيرفر، و PostgreSQL و MySQL و MongoDB و Oracle للداتا.",
    } },
    { section: "skills", all: "#skills .skill", pick: [3, 4, 5], text: {
      fr: "Il maîtrise aussi les outils : Git, Docker et la CI/CD ; la sécurité avec Keycloak et OAuth2/JWT ; et la data avec Python, Power BI, l'OCR et les systèmes multi-agents.",
      en: "He also knows the tooling: Git, Docker and CI/CD; security with Keycloak and OAuth2/JWT; and data with Python, Power BI, OCR and multi-agent systems.",
      ar: "وكيعرف حتى الأدوات: Git و Docker و CI/CD، الأمان ب Keycloak و OAuth2/JWT، والداتا ب Python و Power BI و OCR والأنظمة multi-agents.",
    } },
    { section: "skills", selector: "#skills .languages", text: {
      fr: "Il parle arabe, sa langue maternelle, français couramment, et anglais.",
      en: "He speaks Arabic as his native language, fluent French, and conversational English.",
      ar: "كيهضر العربية، الفرنسية مزيان، والإنجليزية.",
    } },
    { section: "projects", all: "#projects .project", pick: [0], text: {
      fr: "Premier projet, son stage de fin d'études : une plateforme de surveillance d'examens. Planification automatique, affectation des surveillants et suivi en temps réel, avec React, Spring Boot, Keycloak et PostgreSQL.",
      en: "First project, his final internship: an exam supervision platform. Automatic scheduling, supervisor assignment and real-time tracking, built with React, Spring Boot, Keycloak and PostgreSQL.",
      ar: "أول مشروع هو الستاج ديال آخر العام: منصة ديال مراقبة الامتحانات. كتنظم الحراسة أوتوماتيكيا، كتوزع المراقبين، وكتبّع كلشي مباشرة، ب React و Spring Boot و Keycloak و PostgreSQL.",
    } },
    { section: "projects", all: "#projects .project", pick: [1], text: {
      fr: "Au hackathon Capgemini, son équipe a créé une solution multi-agents qui lit, classe, extrait et valide des documents toute seule, avec de l'OCR. Résultat : finaliste, top 5 sur 85.",
      en: "At the Capgemini hackathon, his team built a multi-agent solution that reads, sorts, extracts and validates documents on its own, with OCR. The result: finalist, top 5 out of 85.",
      ar: "فالهاكاثون ديال Capgemini، الفريق ديالو صاوب حل multi-agents كيقرا الوثائق، كيصنفها، كيخرج منها المعلومات وكيتأكد منها بوحدو، ب OCR. والنتيجة: وصلو للفينال، Top 5 من 85.",
    } },
    { section: "projects", all: "#projects .project", pick: [2], text: {
      fr: "Pendant un stage, il a développé une plateforme d'ordonnances médicales qui génère les PDF automatiquement, avec React, Laravel et MySQL.",
      en: "During an internship he built a medical prescriptions platform that generates the PDFs automatically, with React, Laravel and MySQL.",
      ar: "فواحد الستاج، طوّر منصة ديال الوصفات الطبية كتخرّج الـ PDF أوتوماتيكيا، ب React و Laravel و MySQL.",
    } },
    { section: "projects", all: "#projects .project", pick: [3], text: {
      fr: "Et un projet académique : une plateforme d'apprentissage avec cours, exercices et statistiques de progression, en React, Spring Boot et MySQL.",
      en: "And an academic project: a learning platform with courses, exercises and progress statistics, in React, Spring Boot and MySQL.",
      ar: "ومشروع ديال القراية: منصة ديال التعلم فيها الدروس، التمارين والإحصائيات ديال التقدم، ب React و Spring Boot و MySQL.",
    } },
    { section: "journey", all: ".journey__row", pick: [0], text: {
      fr: "Son parcours. En 2026, stage de fin d'études à la Faculté des Sciences Ben M'Sik, sur la plateforme de surveillance d'examens.",
      en: "His journey. In 2026, his final internship at the Faculty of Sciences Ben M'Sik, on the exam supervision platform.",
      ar: "دابا المسار ديالو. ف 2026 دار الستاج ديال آخر العام فكلية العلوم بن مسيك، على المنصة ديال مراقبة الامتحانات.",
    } },
    { section: "journey", all: ".journey__row", pick: [1], text: {
      fr: "Début 2026, le hackathon IA générative et agentique de Capgemini Maroc, avec l'équipe FiveLinks : top 5 sur 85.",
      en: "Early 2026, the Capgemini Morocco generative and agentic AI hackathon with team FiveLinks: top 5 out of 85.",
      ar: "فبداية 2026 شارك فالهاكاثون ديال الذكاء الاصطناعي عند Capgemini المغرب مع الفريق FiveLinks، ووصلو للـ Top 5 من 85.",
    } },
    { section: "journey", all: ".journey__row", pick: [3], text: {
      fr: "En 2024, un stage à Casablanca sur la plateforme d'ordonnances médicales, avec React et Laravel.",
      en: "In 2024, an internship in Casablanca on the medical prescriptions platform, with React and Laravel.",
      ar: "ف 2024 دار ستاج فالدار البيضاء على المنصة ديال الوصفات الطبية، ب React و Laravel.",
    } },
    { section: "journey", all: ".journey__row", pick: [2], text: {
      fr: "Côté formation, il termine une licence professionnelle en développement informatique à l'École Supemir.",
      en: "On the education side, he is completing a professional bachelor's in software development at École Supemir.",
      ar: "من جهة القراية، كيكمّل إجازة مهنية فتطوير البرمجيات ف Supemir.",
    } },
    { section: "journey", all: ".journey__row", pick: [4, 5], text: {
      fr: "Avant ça : un diplôme de technicien spécialisé en développement digital à l'ISTAG, option web full stack, et un bac international en sciences physiques.",
      en: "Before that: a specialized technician diploma in digital development at ISTAG, full stack web option, and an international baccalaureate in physical sciences.",
      ar: "وقبل: دبلوم تقني متخصص فالتطوير الرقمي ف ISTAG، شعبة web full stack، وباك دولي علوم فيزيائية.",
    } },
    { section: "contact", selector: "#contact .container", text: {
      fr: "Et maintenant, à vous ! Écrivez-lui ici ou laissez un message, il répond vite.",
      en: "Now it's your turn! Write to him here or leave a message, he answers fast.",
      ar: "ودابا نوبتك! كتب ليه هنا ولا خلّي ليه ميساج، كيجاوب بزربة.",
    } },
  ];

  const tour = (() => {
    let card = null, step = 0, paused = false, running = false, token = 0, typer = 0;

    /* Narration: pre-recorded natural voices (assets/audio/tour/<lang>/NN.mp3),
       the same on every device, Darija included. js/chat.js unlocks the shared
       audio element inside the visitor's tap; if the browser still blocks it,
       the tour runs on timed captions and the sound button pulses. */
    const SOUND_KEY = "sif_tour_sound";
    let soundOn = true;
    try { soundOn = localStorage.getItem(SOUND_KEY) !== "0"; } catch { /* ignore */ }
    let blocked = false;
    // the Arabic clips are in Darija, made with tools/voix-darija.mjs
    const VOICED = ["fr", "en", "ar"];
    const hasVoice = () => VOICED.includes(lang());
    const audio = () => window.__tourAudio || (window.__tourAudio = new Audio());
    const clipSrc = (i) => `assets/audio/tour/${STEPS[i].text[lang()] ? lang() : "fr"}/${String(i + 1).padStart(2, "0")}.mp3`;
    let endClip = null;
    const preload = new Audio();
    preload.preload = "auto";

    /* Lip-sync for the corner robot. Its mouth reads a CSS variable --m on
       .chat-fab, from 0 (closed) to 1 (open), written once per frame.
       The sound itself is never touched: each clip's loudness curve is decoded
       separately (fetch + OfflineAudioContext) and read at audio.currentTime.
       - "env": that real curve, in time with the voice;
       - "sim": a syllable-like flutter until the curve is ready (or if it fails);
       - typing: with no voice (sound off or blocked), each typed letter opens it. */
    const envCache = new Map();
    function envelope(src) {
      if (envCache.has(src)) return envCache.get(src);
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const job = !OAC || !window.fetch
        ? Promise.resolve(null)
        : fetch(src)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("http"))))
          .then((buf) => new Promise((res, rej) => {
            const ctx = new OAC(1, 1, 22050);
            const out = ctx.decodeAudioData(buf, res, rej);
            if (out && out.then) out.then(res, rej);
          }))
          .then((audioBuf) => {
            const data = audioBuf.getChannelData(0);
            const win = Math.max(1, Math.round(audioBuf.sampleRate * 0.03)); // 30 ms
            const n = Math.ceil(data.length / win);
            const env = new Float32Array(n);
            let max = 0;
            for (let i = 0; i < n; i++) {
              let sum = 0;
              const from = i * win, to = Math.min(data.length, from + win);
              for (let j = from; j < to; j++) sum += data[j] * data[j];
              env[i] = Math.sqrt(sum / Math.max(1, to - from));
              if (env[i] > max) max = env[i];
            }
            if (max > 0) for (let i = 0; i < n; i++) env[i] = Math.min(1, Math.max(0, (env[i] / max - 0.08) * 1.35));
            return env;
          })
          .catch(() => null);
      envCache.set(src, job);
      return job;
    }

    const lips = (() => {
      let raf = 0, level = 0, target = 0, mode = null, hold = 0, env = null, talkId = 0;
      const fab = () => document.querySelector(".chat-fab");
      function write(v) {
        const f = fab();
        if (!f) return;
        f.style.setProperty("--m", v.toFixed(3));
        f.classList.toggle("is-talking", v > 0.01 || mode !== null);
      }
      function frame() {
        raf = 0;
        if (mode === "env") {
          const a = window.__tourAudio;
          target = a && !a.paused ? Math.pow(env[Math.floor(a.currentTime / 0.03)] || 0, 0.8) : 0;
        } else if (mode === "sim") {
          if (--hold <= 0) {
            hold = 3 + Math.floor(Math.random() * 4);
            target = Math.random() < 0.18 ? 0.04 : 0.25 + Math.random() * 0.75;
          }
        } else {
          target *= 0.86; // typing pulses fade out
        }
        level += (target - level) * (target > level ? 0.6 : 0.3);
        if (reduced) level = Math.min(level, 0.55);
        if (!mode && level < 0.01) { level = 0; target = 0; write(0); return; }
        write(level);
        raf = requestAnimationFrame(frame);
      }
      const run = () => { if (!raf) raf = requestAnimationFrame(frame); };
      return {
        // a clip starts: flutter at once, then the real curve when decoded
        talk(src) {
          const my = ++talkId;
          mode = "sim";
          envelope(src).then((e) => { if (e && my === talkId && mode === "sim") { env = e; mode = "env"; } });
          run();
        },
        // one typed letter (no voice)
        type(ch) {
          if (mode !== "env" && mode !== "sim") {
            mode = "type";
            target = /[\s.,!?؟،:;…]/.test(ch) ? 0.05 : 0.35 + Math.random() * 0.6;
          }
          run();
        },
        // silence: the mouth closes smoothly
        stop() { talkId++; mode = null; target = 0; run(); },
      };
    })();

    function stopClip() {
      const a = window.__tourAudio;
      if (a) { try { a.pause(); } catch { /* ignore */ } }
      lips.stop();
      const c = chat();
      if (c) c.setState("speaking", false);
      if (endClip) { const f = endClip; endClip = null; f(false); }
    }

    // plays one clip; resolves true when it ends, false if stopped, missing or blocked
    function playClip(src, onDuration) {
      stopClip();
      const a = audio();
      return new Promise((resolve) => {
        let done = false;
        const finish = (ok) => {
          if (done) return;
          done = true;
          a.onended = a.onerror = a.onloadedmetadata = null;
          lips.stop();
          const c = chat();
          if (c) c.setState("speaking", false);
          if (endClip === finish) endClip = null;
          resolve(ok);
        };
        endClip = finish;
        a.onended = () => finish(true);
        a.onerror = () => finish(false);
        a.onloadedmetadata = () => { if (isFinite(a.duration)) onDuration(a.duration); };
        a.src = src;
        a.currentTime = 0;
        const pr = a.play();
        const started = () => {
          const c = chat();
          if (c) c.setState("speaking", true);
          lips.talk(src); // the robot's mouth follows the voice
        };
        if (pr && pr.then) {
          pr.then(started, (err) => {
            if (err && err.name === "NotAllowedError") { blocked = true; syncSound(); }
            finish(false);
          });
        } else started();
      });
    }

    function syncSound() {
      if (!card) return;
      const b = card.querySelector('[data-act="sound"]');
      b.hidden = !hasVoice();
      const on = soundOn && !blocked;
      b.classList.toggle("is-muted", !on);
      b.classList.toggle("is-blocked", soundOn && blocked);
      b.setAttribute("aria-pressed", String(on));
      const label = t(on ? "chat.tour_sound_off" : "chat.tour_sound_on");
      b.setAttribute("aria-label", label);
      b.title = label;
    }

    function toggleSound() {
      // this tap also unlocks audio when the browser blocked it
      if (blocked) { blocked = false; soundOn = true; }
      else soundOn = !soundOn;
      try { localStorage.setItem(SOUND_KEY, soundOn ? "1" : "0"); } catch { /* ignore */ }
      if (soundOn) { const a = audio(); a.src = clipSrc(step); const pr = a.play(); if (pr && pr.catch) pr.catch(() => {}); }
      syncSound();
      go(step);
    }

    // on phones the card covers the robot: lift the robot above it
    function liftFab() {
      const f = document.querySelector(".chat-fab");
      if (!f) return;
      if (!card) { f.style.removeProperty("--tour-lift"); return; }
      // layout positions (offsetTop/Left of fixed elements) ignore the lift and
      // the entrance animations, so the result doesn't depend on timing
      const fTop = f.offsetTop, fBottom = fTop + f.offsetHeight;
      const fLeft = f.offsetLeft, fRight = fLeft + f.offsetWidth;
      const cTop = card.offsetTop, cLeft = card.offsetLeft - card.offsetWidth / 2; // card: left 50% + translateX(-50%)
      const cRight = cLeft + card.offsetWidth;
      if (fRight > cLeft && fLeft < cRight && fBottom > cTop) {
        f.style.setProperty("--tour-lift", `${Math.round(fBottom - cTop + 12)}px`);
      } else f.style.removeProperty("--tour-lift");
    }

    function build() {
      card = document.createElement("div");
      card.className = "ai-tour";
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-label", t("chat.tour"));
      card.innerHTML = `
        <div class="ai-tour__bar"><i></i></div>
        <div class="ai-tour__row">
          <span class="ai-tour__avatar"><img src="assets/img/sif_avatar_sansbackgroud.webp" alt=""></span>
          <p class="ai-tour__text" aria-live="polite"></p>
        </div>
        <div class="ai-tour__foot">
          <span class="ai-tour__dots">${CHAPTERS.map(() => "<i></i>").join("")}</span>
          <span class="ai-tour__count" aria-hidden="true"></span>
          <span class="ai-tour__btns">
            <button type="button" class="ai-tour__btn" data-act="prev"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button>
            <button type="button" class="ai-tour__btn" data-act="pause"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="i-pause" d="M9 6v12M15 6v12"/><path class="i-play" d="M8 5l11 7-11 7z"/></svg></button>
            <button type="button" class="ai-tour__btn ai-tour__btn--next" data-act="next"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg></button>
            <button type="button" class="ai-tour__btn ai-tour__btn--sound" data-act="sound"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path class="i-on" d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/><path class="i-off" d="M22 9l-6 6M16 9l6 6"/></svg></button>
            <button type="button" class="ai-tour__btn" data-act="stop"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg></button>
          </span>
        </div>
        <a class="ai-tour__credit" href="https://elevenlabs.io" target="_blank" rel="noopener" hidden>الصوت: elevenlabs.io</a>
        <button type="button" class="ai-tour__cta" hidden></button>`;
      card.addEventListener("click", (e) => {
        const b = e.target.closest("[data-act]");
        if (!b) return;
        const act = b.dataset.act;
        if (act === "next") go(step + 1);
        else if (act === "prev") go(step - 1);
        else if (act === "pause") setPaused(!paused);
        else if (act === "sound") toggleSound();
        else if (act === "stop") stop();
      });
      card.querySelector(".ai-tour__cta").addEventListener("click", () => {
        stop();
        const c = chat();
        if (c) c.lead();
      });
      document.body.appendChild(card);
      labels();
      requestAnimationFrame(() => card.classList.add("is-on"));
    }

    function labels() {
      if (!card) return;
      const set = (act, key) => {
        const b = card.querySelector(`[data-act="${act}"]`);
        b.setAttribute("aria-label", t(key));
        b.title = t(key);
      };
      set("prev", "chat.tour_prev");
      set("next", "chat.tour_next");
      set("pause", paused ? "chat.tour_play" : "chat.tour_pause");
      set("stop", "chat.tour_stop");
      card.querySelector(".ai-tour__cta").textContent = t("chat.tour_cta");
      // only the Darija voice is made with ElevenLabs; its free plan asks for this credit
      card.querySelector(".ai-tour__credit").hidden = lang() !== "ar";
      syncSound();
    }

    function setPaused(p) {
      paused = p;
      card.classList.toggle("is-paused", p);
      labels();
      if (p) { token++; stopClip(); card.querySelector(".ai-tour__bar i").style.animationPlayState = "paused"; }
      else go(step);
    }

    // typed narration, then voice or a timer, then the next step
    async function go(i) {
      if (!running) return;
      if (i < 0) i = 0;
      if (i >= STEPS.length) { stop(); return; }
      step = i;
      paused = false;
      card.classList.remove("is-paused");
      labels();
      const my = ++token;
      stopClip();
      const chapter = CHAPTERS.indexOf(STEPS[i].section);
      card.querySelectorAll(".ai-tour__dots i").forEach((d, k) => d.classList.toggle("is-on", k <= chapter));
      card.querySelector(".ai-tour__count").textContent = `${i + 1} / ${STEPS.length}`;
      card.querySelector(".ai-tour__cta").hidden = i !== STEPS.length - 1;
      const text = STEPS[i].text[lang()] || STEPS[i].text.fr;
      const p = card.querySelector(".ai-tour__text");
      const bar = card.querySelector(".ai-tour__bar i");
      bar.style.animation = "none";
      p.textContent = "";

      // the voice starts while the page scrolls to the item
      const last = i === STEPS.length - 1;
      const clip = soundOn && !blocked && hasVoice()
        ? playClip(clipSrc(i), (sec) => { if (my === token) bar.style.animation = `aiTourBar ${sec}s linear forwards`; })
        : null;
      // and the next clip loads meanwhile
      if (soundOn && hasVoice() && !last) { preload.src = clipSrc(i + 1); envelope(clipSrc(i + 1)); }

      await show(STEPS[i], { keep: true, bottomGap: card.offsetHeight + 24 });
      if (my !== token) return;
      liftFab();

      // typewriter (instant with reduced motion)
      clearInterval(typer);
      if (reduced) p.textContent = text;
      else {
        let n = 0;
        // with a voice the text types fast; without one, at speaking pace
        // while the mouth moves letter by letter
        const silent = !clip;
        const stepN = silent ? 1 : 2;
        typer = setInterval(() => {
          n += stepN;
          p.textContent = text.slice(0, n);
          if (silent) lips.type(text.charAt(n - 1));
          if (n >= text.length || my !== token) {
            clearInterval(typer);
            if (silent) lips.stop();
            liftFab();
          }
        }, silent ? 38 : 18);
      }

      const played = clip ? await clip : false;
      if (my !== token) return;
      if (played) {
        if (last) return;
        await wait(600);
      } else {
        // no sound: give the visitor time to read
        const ms = Math.max(5200, text.length * 55);
        bar.style.animation = `aiTourBar ${ms}ms linear forwards`;
        await wait(ms);
        if (my !== token || last) return;
      }
      if (my === token && !paused) go(i + 1);
    }

    function onKey(e) {
      if (!running) return;
      if (e.key === "Escape") stop();
      else if (e.key === "ArrowRight") go(step + (document.documentElement.dir === "rtl" ? -1 : 1));
      else if (e.key === "ArrowLeft") go(step + (document.documentElement.dir === "rtl" ? 1 : -1));
    }

    function start() {
      // the tour walks the home page
      if (!document.getElementById("home")) { window.location.href = "index.html#tour"; return; }
      if (running) { go(0); return; }
      running = true;
      const c = chat();
      if (c && c.isOpen()) c.close();
      build();
      document.body.classList.add("is-touring");
      window.addEventListener("resize", liftFab);
      window.addEventListener("keydown", onKey);
      window.addEventListener("langchange", labels);
      go(0);
    }

    function stop() {
      if (!running) return;
      running = false;
      token++;
      clearInterval(typer);
      stopClip();
      lips.stop();
      clearSpot();
      document.body.classList.remove("is-touring");
      window.removeEventListener("resize", liftFab);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("langchange", labels);
      if (card) {
        const old = card;
        card = null;
        old.classList.remove("is-on");
        setTimeout(() => old.remove(), 300);
      }
      liftFab();
    }

    return { start, stop, get running() { return running; } };
  })();

  window.portfolioAssistant = { speak, stopSpeaking, show, clearSpot, tour };
})();

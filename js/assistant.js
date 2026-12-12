/* Assistant extras, loaded by js/chat.js on first use:
   - show(target): scrolls to a part of the page and spotlights it
   - tour: a narrated guided tour of the portfolio
   - speak / listen: the browser's own speech synthesis and recognition
     (Web Speech API: free, nothing is sent to our server) */
(() => {
  "use strict";

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lang = () => (window.i18n ? window.i18n.getLang() : "fr");
  const t = (k, v) => (window.i18n ? window.i18n.t(k, v) : k);
  const chat = () => window.portfolioChat || null;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const VOICE_KEY = "sif_chat_voice";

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
    if (!synth || !clean) return Promise.resolve();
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
     Voice in
     ===================================================================== */
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const LISTEN_LANG = { fr: "fr-FR", en: "en-US", ar: "ar-MA" };
  let rec = null;

  function listen({ input, onStart, onText, onEnd }) {
    if (!Rec) { onEnd && onEnd("", "error"); return; }
    if (rec) { rec.stop(); return; } // second click: stop listening
    stopSpeaking();
    rec = new Rec();
    rec.lang = LISTEN_LANG[lang()] || "fr-FR";
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    let finalText = "";
    let error = null;
    rec.onstart = () => onStart && onStart();
    rec.onresult = (e) => {
      let interim = "";
      finalText = "";
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      input.value = (finalText + interim).trim();
      onText && onText();
    };
    rec.onerror = (e) => {
      error = e.error === "not-allowed" || e.error === "service-not-allowed" ? "denied"
        : e.error === "aborted" ? null : "error";
    };
    rec.onend = () => {
      rec = null;
      const text = (finalText || input.value || "").trim();
      onEnd && onEnd(error ? "" : text, text ? null : error);
    };
    try { rec.start(); } catch { rec = null; onEnd && onEnd("", "error"); }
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
    if (target.selector) return document.querySelector(target.selector);
    // the content of a section, not the full-width band, so the glow shows
    if (target.section) return document.querySelector(SECTION_SEL[target.section] || "#" + target.section) || document.getElementById(target.section);
    return null;
  }

  // scrolls so the element sits in the free part of the screen; resolves once still
  async function scrollToEl(el, bottomGap = 0) {
    const navH = (document.getElementById("nav") || { offsetHeight: 70 }).offsetHeight;
    const r = el.getBoundingClientRect();
    const room = window.innerHeight - navH - bottomGap;
    const top = r.height < room * 0.9
      ? r.top + window.scrollY - navH - (room - r.height) / 2
      : r.top + window.scrollY - navH - 16;
    window.scrollTo({ top: Math.max(0, top), behavior: reduced ? "auto" : "smooth" });
    // wait until the page stops moving
    let last = -1, still = 0;
    for (let i = 0; i < 60; i++) {
      await wait(50);
      if (Math.abs(window.scrollY - last) < 1) { if (++still >= 3) break; } else still = 0;
      last = window.scrollY;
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
      const r = el.getBoundingClientRect();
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
    const h = el.querySelector("h2, h3");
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
  const STEPS = [
    { section: "home", selector: ".hero__copy" },
    { section: "about", selector: "#about .container" },
    { section: "skills", selector: "#skills .skills" },
    { section: "projects", selector: "#projects .projects" },
    { section: "journey", selector: ".journey" },
    { section: "contact", selector: "#contact .container" },
  ];
  const NARRATION = {
    fr: [
      "Bienvenue ! Je suis l'assistant de Sif-Eddine. Je vous fais visiter son portfolio en une minute.",
      "Voici Sif-Eddine : développeur full stack basé à Casablanca, curieux, rigoureux et disponible tout de suite.",
      "Sa stack couvre tout le cycle : React côté interface, Spring Boot, Laravel et Node.js côté serveur, plus les bases de données, Docker et la sécurité.",
      "Ses projets sont réels : une plateforme de surveillance d'examens, des ordonnances médicales, de l'e-learning, et une solution multi-agents finaliste du hackathon Capgemini, top 5 sur 85.",
      "Son parcours : deux stages en entreprise, une licence en développement informatique, et un diplôme de technicien spécialisé.",
      "Et maintenant, à vous ! Laissez-lui un message, il répond vite.",
    ],
    en: [
      "Welcome! I'm Sif-Eddine's assistant. Let me show you around his portfolio in one minute.",
      "Meet Sif-Eddine: a full stack developer based in Casablanca, curious, rigorous, and available right now.",
      "His stack covers the whole cycle: React on the front end, Spring Boot, Laravel and Node.js on the server, plus databases, Docker and security.",
      "His projects are real: an exam supervision platform, medical prescriptions, e-learning, and a multi-agent solution that reached the Capgemini hackathon finals, top 5 out of 85.",
      "His journey: two company internships, a bachelor's in software development, and a specialized technician diploma.",
      "Now it's your turn! Leave him a message, he answers fast.",
    ],
    ar: [
      "مرحباً! أنا مساعد سيف الدين. سأعرّفك على معرض أعماله في دقيقة واحدة.",
      "هذا سيف الدين: مطور ويب متكامل مقيم في الدار البيضاء، فضولي ودقيق ومتاح فوراً.",
      "تقنياته تغطي كل المراحل: React للواجهة، و Spring Boot و Laravel و Node.js للخادم، مع قواعد البيانات و Docker والأمن.",
      "مشاريعه حقيقية: منصة لمراقبة الامتحانات، والوصفات الطبية، والتعلم الإلكتروني، وحل متعدد الوكلاء وصل إلى نهائي هاكاثون Capgemini ضمن أفضل 5 من 85.",
      "مساره: تدريبان في شركات، وإجازة في تطوير البرمجيات، ودبلوم تقني متخصص.",
      "والآن دورك! اترك له رسالة، فهو يرد بسرعة.",
    ],
  };

  const tour = (() => {
    let card = null, step = 0, paused = false, running = false, token = 0, typer = 0;
    const voiceWanted = () => {
      if (!synth) return false;
      try { return localStorage.getItem(VOICE_KEY) !== "0"; } catch { return true; }
    };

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
          <span class="ai-tour__dots">${STEPS.map(() => "<i></i>").join("")}</span>
          <span class="ai-tour__btns">
            <button type="button" class="ai-tour__btn" data-act="prev"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button>
            <button type="button" class="ai-tour__btn" data-act="pause"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="i-pause" d="M9 6v12M15 6v12"/><path class="i-play" d="M8 5l11 7-11 7z"/></svg></button>
            <button type="button" class="ai-tour__btn ai-tour__btn--next" data-act="next"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg></button>
            <button type="button" class="ai-tour__btn" data-act="stop"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg></button>
          </span>
        </div>
        <button type="button" class="ai-tour__cta" hidden></button>`;
      card.addEventListener("click", (e) => {
        const b = e.target.closest("[data-act]");
        if (!b) return;
        const act = b.dataset.act;
        if (act === "next") go(step + 1);
        else if (act === "prev") go(step - 1);
        else if (act === "pause") setPaused(!paused);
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
    }

    function setPaused(p) {
      paused = p;
      card.classList.toggle("is-paused", p);
      labels();
      if (p) { token++; stopSpeaking(); card.querySelector(".ai-tour__bar i").style.animationPlayState = "paused"; }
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
      stopSpeaking();
      card.querySelectorAll(".ai-tour__dots i").forEach((d, k) => d.classList.toggle("is-on", k <= i));
      card.querySelector(".ai-tour__cta").hidden = i !== STEPS.length - 1;
      const text = (NARRATION[lang()] || NARRATION.fr)[i];
      const p = card.querySelector(".ai-tour__text");
      const bar = card.querySelector(".ai-tour__bar i");
      bar.style.animation = "none";
      p.textContent = "";

      await show(STEPS[i], { keep: true, bottomGap: card.offsetHeight + 24 });
      if (my !== token) return;

      // typewriter (instant with reduced motion)
      clearInterval(typer);
      if (reduced) p.textContent = text;
      else {
        let n = 0;
        typer = setInterval(() => {
          n += 2;
          p.textContent = text.slice(0, n);
          if (n >= text.length || my !== token) clearInterval(typer);
        }, 18);
      }

      const last = i === STEPS.length - 1;
      if (voiceWanted()) {
        await speak(text);
        if (my !== token || last) return;
        await wait(900);
      } else {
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
      window.addEventListener("keydown", onKey);
      window.addEventListener("langchange", labels);
      go(0);
    }

    function stop() {
      if (!running) return;
      running = false;
      token++;
      clearInterval(typer);
      stopSpeaking();
      clearSpot();
      document.body.classList.remove("is-touring");
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("langchange", labels);
      if (card) {
        const old = card;
        card = null;
        old.classList.remove("is-on");
        setTimeout(() => old.remove(), 300);
      }
    }

    return { start, stop, get running() { return running; } };
  })();

  window.portfolioAssistant = { speak, stopSpeaking, listen, show, clearSpot, tour };
})();

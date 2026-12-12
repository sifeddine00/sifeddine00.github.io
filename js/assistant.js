/* Assistant extras, loaded by js/chat.js on first use:
   - show(target): scrolls to a part of the page and spotlights it
   - tour: a narrated guided tour of the portfolio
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
    const r = rectOf(el);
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
    const voiceWanted = () => {
      if (!synth || lang() === "ar") return false; // no Arabic voice: timed captions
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
          <span class="ai-tour__dots">${CHAPTERS.map(() => "<i></i>").join("")}</span>
          <span class="ai-tour__count" aria-hidden="true"></span>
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
      const chapter = CHAPTERS.indexOf(STEPS[i].section);
      card.querySelectorAll(".ai-tour__dots i").forEach((d, k) => d.classList.toggle("is-on", k <= chapter));
      card.querySelector(".ai-tour__count").textContent = `${i + 1} / ${STEPS.length}`;
      card.querySelector(".ai-tour__cta").hidden = i !== STEPS.length - 1;
      const text = STEPS[i].text[lang()] || STEPS[i].text.fr;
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

  window.portfolioAssistant = { speak, stopSpeaking, show, clearSpot, tour };
})();

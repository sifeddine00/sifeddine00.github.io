/* =========================================================================
   portfolio-chat — widget de chat IA (cote navigateur)
   -------------------------------------------------------------------------
   - Construit tout le DOM en JS (aucune dependance)
   - Textes via window.i18n.t() + re-localisation sur l'evenement "langchange"
   - Streaming SSE via fetch + ReadableStream (seule option CORS-compatible)
   - Rendu sur texte uniquement : jamais innerHTML sur la sortie du modele
   ========================================================================= */

(() => {
  "use strict";

  const API_URL = (() => {
    const meta = document.querySelector('meta[name="ai-api"]');
    const url = meta ? meta.getAttribute("content") : "";
    return url ? url.replace(/\/+$/, "") : "";
  })();

  const STORAGE_KEY = "sif_chat-v1";
  const USER_NAME_KEY = "sif_chat_user_name";
  const MAX_STORED = 12; // 6 allers-retours
  const MAX_SEND_CHARS = 1200;
  const HEALTH_TIMEOUT = 4000;
  const STREAM_TIMEOUT = 45000;

  function getUserName() {
    try {
      return (localStorage.getItem(USER_NAME_KEY) || "").trim();
    } catch {
      return "";
    }
  }

  function saveUserName(name) {
    try {
      if (name) {
        localStorage.setItem(USER_NAME_KEY, name.slice(0, 60));
      } else {
        localStorage.removeItem(USER_NAME_KEY);
      }
    } catch {
      /* ignore */
    }
  }

  // Codes d'erreur Worker => cles i18n de repli
  const FALLBACK_CODES = new Set([
    "quota_exhausted",
    "upstream_unreachable",
    "upstream_timeout",
    "upstream_error",
    "internal_error",
    "stream_error",
    "token_rejected",
    "hf_token_rejected",
    "server_misconfigured",
  ]);

  const SVG_NS = "http://www.w3.org/2000/svg";

  const LINKS = {
    email: "sifeddinelaidi@gmail.com",
    cv: "assets/cv.pdf",
    github: "https://github.com/sifeddine00",
    linkedin: "https://www.linkedin.com/in/sif-eddine-laidi-aa543a332",
  };
  // Meme formulaire Formspree que la section contact du site
  const LEAD_ENDPOINT = "https://formspree.io/f/mdekobge";

  // ---------------------------------------------------------------------
  // Utilitaires
  // ---------------------------------------------------------------------

  const t = (key, vars) =>
    window.i18n && typeof window.i18n.t === "function"
      ? window.i18n.t(key, vars)
      : key;

  const lang = () =>
    window.i18n && typeof window.i18n.getLang === "function"
      ? window.i18n.getLang()
      : "fr";

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  // ---------------------------------------------------------------------
  // Assistant extras: voice, guided tour, page spotlight (js/assistant.js).
  // Loaded on first use only, so the page pays nothing up front.
  // ---------------------------------------------------------------------
  const ASSISTANT_V = "5.23.0";
  let assistantLoad = null;
  function loadAssistant() {
    if (window.portfolioAssistant) return Promise.resolve(window.portfolioAssistant);
    return assistantLoad || (assistantLoad = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = `js/assistant.js?v=${ASSISTANT_V}`;
      s.onload = () => (window.portfolioAssistant ? resolve(window.portfolioAssistant) : reject());
      s.onerror = () => { assistantLoad = null; reject(); };
      document.head.appendChild(s);
    }));
  }
  const withAssistant = (fn) => loadAssistant().then(fn).catch(() => {});

  // Phones (iPhone above all) only let a page play sound that starts inside a
  // tap. The tour talks after a scroll, so the tap plays a tiny silent sound on
  // the shared audio element first; the tour then reuses that element.
  const SILENT_WAV = "data:audio/wav;base64,UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA";
  function primeTourAudio() {
    try {
      const a = window.__tourAudio || (window.__tourAudio = new Audio());
      a.src = SILENT_WAV;
      const p = a.play();
      if (p && p.catch) p.catch(() => {});
    } catch { /* ignore */ }
  }
  function startTour() {
    closeInvite();
    primeTourAudio();
    withAssistant((a) => a.tour.start());
  }

  // ---------------------------------------------------------------------
  // First visit: a small card above the robot introduces the guided tour
  // and the developer terminal. Shown once per visitor.
  // ---------------------------------------------------------------------
  const INVITE_KEY = "sif_invite_seen";
  let invite = null;
  let inviteTimer = null;

  function placeInvite() {
    if (!invite || !fab) return;
    const r = fab.getBoundingClientRect();
    const rtl = document.documentElement.dir === "rtl";
    const onLeft = r.left + r.width / 2 < window.innerWidth / 2;
    invite.style.bottom = `${Math.round(window.innerHeight - r.top + 12)}px`;
    invite.style.left = onLeft ? `${Math.max(12, Math.round(r.left))}px` : "auto";
    invite.style.right = onLeft ? "auto" : `${Math.max(12, Math.round(window.innerWidth - r.right))}px`;
    invite.classList.toggle("is-left", onLeft);
    invite.dir = rtl ? "rtl" : "ltr";
  }

  function closeInvite() {
    clearTimeout(inviteTimer);
    if (!invite) return;
    const old = invite;
    invite = null;
    document.body.classList.remove("is-inviting");
    window.removeEventListener("resize", placeInvite);
    window.removeEventListener("scroll", onInviteScroll);
    document.removeEventListener("keydown", onInviteKey);
    old.classList.remove("is-on");
    setTimeout(() => old.remove(), 300);
  }
  // the invite sits over the contact form: never show it there
  const contactInView = () => {
    const form = document.getElementById("contactForm");
    if (!form) return false;
    const r = form.getBoundingClientRect();
    return r.top < window.innerHeight && r.bottom > 0;
  };
  const onInviteScroll = () => { if (contactInView()) closeInvite(); };
  const onInviteKey = (e) => { if (e.key === "Escape") closeInvite(); };

  function showInvite() {
    if (invite || isOpen || contactInView() || document.body.classList.contains("is-touring")) return;
    try { localStorage.setItem(INVITE_KEY, "1"); } catch { /* ignore */ }
    invite = el("div", "ai-invite");
    invite.setAttribute("role", "dialog");
    invite.setAttribute("aria-labelledby", "ai-invite-title");
    const close = el("button", "ai-invite__close");
    close.type = "button";
    close.setAttribute("aria-label", t("invite.close"));
    close.appendChild(icon(["M18 6 6 18", "M6 6l12 12"]));
    close.addEventListener("click", closeInvite);
    const title = el("p", "ai-invite__title", t("invite.title"));
    title.id = "ai-invite-title";
    const text = el("p", "ai-invite__text", t("invite.text"));
    const row = el("div", "ai-invite__row");
    const go = el("button", "ai-invite__go");
    go.type = "button";
    go.appendChild(icon(["M8 5.5v13l10.5-6.5z"]));
    go.appendChild(el("span", null, t("invite.start")));
    go.addEventListener("click", startTour);
    const later = el("button", "ai-invite__later", t("invite.later"));
    later.type = "button";
    later.addEventListener("click", closeInvite);
    row.append(go, later);
    const term = el("button", "ai-invite__term");
    term.type = "button";
    term.appendChild(el("span", null, t("invite.term")));
    const kbd = el("span", "ai-invite__kbd", ">_");
    kbd.dir = "ltr";
    term.appendChild(kbd);
    term.addEventListener("click", () => {
      closeInvite();
      const opener = document.querySelector(".nav__term, [data-terminal]");
      if (opener) opener.click();
    });
    invite.append(close, title, text, row, term);
    document.body.appendChild(invite);
    document.body.classList.add("is-inviting");
    placeInvite();
    window.addEventListener("resize", placeInvite);
    window.addEventListener("scroll", onInviteScroll, { passive: true });
    document.addEventListener("keydown", onInviteKey);
    requestAnimationFrame(() => { if (invite) invite.classList.add("is-on"); });
    inviteTimer = setTimeout(closeInvite, 25000);
  }

  function maybeInvite() {
    if (!document.getElementById("home")) return;
    try { if (localStorage.getItem(INVITE_KEY)) return; } catch { return; }
    inviteTimer = setTimeout(showInvite, 6000);
  }
  const canSpeak = "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
  const VOICE_KEY = "sif_chat_voice";
  let voiceOn = false;
  try { voiceOn = localStorage.getItem(VOICE_KEY) === "1"; } catch { /* ignore */ }
  const fine = window.matchMedia("(pointer: fine)").matches;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // robot moods: thinking, happy, speaking
  let happyTimer = null;
  function setState(name, on) {
    if (!fab) return;
    fab.classList.toggle("is-" + name, !!on);
    if (name === "happy" && on) {
      clearTimeout(happyTimer);
      happyTimer = setTimeout(() => fab.classList.remove("is-happy"), 1600);
    }
  }

  function icon(paths) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    paths.forEach((d) => {
      const p = document.createElementNS(SVG_NS, "path");
      p.setAttribute("d", d);
      svg.appendChild(p);
    });
    return svg;
  }

  // ---------------------------------------------------------------------
  // Rendu du texte du modele — SANS innerHTML (protection XSS)
  // ---------------------------------------------------------------------

  const URL_RE = /\b(https?:\/\/[^\s<>"')\]]+)/g;

  function appendRich(parent, text) {
    // 1) Gras **...**
    const boldParts = String(text).split(/(\*\*[^*]+\*\*)/g);

    boldParts.forEach((part) => {
      if (!part) return;

      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        parent.appendChild(el("strong", null, part.slice(2, -2)));
        return;
      }

      // 2) Liens http(s)
      let last = 0;
      let match;
      URL_RE.lastIndex = 0;
      while ((match = URL_RE.exec(part)) !== null) {
        if (match.index > last) {
          parent.appendChild(
            document.createTextNode(part.slice(last, match.index))
          );
        }
        const href = match[1];
        const a = document.createElement("a");
        a.setAttribute("href", href);
        a.setAttribute("target", "_blank");
        a.setAttribute("rel", "noopener noreferrer nofollow");
        a.textContent = href;
        parent.appendChild(a);
        last = match.index + href.length;
      }
      if (last < part.length) {
        parent.appendChild(document.createTextNode(part.slice(last)));
      }
    });
  }

  function renderMessage(node, text) {
    node.textContent = "";
    if (!text) return;
    // Titres markdown "### X" ou "X :" => simple paragraphe en gras
    appendRich(node, text);
  }

  // ---------------------------------------------------------------------
  // Persistance
  // ---------------------------------------------------------------------

  function getSessionId() {
    try {
      let id = sessionStorage.getItem("sif_chat_session");
      if (!id) {
        id = "sess_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
        sessionStorage.setItem("sif_chat_session", id);
      }
      return id;
    } catch {
      return "sess_" + Date.now().toString(36);
    }
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(
          (m) =>
            m &&
            (m.role === "user" || m.role === "bot") &&
            typeof m.text === "string"
        )
        .slice(-MAX_STORED);
    } catch {
      return [];
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(history.slice(-MAX_STORED)));
    } catch {
      /* quota ou mode prive : on ignore */
    }
  }

  let history = [];

  // ---------------------------------------------------------------------
  // Construction du DOM
  // ---------------------------------------------------------------------

  const BOT_AVATAR_SRC = "assets/img/sif_avatar_sansbackgroud.webp";

  let fab, panel, messagesEl, typingEl, suggestionsEl, inputEl, sendBtn;
  let statusEl, titleEl, badge, fallbackEl, liveRegion, noticeEl, userNameInput, leadBtn;
  let tourBtn, speakerBtn;
  let isOpen = false;
  let streaming = false;
  let userStopped = false;
  let abortController = null;
  let online = null; // null = inconnu, true, false

  // Blocage temporaire apres un 429 IP : l'API renvoie la seconde exacte de
  // levee, on ne propose donc pas de reessayer avant.
  let cooldownUntil = 0;
  let cooldownTimer = null;
  // Blocage jusqu'a demain quand le quota du jour est epuise.
  let quotaExhausted = false;

  function build() {
    // --- Bouton flottant avec Robot Animé Interactif ---
    fab = el("button", "chat-fab");
    fab.type = "button";

    // Conteneur Robot Animé
    const robot = el("div", "chat-robot");

    // Bulle d'accroche interactive
    const bubble = el("div", "chat-robot__bubble");
    const bubbleText = el("span", "chat-robot__bubble-text", t("chat.bubble"));
    bubble.appendChild(bubbleText);
    robot.appendChild(bubble);

    // Ombre dynamique de lévitation au sol
    const shadow = el("div", "chat-robot__shadow");
    robot.appendChild(shadow);

    // Corps / Figurine flottante (lévite avec @keyframes)
    const figure = el("div", "chat-robot__figure");

    // Antenne cybernétique avec diode lumineuse
    const antenna = el("div", "chat-robot__antenna");
    const antennaLight = el("div", "chat-robot__antenna-light");
    const antennaRod = el("div", "chat-robot__antenna-rod");
    antenna.appendChild(antennaLight);
    antenna.appendChild(antennaRod);
    figure.appendChild(antenna);

    // Oreilles / Casque méca
    const earLeft = el("div", "chat-robot__ear chat-robot__ear--left");
    const earRight = el("div", "chat-robot__ear chat-robot__ear--right");
    figure.appendChild(earLeft);
    figure.appendChild(earRight);

    // Tête & Visière cybernétique avec Écran à Yeux LED
    const head = el("div", "chat-robot__head");
    const visor = el("div", "chat-robot__visor");
    
    // 2 Yeux robotiques numériques animés
    const eyes = el("div", "chat-robot__eyes");
    const eyeLeft = el("div", "chat-robot__eye chat-robot__eye--left");
    const eyeRight = el("div", "chat-robot__eye chat-robot__eye--right");
    eyes.appendChild(eyeLeft);
    eyes.appendChild(eyeRight);
    visor.appendChild(eyes);
    // mouth: only shows while the robot talks (lip-synced by js/assistant.js)
    visor.appendChild(el("div", "chat-robot__mouth"));

    const scanline = el("div", "chat-robot__scanline");
    visor.appendChild(scanline);
    head.appendChild(visor);
    figure.appendChild(head);

    // Bras robotique qui salue amicalement
    const arm = el("div", "chat-robot__arm");
    arm.innerHTML = `
      <svg viewBox="0 0 28 34" class="chat-robot__arm-svg" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="8" cy="8" r="4" fill="#bd850c" stroke="#f2b839" stroke-width="1.5"/>
        <path d="M9 10 C14 14 18 16 22 12" stroke="#f2b839" stroke-width="2.5" stroke-linecap="round"/>
        <g class="chat-robot__hand">
          <ellipse cx="23" cy="11" rx="4" ry="5" fill="#9b6d0a" stroke="#f8dc90" stroke-width="1.5" transform="rotate(-15 23 11)"/>
          <path d="M21 7 L24 5 M24 7 L27 6 M24 9 L28 9" stroke="#f8dc90" stroke-width="1.2" stroke-linecap="round"/>
          <circle cx="23" cy="11" r="1.5" fill="#fbe9ba"/>
        </g>
      </svg>
    `;
    figure.appendChild(arm);

    // Propulseur sous le robot
    const thruster = el("div", "chat-robot__thruster");
    figure.appendChild(thruster);

    robot.appendChild(figure);
    fab.appendChild(robot);

    // Icone de fermeture quand le panneau est ouvert
    const fabClose = icon(["M18 6 6 18", "M6 6l12 12"]);
    fabClose.classList.add("chat-fab__close-icon");
    fab.appendChild(fabClose);

    badge = el("span", "chat-fab__badge", "1");
    badge.hidden = true;
    fab.appendChild(badge);

    // --- Panneau ---
    panel = el("div", "chat-panel");
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "false");
    panel.setAttribute("aria-labelledby", "chat-title");

    // En-tete
    const header = el("div", "chat-header");

    const av = el("div", "chat-header__avatar");
    const avImg = el("img", "chat-header__avatar-img");
    avImg.src = BOT_AVATAR_SRC;
    avImg.alt = "Assistant IA Sif-Eddine";
    av.appendChild(avImg);
    const dot = el("span", "chat-header__dot");
    av.appendChild(dot);
    header.appendChild(av);

    const text = el("div", "chat-header__text");
    titleEl = el("h2", "chat-header__title");
    titleEl.id = "chat-title";
    statusEl = el("p", "chat-header__status");
    text.appendChild(titleEl);
    text.appendChild(statusEl);
    header.appendChild(text);

    // guided tour
    tourBtn = el("button", "chat-header__btn chat-header__btn--tour");
    tourBtn.type = "button";
    tourBtn.appendChild(icon(["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z", "M16.2 7.8l-2.1 6.3-6.3 2.1 2.1-6.3z"]));
    tourBtn.addEventListener("click", startTour);
    header.appendChild(tourBtn);

    // answers read aloud
    if (canSpeak) {
      speakerBtn = el("button", "chat-header__btn chat-header__btn--voice");
      speakerBtn.type = "button";
      speakerBtn.addEventListener("click", () => {
        voiceOn = !voiceOn;
        try { localStorage.setItem(VOICE_KEY, voiceOn ? "1" : "0"); } catch { /* ignore */ }
        // unlock speech inside the tap (iPhone): a silent, empty utterance
        if (voiceOn) {
          try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; window.speechSynthesis.speak(u); } catch { /* ignore */ }
        }
        syncSpeaker();
        if (!voiceOn && window.portfolioAssistant) window.portfolioAssistant.stopSpeaking();
      });
      header.appendChild(speakerBtn);
    }

    leadBtn = el("button", "chat-header__btn chat-header__btn--lead");
    leadBtn.type = "button";
    leadBtn.appendChild(icon(["M4 6h16v12H4z", "M4 7l8 6 8-6"]));
    leadBtn.addEventListener("click", () => openLeadForm());
    header.appendChild(leadBtn);

    const resetBtn = el("button", "chat-header__btn");
    resetBtn.type = "button";
    resetBtn.appendChild(
      icon(["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5"])
    );
    resetBtn.addEventListener("click", reset);
    header.appendChild(resetBtn);

    const closeBtn = el("button", "chat-header__btn");
    closeBtn.type = "button";
    closeBtn.appendChild(icon(["M18 6 6 18", "M6 6l12 12"]));
    closeBtn.addEventListener("click", () => toggle(false));
    header.appendChild(closeBtn);

    panel.appendChild(header);

    // phones: swipe the header down to close the sheet
    let swipeY = null;
    header.addEventListener("touchstart", (e) => {
      swipeY = e.target.closest("button") ? null : e.touches[0].clientY;
    }, { passive: true });
    header.addEventListener("touchmove", (e) => {
      if (swipeY === null) return;
      const dy = Math.max(0, e.touches[0].clientY - swipeY);
      panel.style.transform = `translateY(${dy}px)`;
    }, { passive: true });
    header.addEventListener("touchend", (e) => {
      if (swipeY === null) return;
      const dy = e.changedTouches[0].clientY - swipeY;
      swipeY = null;
      panel.style.transform = "";
      if (dy > 80) toggle(false);
    });

    // Messages
    messagesEl = el("div", "chat-messages");
    messagesEl.setAttribute("role", "log");
    messagesEl.setAttribute("aria-live", "off");
    panel.appendChild(messagesEl);

    // Indicateur d'ecriture
    typingEl = el("div", "chat-typing");
    typingEl.hidden = true;
    typingEl.appendChild(el("span"));
    typingEl.appendChild(el("span"));
    typingEl.appendChild(el("span"));
    panel.appendChild(typingEl);

    // Suggestions
    suggestionsEl = el("div", "chat-suggestions");
    panel.appendChild(suggestionsEl);

    // Mention IA
    panel.appendChild(el("p", "chat-disclaimer"));

    // Bandeau de quota : nombre de questions restantes, ou compte a rebours
    // quand l'API vient de refuser une requete.
    noticeEl = el("div", "chat-notice");
    noticeEl.hidden = true;
    panel.appendChild(noticeEl);

    // Repli
    fallbackEl = el("div", "chat-fallback");
    fallbackEl.hidden = true;
    panel.appendChild(fallbackEl);

    // Barre d'identification visiteur (optionnelle)
    const userBar = el("div", "chat-user-bar");
    userNameInput = el("input", "chat-user-input");
    userNameInput.type = "text";
    userNameInput.maxLength = 60;
    userNameInput.value = getUserName();
    userNameInput.addEventListener("input", () => {
      saveUserName(userNameInput.value.trim());
    });
    userBar.appendChild(userNameInput);
    panel.appendChild(userBar);

    // Formulaire
    const form = el("form", "chat-form");

    inputEl = el("textarea", "chat-input");
    inputEl.rows = 1;
    inputEl.addEventListener("input", onInput);
    inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        submit();
      }
    });
    form.appendChild(inputEl);

    sendBtn = el("button", "chat-send");
    sendBtn.type = "submit";
    sendBtn.appendChild(icon(["M22 2 11 13", "M22 2l-7 20-4-9-9-4z"]));
    form.appendChild(sendBtn);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      submit();
    });

    panel.appendChild(form);

    // Region live pour les lecteurs d'ecran
    liveRegion = el("div", "chat-sr-only");
    liveRegion.setAttribute("aria-live", "polite");
    liveRegion.setAttribute("aria-atomic", "true");
    panel.appendChild(liveRegion);

    fab.addEventListener("click", () => toggle(!isOpen));

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && isOpen) toggle(false);
    });

    document.addEventListener("click", (e) => {
      if (!isOpen) return;
      if (panel.contains(e.target) || fab.contains(e.target)) return;
      toggle(false);
    });

    document.body.appendChild(fab);
    document.body.appendChild(panel);

    applyLabels();
  }

  // ---------------------------------------------------------------------
  // Localisation
  // ---------------------------------------------------------------------

  const SUGGESTION_KEYS = [
    "chat.suggestion_1",
    "chat.suggestion_2",
    "chat.suggestion_3",
  ];

  function syncSpeaker() {
    if (!speakerBtn) return;
    speakerBtn.hidden = lang() === "ar";
    speakerBtn.textContent = "";
    speakerBtn.appendChild(icon(voiceOn
      ? ["M11 5 6 9H2v6h4l5 4z", "M15.5 8.5a5 5 0 0 1 0 7", "M19 5a10 10 0 0 1 0 14"]
      : ["M11 5 6 9H2v6h4l5 4z", "M22 9l-6 6", "M16 9l6 6"]));
    const label = t(voiceOn ? "chat.voice_on" : "chat.voice_off");
    speakerBtn.setAttribute("aria-label", label);
    speakerBtn.setAttribute("title", label);
    speakerBtn.setAttribute("aria-pressed", String(voiceOn));
    speakerBtn.classList.toggle("is-on", voiceOn);
  }

  function applyLabels() {
    const fabLabel = isOpen ? t("chat.close") : t("chat.open");
    fab.setAttribute("aria-label", fabLabel);
    fab.setAttribute("title", fabLabel);
    const bubbleTextEl = fab.querySelector(".chat-robot__bubble-text");
    if (bubbleTextEl) bubbleTextEl.textContent = t("chat.bubble");
    titleEl.textContent = t("chat.title");
    leadBtn.setAttribute("aria-label", t("chat.lead_button"));
    leadBtn.setAttribute("title", t("chat.lead_button"));
    tourBtn.setAttribute("aria-label", t("chat.tour"));
    tourBtn.setAttribute("title", t("chat.tour"));
    syncSpeaker();
    if (userNameInput) {
      userNameInput.setAttribute("placeholder", t("chat.name_placeholder"));
      userNameInput.setAttribute("aria-label", t("chat.name_placeholder"));
    }
    inputEl.setAttribute("placeholder", t("chat.placeholder"));
    inputEl.setAttribute("aria-label", t("chat.placeholder"));
    sendBtn.setAttribute("aria-label", t("chat.send"));
    panel.querySelector(".chat-disclaimer").textContent = t("chat.disclaimer");
    updateStatus();
    renderSuggestions();
    renderFallback();
    // Le bandeau contient un compte a rebours : il doit suivre la langue.
    if (!noticeEl.hidden && noticeEl.textContent) {
      if (cooldownUntil > Date.now()) {
        const left = Math.ceil((cooldownUntil - Date.now()) / 1000);
        showNotice(t("chat.retry_in", { time: formatCountdown(left) }), "warn");
      } else if (quotaExhausted) {
        showNotice(t("chat.error_rate_daily"), "error");
      }
    }
  }

  function updateStatus() {
    if (online === true) {
      statusEl.textContent = t("chat.status_online");
    } else if (online === false) {
      statusEl.textContent = t("chat.status_offline");
    } else {
      statusEl.textContent = t("chat.status_checking");
    }
    const dot = panel.querySelector(".chat-header__dot");
    if (dot) {
      dot.classList.remove("is-online", "is-offline");
      if (online === true) dot.classList.add("is-online");
      if (online === false) dot.classList.add("is-offline");
    }
  }

  function renderSuggestions() {
    suggestionsEl.textContent = "";
    if (history.length > 0) {
      suggestionsEl.hidden = true;
      return;
    }
    suggestionsEl.hidden = false;
    // first chip: the narrated guided tour
    const tourChip = el("button", "chat-chip chat-chip--tour", t("chat.tour_chip"));
    tourChip.type = "button";
    tourChip.addEventListener("click", startTour);
    suggestionsEl.appendChild(tourChip);
    SUGGESTION_KEYS.forEach((key) => {
      const label = t(key);
      if (!label || label === key) return;
      const chip = el("button", "chat-chip", label);
      chip.type = "button";
      chip.addEventListener("click", () => {
        if (streaming) return;
        inputEl.value = label;
        onInput();
        submit();
      });
      suggestionsEl.appendChild(chip);
    });
  }

  function renderFallback() {
    fallbackEl.textContent = "";
    if (fallbackEl.hidden) return;

    fallbackEl.appendChild(el("p", null, t("chat.fallback_text")));

    const actions = el("div", "chat-fallback__actions");

    const lead = el("button", "chat-fallback__link chat-fallback__link--primary", t("chat.action_message"));
    lead.type = "button";
    lead.addEventListener("click", () => openLeadForm());
    actions.appendChild(lead);

    const mail = el("a", "chat-fallback__link", t("chat.fallback_email"));
    mail.href =
      "mailto:" + LINKS.email + "?subject=" +
      encodeURIComponent(t("chat.fallback_mail_subject"));
    actions.appendChild(mail);

    const gh = el("a", "chat-fallback__link", t("chat.fallback_github"));
    gh.href = LINKS.github;
    gh.target = "_blank";
    gh.rel = "noopener noreferrer";
    actions.appendChild(gh);

    const li = el("a", "chat-fallback__link", t("chat.fallback_linkedin"));
    li.href = LINKS.linkedin;
    li.target = "_blank";
    li.rel = "noopener noreferrer";
    actions.appendChild(li);

    fallbackEl.appendChild(actions);
  }

  // ---------------------------------------------------------------------
  // Messages
  // ---------------------------------------------------------------------

  function addMessage(role, text) {
    const cls =
      role === "user"
        ? "chat-msg chat-msg--user"
        : role === "error"
        ? "chat-msg chat-msg--error"
        : "chat-msg chat-msg--bot";

    const node = el("div", cls);
    if (role === "user" || role === "error") {
      node.textContent = text;
    } else {
      renderMessage(node, text);
    }
    messagesEl.appendChild(node);
    scrollToBottom();
    return node;
  }

  function scrollToBottom() {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function announce(text) {
    liveRegion.textContent = text.slice(0, 200);
  }

  function reset() {
    stopStream();
    history = [];
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    messagesEl.textContent = "";
    fallbackEl.hidden = true;
    renderSuggestions();
    addMessage("bot", t("chat.greeting"));
    rendered = true;
    // Le compteur de quota n'est pas dans l'historique : on le redemande.
    checkHealth();
    inputEl.focus();
  }

  // ---------------------------------------------------------------------
  // Health check
  // ---------------------------------------------------------------------

  async function checkHealth() {
    if (!API_URL) {
      online = false;
      updateStatus();
      return;
    }
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), HEALTH_TIMEOUT);
      const res = await fetch(API_URL + "/api/health", {
        method: "GET",
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      online = res.ok;

      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data) applyQuota(data);
      }
    } catch {
      online = false;
    }
    updateStatus();
    syncSendState();
  }

  // ---------------------------------------------------------------------
  // Quota : bandeau + desactivation temporaire de la saisie
  // ---------------------------------------------------------------------

  // Le compteur est decremente a chaque envoi envoye au Worker, pas a chaque
  // reponse affichee : c'est ce que l'API compte reellement.
  function applyQuota(data) {
    if (typeof data.ip_retry_after_sec === "number" && data.ip_remaining <= 0) {
      const left = Math.ceil((cooldownUntil - Date.now()) / 1000);
      const seconds = Math.max(data.ip_retry_after_sec, left);
      startCooldown(seconds);
      return;
    }
    if (typeof data.remaining_today === "number" && data.remaining_today <= 0) {
      quotaExhausted = true;
      showNotice(t("chat.error_rate_daily"), "error");
      blockInput(t("chat.error_rate_daily"));
      return;
    }
    // Le compteur du jour est de nouveau disponible : on leve le blocage dur.
    if (quotaExhausted) {
      quotaExhausted = false;
      clearNotice();
    }
    if (typeof data.remaining_today === "number") {
      // N'affiche le bandeau que s'il reste 3 questions ou moins aujourd'hui
      if (data.remaining_today <= 3) {
        showNotice(t("chat.quota_left", { n: data.remaining_today }), "warn");
      } else {
        clearNotice();
      }
    }
  }

  function showNotice(text, kind) {
    if (!noticeEl) return;
    noticeEl.textContent = text;
    // Les deux variantes doivent se remplacer mutuellement : un ancien
    // is-warn resterait sinon sur un message d'erreur.
    noticeEl.classList.toggle("is-warn", kind === "warn");
    noticeEl.classList.toggle("is-error", kind === "error");
    noticeEl.hidden = false;
  }

  function clearNotice() {
    if (!noticeEl) return;
    noticeEl.hidden = true;
    noticeEl.textContent = "";
  }

  function startCooldown(seconds) {
    cooldownUntil = Date.now() + Math.max(1, seconds) * 1000;
    // Desactivation immediate de la saisie, pas seulement a l'echange du
    // prochain titre : un envoi pendant le compte a rebours serait refuse.
    blockInput(t("chat.retry_in", { time: formatCountdown(seconds) }));

    if (cooldownTimer) clearInterval(cooldownTimer);
    cooldownTimer = setInterval(() => {
      const left = Math.ceil((cooldownUntil - Date.now()) / 1000);
      if (left <= 0) {
        clearInterval(cooldownTimer);
        cooldownTimer = null;
        cooldownUntil = 0;
        clearNotice();
        syncSendState();
        checkHealth(); // confirme la levee aupres de l'API
        return;
      }
      showNotice(t("chat.retry_in", { time: formatCountdown(left) }), "warn");
      syncSendState();
    }, 1000);

    showNotice(t("chat.retry_in", { time: formatCountdown(seconds) }), "warn");
    syncSendState();
  }

  function formatCountdown(seconds) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    if (m <= 0) return String(s) + "s";
    return m + ":" + String(s).padStart(2, "0");
  }

  // Desactive la saisie ET le bouton d'envoi : un appel envoye pendant un
  // cooldown serait refuse par l'API, donc inutile et comptabilise quand meme
  // comme une tentative.
  function blockInput(reason) {
    if (streaming) return; // la transaction en cours n'est pas interrompue
    if (inputEl) inputEl.disabled = true;
    if (sendBtn) {
      sendBtn.disabled = true;
      sendBtn.classList.add("is-blocked");
      sendBtn.setAttribute("aria-label", reason || t("chat.send"));
      sendBtn.setAttribute("title", reason || t("chat.send"));
    }
  }

  // Reapplique l'etat de blocage apres un changement de langue ou la fin du
  // streaming. Sans le test quotaExhausted, la fin du compte a rebours
  // reautoriserait la saisie alors que le quota du jour est toujours epuise.
  function syncSendState() {
    if (streaming || !inputEl || !sendBtn) return;

    if (quotaExhausted) {
      blockInput(t("chat.error_rate_daily"));
      return;
    }
    if (cooldownUntil > Date.now()) return; // l'intervalle met a jour le texte

    inputEl.disabled = false;
    sendBtn.classList.remove("is-blocked");
    sendBtn.removeAttribute("aria-label");
    sendBtn.removeAttribute("title");
    onInput();
  }

  // ---------------------------------------------------------------------
  // Ouverture / fermeture
  // ---------------------------------------------------------------------

  // The conversation is drawn into the panel once, then kept: opening the
  // chat again no longer repeats the greeting or replays the history.
  let rendered = false;
  function renderConversation() {
    messagesEl.textContent = "";
    addMessage("bot", t("chat.greeting"));
    history.forEach((m) => addMessage(m.role === "user" ? "user" : "bot", m.text));
    rendered = true;
  }

  function toggle(next) {
    isOpen = next === undefined ? !isOpen : !!next;
    panel.hidden = !isOpen;
    fab.classList.toggle("is-open", isOpen);
    const fabLabel = isOpen ? t("chat.close") : t("chat.open");
    fab.setAttribute("aria-label", fabLabel);
    fab.setAttribute("title", fabLabel);

    if (isOpen) {
      closeInvite();
      document.body.classList.add("chat-open");
      badge.hidden = true;
      const bubble = fab.querySelector(".chat-robot__bubble");
      if (bubble) bubble.classList.add("is-dismissed");

      if (!rendered) renderConversation();
      renderSuggestions();

      inputEl.focus();
      checkHealth();
      scrollToBottom();
    } else {
      document.body.classList.remove("chat-open");
      if (window.portfolioAssistant) window.portfolioAssistant.stopSpeaking();
      fab.focus();
    }
  }

  // ---------------------------------------------------------------------
  // Saisie
  // ---------------------------------------------------------------------

  function onInput() {
    inputEl.style.height = "auto";
    inputEl.style.height = Math.min(inputEl.scrollHeight, 96) + "px";
    sendBtn.disabled = !inputEl.value.trim();
  }

  function setBusy(busy) {
    streaming = busy;
    inputEl.disabled = busy;
    sendBtn.classList.toggle("is-streaming", busy);
    if (busy) {
      // Le bouton reste cliquable : il sert alors a interrompre le flux.
      sendBtn.setAttribute("aria-label", t("chat.stop"));
      sendBtn.setAttribute("title", t("chat.stop"));
    } else if (quotaExhausted || cooldownUntil > Date.now()) {
      // La saisie reste bloquee : le bandeau affiche deja la raison.
      syncSendState();
    } else {
      sendBtn.classList.remove("is-blocked");
      sendBtn.removeAttribute("aria-label");
      sendBtn.removeAttribute("title");
      onInput();
    }
  }

  function stopStream() {
    userStopped = true;
    if (abortController) {
      try {
        abortController.abort();
      } catch {
        /* ignore */
      }
      abortController = null;
    }
    setBusy(false);
  }

  // ---------------------------------------------------------------------
  // Envoi
  // ---------------------------------------------------------------------

  function buildPayload() {
    return {
      sessionId: getSessionId(),
      lang: lang(),
      userName: getUserName() || (userNameInput ? userNameInput.value.trim() : ""),
      messages: history
        .slice(-8)
        .map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.text })),
    };
  }

  // POST /api/chat and read the server-sent events. Used by the panel and by
  // the terminal (ask). Network errors are thrown; API errors are returned.
  async function streamChat(payload, signal, onDelta) {
    const res = await fetch(API_URL + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });

    if (!res.ok || !res.body) {
      let code = "http_" + res.status;
      let detail = null;
      try {
        const data = await res.json();
        if (data && data.error) code = data.error;
        detail = data;
      } catch {
        /* pas de corps JSON */
      }
      return { failure: code, detail };
    }

    let failure = null;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split("\n\n");
      buffer = frames.pop() || "";
      for (const frame of frames) {
        for (const line of frame.split("\n")) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const raw = trimmed.slice(5).trim();
          if (!raw) continue;
          try {
            const evt = JSON.parse(raw);
            if (evt.type === "delta" && typeof evt.text === "string") onDelta(evt.text);
            else if (evt.type === "error") failure = evt.error || "upstream_error";
          } catch {
            /* frame incomplete */
          }
        }
      }
    }
    return { failure, detail: null };
  }

  // Question asked from the terminal: same session and history as the panel,
  // so the conversation carries on in the chat. Returns { answer, error }.
  async function ask(text, onDelta, signal) {
    text = String(text || "").trim().slice(0, MAX_SEND_CHARS);
    if (!text) return { answer: "", error: null };
    if (!API_URL) return { answer: "", error: t("chat.error_no_api") };
    if (streaming) return { answer: "", error: t("chat.error_generic") };
    if (quotaExhausted) return { answer: "", error: t("chat.error_rate_daily") };
    if (cooldownUntil > Date.now()) return { answer: "", error: t("chat.error_rate") };

    history.push({ role: "user", text });
    let answer = "";
    let r;
    setState("thinking", true);
    try {
      r = await streamChat(buildPayload(), signal, (d) => {
        answer += d;
        if (onDelta) onDelta(d);
      });
    } catch (err) {
      if (err && err.name === "AbortError") r = { failure: answer ? null : "aborted" };
      else r = { failure: "network_error" };
    }
    setState("thinking", false);
    if (!r.failure) setState("happy", true);
    const f = r.failure;
    if (f) {
      if (!answer) history.pop();
      if (f === "aborted") return { answer, error: null };
      if (f === "rate_limited" || f === "http_429") {
        const d = r.detail || {};
        if (d.scope === "global" || d.remaining_today === 0) return { answer, error: t("chat.error_rate_daily") };
        return { answer, error: t("chat.error_rate") };
      }
      if (f === "upstream_timeout" || f === "network_error") return { answer, error: t("chat.error_network") };
      if (!answer) return { answer, error: t("chat.error_generic") };
    }
    answer = answer.trim();
    if (answer) history.push({ role: "bot", text: answer });
    saveHistory();
    rendered = false; // the panel redraws with these messages at next opening
    if (isOpen) { renderConversation(); renderSuggestions(); scrollToBottom(); }
    return { answer, error: null };
  }

  async function submit() {
    if (streaming) {
      stopStream();
      return;
    }

    const text = inputEl.value.trim().slice(0, MAX_SEND_CHARS);
    if (!text) return;

    // Quota atteint : on refuse l'envoi localement plutot que de subir un
    // nouveau 429. Le message de l'API a deja ete affiche dans le bandeau.
    if (quotaExhausted || cooldownUntil > Date.now()) return;

    // Si le repli etait affiche suite a une erreur precedente, on le masque
    // pour permettre a l'utilisateur de retenter normalement l'envoi vers l'API.
    if (!fallbackEl.hidden) {
      fallbackEl.hidden = true;
    }

    addMessage("user", text);
    history.push({ role: "user", text });
    suggestionsEl.hidden = true;
    inputEl.value = "";
    onInput();
    saveHistory();

    if (!API_URL) {
      showFallback(t("chat.error_no_api"));
      return;
    }

    setBusy(true);
    setState("thinking", true);
    if (window.portfolioAssistant) window.portfolioAssistant.stopSpeaking();
    userStopped = false;
    typingEl.hidden = false;
    scrollToBottom();

    const botNode = addMessage("bot", "");
    let answer = "";
    let rafId = null;

    const paint = () => {
      rafId = null;
      renderMessage(botNode, answer);
      scrollToBottom();
    };

    abortController = new AbortController();
    const timer = setTimeout(() => {
      try {
        abortController.abort();
      } catch {
        /* ignore */
      }
    }, STREAM_TIMEOUT);

    let failure = null;
    let failureDetail = null;

    try {
      const r = await streamChat(buildPayload(), abortController.signal, (delta) => {
        answer += delta;
        if (!rafId) rafId = requestAnimationFrame(paint);
      });
      failure = r.failure;
      failureDetail = r.detail;
    } catch (err) {
      // Arret volontaire de l'utilisateur : la reponse partielle est conservee.
      if (!userStopped) {
        failure =
          err && err.name === "AbortError" ? "upstream_timeout" : "network_error";
      }
    } finally {
      clearTimeout(timer);
      abortController = null;
      if (rafId) {
        cancelAnimationFrame(rafId);
        renderMessage(botNode, answer);
      }
      typingEl.hidden = true;
      setBusy(false);
      setState("thinking", false);
    }

    if (failure) {
      console.error("[portfolio-chat] Erreur requête :", failure, failureDetail);
      botNode.remove();

      if (failure === "rate_limited" || failure === "http_429") {
        handleRateLimit(failureDetail, failure);
        return;
      }

      if (FALLBACK_CODES.has(failure) || failure === "network_error") {
        showFallback(failure);
        return;
      }

      const msg =
        failure === "invalid_request"
          ? t("chat.error_request")
          : t("chat.error_generic");
      addMessage("error", msg);
      announce(msg);
      return;
    }

    answer = answer.trim();
    if (!answer) {
      botNode.remove();
      showFallback("empty_answer");
      return;
    }

    history.push({ role: "bot", text: answer });
    saveHistory();
    renderMessage(botNode, answer);
    renderActions(botNode, text, answer);
    setState("happy", true);
    window.dispatchEvent(new CustomEvent("chat:answer", { detail: { question: text, answer } }));
    // no reading aloud in Arabic: browsers have no good Arabic / Darija voice
    if (voiceOn && lang() !== "ar") withAssistant((a) => a.speak(answer));
    // "show me ..." on a large screen: the assistant drives the page itself
    const target = showTarget(text, answer);
    if (target && wantsShow(text) && window.innerWidth > 900) {
      setTimeout(() => withAssistant((a) => a.show(target)), 600);
    }
    scrollToBottom();
    announce(answer);
  }

  // ---------------------------------------------------------------------
  // Boutons d'action sous les reponses (CV, projets, contact...)
  // ---------------------------------------------------------------------

  // minuscules + sans accents, pour des regles simples en fr/en/ar
  const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  const PROJECT_RULES = [
    { re: /surveillan|supervision|examen|exam\b|exams|keycloak|امتحان|مراقبة/, href: "project1.html", key: "projects.p1_title" },
    { re: /ordonnance|prescription|eordo|medic|medical|وصفات|طبي/, href: "project2.html", key: "projects.p2_title" },
    { re: /hackathon|hackaton|multi-?agent|capgemini|genai|ocr|documentaire|هاكاثون/, href: "project3.html", key: "projects.p3_title" },
    { re: /apprentissage|learning|evaluation|e-?learning|تعلم|تقييم/, href: "project4.html", key: "projects.p4_title" },
  ];

  // what part of the page a question is about: a project card or a section
  const SECTION_RULES = [
    { re: /projet|project|portfolio|realis|مشروع|مشاريع/, id: "projects" },
    { re: /competen|skill|stack|techno|langage|framework|outil|tool|مهار|تقني/, id: "skills" },
    { re: /experien|parcours|formation|stage|internship|education|diplome|degree|journey|etud|خبر|تكوين|تدريب|دراس/, id: "journey" },
    { re: /contact|joindre|reach|e-?mail|telephone|phone|تواصل|اتصال/, id: "contact" },
    { re: /a propos|about|qui est|who is|profil|profile|presente|نبذة|من هو/, id: "about" },
  ];
  function showTarget(question, answer) {
    const q = fold(question);
    for (const r of PROJECT_RULES) if (r.re.test(q)) return { project: r.href, name: t(r.key) };
    for (const r of SECTION_RULES) if (r.re.test(q)) return { section: r.id };
    const a = fold(answer);
    for (const r of PROJECT_RULES) if (r.re.test(a)) return { project: r.href, name: t(r.key) };
    return null;
  }
  // the visitor explicitly asks to see something
  const wantsShow = (question) =>
    /\b(montre|montrez|affiche|voir|vois|ou est|ou sont|show|see|where|display|take me|go to|emmene|wrini|werini|fin kayn|fin l)\b|أرني|وريني|اعرض|أين|فين/.test(fold(question));
  const sectionName = (id) => {
    const link = document.querySelector(`.nav__link[href$="#${id}"]`);
    return link ? link.textContent.trim() : id;
  };

  function suggestActions(question, answer) {
    const q = fold(question);
    const all = q + " \n " + fold(answer);
    const out = [];
    const add = (a) => { if (out.length < 3 && !out.some((o) => o.id === a.id)) out.push(a); };

    const target = showTarget(question, answer);
    if (target) {
      add({
        id: "show",
        label: t("chat.action_show", { name: target.name || sectionName(target.section) }),
        show: target,
      });
    }

    if (/\bcv\b|curriculum|resume|سيرة/.test(all)) {
      add({ id: "cv", label: t("chat.action_cv"), href: LINKS.cv, download: true });
    }
    // projets : d'abord ceux cites dans la question, puis dans la reponse
    [q, all].forEach((txt) =>
      PROJECT_RULES.forEach((r) => {
        if (r.re.test(txt)) add({ id: r.href, label: t("chat.action_project", { name: t(r.key) }), href: r.href });
      })
    );
    // contact : intention large dans la question, mots explicites dans la reponse
    if (/contact|recrut|embauch|hire|hiring|recruit|\bcdi\b|offre|offer|poste|job|disponib|available|e-?mail|joindre|reach|entretien|interview|توظيف|تواصل|اتصال|متاح|وظيفة/.test(q) ||
        /contact|e-?mail|joindre|reach out|تواصل/.test(fold(answer))) {
      add({ id: "lead", label: t("chat.action_message"), lead: true });
      add({ id: "linkedin", label: t("chat.action_linkedin"), href: LINKS.linkedin, external: true });
    }
    if (/github|code source|source code|repo|depot|كود/.test(all)) {
      add({ id: "github", label: t("chat.action_github"), href: LINKS.github, external: true });
    }
    return out;
  }

  function renderActions(botNode, question, answer) {
    const actions = suggestActions(question, answer);
    if (!actions.length) return;
    const row = el("div", "chat-actions");
    actions.forEach((a) => {
      let node;
      if (a.show) {
        node = el("button", "chat-action chat-action--show", a.label);
        node.type = "button";
        node.addEventListener("click", () => withAssistant((x) => x.show(a.show)));
      } else if (a.lead) {
        node = el("button", "chat-action chat-action--primary", a.label);
        node.type = "button";
        node.addEventListener("click", () => openLeadForm());
      } else {
        node = el("a", "chat-action", a.label);
        node.href = a.href;
        if (a.download) node.setAttribute("download", "");
        if (a.external) {
          node.target = "_blank";
          node.rel = "noopener noreferrer";
        }
      }
      row.appendChild(node);
    });
    botNode.after(row);
  }

  // ---------------------------------------------------------------------
  // "Laisser un message" : formulaire dans le chat, envoye via Formspree
  // ---------------------------------------------------------------------

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function openLeadForm() {
    if (!isOpen) toggle(true);
    const existing = messagesEl.querySelector(".chat-lead");
    if (existing) {
      existing.scrollIntoView({ block: "nearest" });
      const first = existing.querySelector("input:not([type=hidden]), textarea");
      if (first) first.focus();
      return;
    }

    const form = el("form", "chat-lead");
    form.noValidate = true;
    form.appendChild(el("p", "chat-lead__title", t("chat.lead_title")));

    const field = (tag, name, labelKey, type) => {
      const wrap = el("label", "chat-lead__field");
      wrap.appendChild(el("span", null, t(labelKey)));
      const input = el(tag, "chat-lead__input");
      input.name = name;
      if (type) input.type = type;
      if (tag === "textarea") input.rows = 3;
      input.maxLength = tag === "textarea" ? 1500 : 120;
      wrap.appendChild(input);
      form.appendChild(wrap);
      return input;
    };
    const nameIn = field("input", "name", "chat.lead_name", "text");
    const emailIn = field("input", "email", "chat.lead_email", "email");
    const msgIn = field("textarea", "message", "chat.lead_message");
    nameIn.value = getUserName() || (userNameInput ? userNameInput.value.trim() : "");
    nameIn.autocomplete = "name";
    emailIn.autocomplete = "email";

    // Pot de miel anti-spam (champ invisible)
    const trap = el("input");
    trap.type = "text";
    trap.name = "_gotcha";
    trap.tabIndex = -1;
    trap.autocomplete = "off";
    trap.className = "chat-lead__trap";
    trap.setAttribute("aria-hidden", "true");
    form.appendChild(trap);

    const status = el("p", "chat-lead__status");
    status.setAttribute("role", "status");
    form.appendChild(status);

    const actions = el("div", "chat-lead__actions");
    const cancel = el("button", "chat-lead__btn", t("chat.lead_cancel"));
    cancel.type = "button";
    cancel.addEventListener("click", () => form.remove());
    const send = el("button", "chat-lead__btn chat-lead__btn--primary", t("chat.lead_send"));
    send.type = "submit";
    actions.appendChild(cancel);
    actions.appendChild(send);
    form.appendChild(actions);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = nameIn.value.trim();
      const email = emailIn.value.trim();
      const message = msgIn.value.trim();
      status.className = "chat-lead__status";
      if (!name || !EMAIL_RE.test(email) || message.length < 2) {
        status.textContent = t("chat.lead_invalid");
        status.classList.add("is-error");
        (!name ? nameIn : !EMAIL_RE.test(email) ? emailIn : msgIn).focus();
        return;
      }
      if (trap.value) { form.remove(); return; }

      saveUserName(name);
      if (userNameInput && !userNameInput.value) userNameInput.value = name;

      const data = new FormData();
      data.append("name", name);
      data.append("email", email);
      data.append("message", message);
      data.append("_subject", "Message via l'assistant du portfolio — " + name);
      data.append("source", "chatbot");
      data.append("page", location.href);
      data.append("lang", lang());
      const asked = history.filter((m) => m.role === "user").slice(-4).map((m) => "- " + m.text).join("\n");
      if (asked) data.append("questions_posees", asked);

      send.disabled = true;
      cancel.disabled = true;
      status.textContent = t("chat.lead_sending");
      try {
        const res = await fetch(LEAD_ENDPOINT, {
          method: "POST",
          body: data,
          headers: { Accept: "application/json" },
        });
        if (!res.ok) throw new Error("http_" + res.status);
        // copy for the private dashboard; the email has already gone, so a failure here is silent
        fetch(API_URL + "/api/contact", {
          method: "POST",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, email, message, sessionId: getSessionId(), lang: lang() }),
        }).catch(() => {});
        form.remove();
        const ok = t("chat.lead_ok", { name });
        addMessage("bot", ok);
        announce(ok);
      } catch {
        send.disabled = false;
        cancel.disabled = false;
        status.textContent = "";
        status.classList.add("is-error");
        status.appendChild(document.createTextNode(t("chat.lead_error") + " "));
        const a = el("a", null, LINKS.email);
        a.href = "mailto:" + LINKS.email;
        status.appendChild(a);
      }
    });

    messagesEl.appendChild(form);
    scrollToBottom();
    (nameIn.value ? (emailIn.value ? msgIn : emailIn) : nameIn).focus();
  }

  // Un 429 a trois origines distinctes, et une seule depend du Worker.
  // Chacune a son propre message : dire "reessayez dans 5 minutes" alors que le
  // quota du jour est epuise est le bug d'origine de ce bandeau.
  function handleRateLimit(detail, code) {
    const scope = detail && detail.scope;

    if (scope === "global" || (detail && detail.remaining_today === 0)) {
      quotaExhausted = true;
      showNotice(t("chat.error_rate_daily"), "error");
      blockInput(t("chat.error_rate_daily"));
      announce(t("chat.error_rate_daily"));
      return;
    }

    if (scope === "upstream") {
      const msg = t("chat.error_rate_upstream");
      addMessage("error", msg);
      announce(msg);
      return;
    }

    // scope "ip" : l'Worker renvoie la seconde exacte de levee. Si le corps est
    // vide (ancien deploiement, ou 429 d'un proxy), on retombe sur la fenetre
    // de 5 minutes plutot que d'afficher un message muet.
    const seconds =
      detail && typeof detail.retry_after_sec === "number"
        ? detail.retry_after_sec
        : 300;

    if (code === "http_429") {
      // Aucune information exploitable : un message classique vaut mieux
      // qu'un compte a rebours fabrique.
      const msg = t("chat.error_rate");
      addMessage("error", msg);
      announce(msg);
      return;
    }

    startCooldown(seconds);
    announce(t("chat.retry_in", { time: formatCountdown(seconds) }));
  }

  function showFallback(code) {
    fallbackEl.hidden = false;
    renderFallback();
    let msg;
    if (code === "upstream_timeout" || code === "network_error") {
      msg = t("chat.error_network");
    } else if (
      code === "token_rejected" ||
      code === "hf_token_rejected" ||
      code === "server_misconfigured"
    ) {
      msg = t("chat.error_config");
    } else if (code === "upstream_error" || code === "internal_error") {
      msg = t("chat.error_generic");
    } else {
      msg = t("chat.error_quota");
    }
    addMessage("error", msg);
    announce(msg);
  }

  // ---------------------------------------------------------------------
  // Initialisation
  // ---------------------------------------------------------------------

  function init() {
    if (!API_URL) return; // pas de widget si l'API n'est pas configuree
    build();
    history = loadHistory();

    // the detailed robot is drawn once the page has loaded: painting it
    // during the first frames was the main cost of the page start
    const showRobot = () => fab.classList.add("is-ready");
    const robotLater = () => (window.requestIdleCallback || setTimeout)(showRobot, { timeout: 2500 });
    if (document.readyState === "complete") setTimeout(robotLater, 1200);
    else window.addEventListener("load", () => setTimeout(robotLater, 1200), { once: true });

    // the robot's eyes follow the mouse (desktop only: phones stay light)
    if (fine && !calm) {
      const eyes = fab.querySelector(".chat-robot__eyes");
      let raf = 0, px = 0, py = 0;
      window.addEventListener("pointermove", (e) => {
        px = e.clientX; py = e.clientY;
        if (raf || !eyes) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          const r = fab.getBoundingClientRect();
          const dx = px - (r.left + r.width / 2);
          const dy = py - (r.top + r.height / 2);
          const d = Math.hypot(dx, dy) || 1;
          const k = Math.min(1, d / 260);
          eyes.style.setProperty("--ex", ((dx / d) * 3 * k).toFixed(2) + "px");
          eyes.style.setProperty("--ey", ((dy / d) * 2.4 * k).toFixed(2) + "px");
        });
      }, { passive: true });
    }

    if (!isOpen) {
      badge.hidden = history.length === 0;
    }

    // Re-localisation complete a chaque changement de langue du site
    window.addEventListener("langchange", () => {
      const wasOpen = isOpen;
      applyLabels();
      if (wasOpen) {
        // Re-rend la conversation pour la nouvelle langue de l'interface.
        // Le contenu de l'IA conserve la langue du message d'origine.
        renderConversation();
        scrollToBottom();
      } else {
        rendered = false; // redrawn in the new language at the next opening
      }
    });

    // index.html#tour (from a project page or a shared link) starts the tour
    if (location.hash === "#tour") {
      window.history.replaceState(null, "", location.pathname + location.search);
      setTimeout(() => withAssistant((a) => a.tour.start()), 900);
    } else {
      maybeInvite();
    }
    // "Visite guidée" buttons in the page (hero)
    document.querySelectorAll("[data-tour]").forEach((b) => b.addEventListener("click", startTour));

    // Verifie la disponibilite de l'API, mais apres le chargement (l'ouverture
    // du chat la verifie de toute facon) : rien ne passe avant la page
    const later = () => (window.requestIdleCallback || setTimeout)(() => { if (online === null) checkHealth(); }, { timeout: 4000 });
    if (document.readyState === "complete") setTimeout(later, 3000);
    else window.addEventListener("load", () => setTimeout(later, 3000), { once: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  // Expose pour le diagnostic
  window.portfolioChat = {
    startTour,
    toggle,
    reset,
    ask,
    open: () => toggle(true),
    close: () => toggle(false),
    lead: () => openLeadForm(),
    setState,
    loadAssistant,
    isOpen: () => isOpen,
    get history() { return history; },
  };
})();

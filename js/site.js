(() => {
  "use strict";

  const root = document.documentElement;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isTouch = window.matchMedia("(pointer: coarse)").matches;

  /* ========== I18N ========== */
  const langButtons = document.querySelectorAll(".lang-switch button");
  const syncLang = () => {
    const lang = window.i18n ? window.i18n.getLang() : "fr";
    langButtons.forEach((b) => {
      const on = b.dataset.lang === lang;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", String(on));
    });
  };

  if (window.i18n) window.i18n.init();
  syncLang();
  langButtons.forEach((b) => b.addEventListener("click", () => window.i18n && window.i18n.setLanguage(b.dataset.lang)));
  window.addEventListener("langchange", syncLang);

  /* ========== INTRO ==========
     No loader: the hero is painted at once and animates in with CSS
     (css/site.css, .intro). The 3D background starts later on its own
     (js/scene.js) and fades in over the CSS background. */
  root.classList.add("is-ready");
  // next frame: every listener below (counters...) is registered by then
  requestAnimationFrame(() => window.dispatchEvent(new Event("intro:start")));

  window.addEventListener("scene:ready", (e) => {
    // a late-loading scene still takes over from the CSS fallback
    if (e.detail && e.detail.ok) root.classList.remove("no-webgl");
    else root.classList.add("no-webgl");
  });

  /* ========== NAV ========== */
  const nav = document.getElementById("nav");
  const burger = document.getElementById("navToggle");

  const setMenu = (open) => {
    nav.classList.toggle("is-open", open);
    burger.setAttribute("aria-expanded", String(open));
    document.body.style.overflow = open ? "hidden" : "";
  };

  burger.addEventListener("click", () => setMenu(!nav.classList.contains("is-open")));
  document.querySelectorAll(".nav__link").forEach((l) => l.addEventListener("click", () => setMenu(false)));
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") setMenu(false); });

  /* ========== TERMINAL ==========
     Ctrl/Cmd+K, the ` key or a [data-terminal] button opens a developer
     terminal; data-terminal="play" also runs that command. Its files load on first use only, so the page pays nothing. */
  const TERM_V = "5.22.0";
  let termLoad = null;
  const loadTerminal = () => termLoad || (termLoad = new Promise((resolve, reject) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = `css/terminal.css?v=${TERM_V}`;
    document.head.appendChild(css);
    const js = document.createElement("script");
    js.src = `js/terminal.js?v=${TERM_V}`;
    js.onload = () => (window.portfolioTerminal ? resolve(window.portfolioTerminal) : reject());
    js.onerror = () => { termLoad = null; reject(); };
    document.head.appendChild(js);
  }));
  const openTerminal = (opener, command) => {
    setMenu(false);
    loadTerminal().then((t) => t.toggle(opener, command)).catch(() => {});
  };
  document.querySelectorAll("[data-terminal]").forEach((b) => b.addEventListener("click", () => openTerminal(b, b.dataset.terminal)));
  window.addEventListener("keydown", (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openTerminal(document.activeElement);
    } else if (e.key === "`" && !typing && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      openTerminal(document.activeElement);
    }
  });

  let teaserShown = false;
  const onScroll = () => {
    nav.classList.toggle("is-scrolled", window.scrollY > 20);
    // the chat teaser bubble shows once, briefly, after the visitor leaves the hero
    if (!teaserShown && window.scrollY > window.innerHeight * 0.6) {
      teaserShown = true;
      document.body.classList.add("chat-teaser");
      setTimeout(() => document.body.classList.remove("chat-teaser"), 7000);
    }
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // active section
  const links = [...document.querySelectorAll(".nav__link")];
  // on the project pages the links point to index.html#...: nothing to track
  const sections = links
    .filter((l) => (l.getAttribute("href") || "").startsWith("#"))
    .map((l) => document.querySelector(l.getAttribute("href")))
    .filter(Boolean);

  const setActive = () => {
    if (!sections.length) return;
    const y = window.scrollY + window.innerHeight * 0.35;
    let current = sections[0];
    sections.forEach((s) => { if (s.offsetTop <= y) current = s; });
    links.forEach((l) => l.classList.toggle("is-active", l.getAttribute("href") === "#" + current.id));
  };
  window.addEventListener("scroll", setActive, { passive: true });
  setActive();

  /* ========== GIT LINE ==========
     Scroll progress drawn as a Git graph: one commit per section, and a
     branch with one commit per project. It repeats the menu and the project
     cards for the mouse only, so it is hidden from keyboard and screen readers. */
  const cards = [...document.querySelectorAll(".project")];
  if (sections.length && cards.length) {
    const GAP = 54, STEP = 26, TOP = 12, X = 12, BX = 30;
    const forkAt = sections.findIndex((s) => s.id === "projects");
    const ys = [];
    sections.forEach((_, i) => ys.push(i ? ys[i - 1] + (i - 1 === forkAt ? STEP * (cards.length + 1) : GAP) : TOP));
    const y0 = ys[forkAt], y1 = ys[forkAt + 1], end = ys[ys.length - 1];
    const trunk = `M${X} ${TOP}V${end}`;
    const branch = `M${X} ${y0}C${X} ${y0 + 14} ${BX} ${y0 + 8} ${BX} ${y0 + STEP}V${y1 - STEP}C${BX} ${y1 - 8} ${X} ${y1 - 14} ${X} ${y1}`;
    const graph = `<svg width="42" height="${end + TOP}"><path d="${branch}"/><path d="${trunk}"/></svg>`;

    const line = document.createElement("div");
    line.className = "gitline";
    line.setAttribute("aria-hidden", "true");
    // the lit copy is painted once and uncovered by a sliding window: moving it
    // costs no repaint while scrolling
    line.innerHTML = `<i class="gitline__bar"></i>${graph}<div class="gitline__lit">${graph}</div>`;
    const bar = line.firstChild;
    const lit = line.lastChild;
    const litGraph = lit.firstChild;
    const commit = (cls, x, y, href) => {
      const a = document.createElement("a");
      a.className = "gitline__commit " + cls;
      a.href = href;
      a.tabIndex = -1;
      a.style.cssText = `--x:${x}px;--y:${y}px`;
      a.append(document.createElement("span"));
      line.append(a);
      return a;
    };
    const dots = sections.map((s, i) => commit("", X, ys[i], "#" + s.id));
    const twigs = cards.map((c, i) => commit("gitline__commit--project", BX, y0 + STEP * (i + 1), c.querySelector("a[href]").getAttribute("href")));
    const label = () => {
      dots.forEach((d, i) => { d.firstChild.textContent = links[i].textContent; });
      twigs.forEach((d, i) => { d.firstChild.textContent = cards[i].querySelector(".project__title").textContent; });
    };
    label();
    window.addEventListener("langchange", label);
    document.body.append(line);

    let stops = [];
    let queued = false;
    let shown = "";
    const clamp = (v) => Math.min(Math.max(v, 0), 1);
    const draw = () => {
      queued = false;
      const y = window.scrollY;
      let at = 0;
      stops.forEach((v, i) => { if (y >= v - 1) at = i; });
      const next = at + 1 < stops.length ? clamp((y - stops[at]) / (stops[at + 1] - stops[at] || 1)) : 0;
      const len = ys[at] + (at + 1 < ys.length ? next * (ys[at + 1] - ys[at]) : 0);
      const covered = end + TOP - len;
      bar.style.transform = `scaleY(${(len - TOP) / (end - TOP)})`;
      lit.style.transform = `translateY(${-covered}px)`;
      litGraph.style.transform = `translateY(${covered}px)`;
      const merged = twigs.filter((_, i) => len >= y0 + STEP * (i + 1)).length;
      if (shown === `${at} ${merged}`) return;
      shown = `${at} ${merged}`;
      dots.forEach((d, i) => { d.classList.toggle("is-done", i <= at); d.classList.toggle("is-head", i === at); });
      twigs.forEach((d, i) => d.classList.toggle("is-done", i < merged));
    };
    // a few updates per second are enough: a CSS transition fills the gaps on the GPU
    const queue = () => { if (!queued) { queued = true; setTimeout(draw, 80); } };
    // same trigger height as the menu; the last commit is reached at the bottom at the latest
    const measureStops = () => {
      const max = root.scrollHeight - window.innerHeight;
      stops = sections.map((s, i) => (i ? Math.min(s.offsetTop - window.innerHeight * 0.35, max) : 0));
      queue();
    };
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", measureStops);
    new ResizeObserver(measureStops).observe(document.body);
  }

  /* ========== SKILLS <-> PROJECTS ==========
     data-tech on each project card is the single source: it holds only what
     the project page itself names. */
  const techOf = (card) => card.dataset.tech.split(",");
  document.querySelectorAll("#skills .chips span").forEach((chip) => {
    const tech = chip.textContent;
    const used = cards.filter((c) => techOf(c).includes(tech));
    if (!used.length) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = tech;
    btn.setAttribute("aria-expanded", "false");
    chip.replaceWith(btn);
    btn.addEventListener("click", () => {
      const wasOpen = btn.getAttribute("aria-expanded") === "true";
      const skill = btn.closest(".skill");
      skill.querySelector(".found")?.remove();
      skill.querySelectorAll("[aria-expanded]").forEach((b) => b.setAttribute("aria-expanded", "false"));
      if (wasOpen) return;
      btn.setAttribute("aria-expanded", "true");
      const found = document.createElement("div");
      found.className = "found";
      found.innerHTML = '<p class="cmd" dir="ltr" aria-hidden="true"><b>$</b> grep <q></q></p>';
      found.querySelector("q").textContent = tech;
      used.forEach((c) => {
        const from = c.querySelector(".project__title a");
        const a = document.createElement("a");
        a.href = from.getAttribute("href");
        a.dataset.i18n = from.dataset.i18n; // follows a language change
        a.textContent = from.textContent;
        found.append(a);
      });
      btn.closest(".chips").after(found);
    });
  });

  const filter = document.querySelector(".filter");
  if (filter) {
    const all = filter.querySelector("button");
    const count = filter.querySelector(".filter__count");
    const choose = (btn, tech) => {
      filter.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      cards.forEach((c) => { c.hidden = !!tech && !techOf(c).includes(tech); });
      count.textContent = `${cards.filter((c) => !c.hidden).length} / ${cards.length}`;
    };
    // the technologies written on the cards, most used first
    const shownTech = cards.flatMap((c) => [...c.querySelectorAll(".chips span")].map((s) => s.textContent));
    const uses = (t) => cards.filter((c) => techOf(c).includes(t)).length;
    let last = all;
    [...new Set(shownTech)].sort((a, b) => uses(b) - uses(a)).forEach((tech) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = tech;
      btn.setAttribute("aria-pressed", "false");
      btn.addEventListener("click", () => choose(btn, tech));
      last.after(btn);
      last = btn;
    });
    all.addEventListener("click", () => choose(all));
    window.addEventListener("projects:reset", () => choose(all));
  }

  /* ========== REQUEST DIAGRAM (project pages) ========== */
  document.querySelectorAll(".flow").forEach((flow) => {
    const steps = [...flow.querySelectorAll(".flow__steps button")];
    const nodes = flow.querySelectorAll(".flow__node");
    const msg = flow.querySelector(".flow__msg");
    let timer;
    const go = (i) => {
      const { to, msg: text } = steps[i].dataset;
      steps.forEach((s, n) => (n === i ? s.setAttribute("aria-current", "step") : s.removeAttribute("aria-current")));
      nodes.forEach((n, k) => n.classList.toggle("is-on", k === Number(to)));
      msg.textContent = text;
      msg.style.setProperty("--at", to);
    };
    const play = (i) => {
      go(i);
      if (i + 1 < steps.length) timer = setTimeout(play, 2600, i + 1);
    };
    flow.querySelector(".flow__go").addEventListener("click", () => { clearTimeout(timer); play(0); });
    steps.forEach((s, i) => s.addEventListener("click", () => { clearTimeout(timer); go(i); }));
  });

  /* ========== HELLO TO WHOEVER OPENS THE CONSOLE ========== */
  if (window.i18n) console.log("%cSif-Eddine Laidi%c\n" + window.i18n.t("v4.console"), "font: 700 20px monospace; color: #f2b33d", "");

  /* ========== REVEAL ========== */
  const revealEls = document.querySelectorAll("[data-reveal]");
  if (reducedMotion || !("IntersectionObserver" in window)) {
    revealEls.forEach((el) => el.classList.add("is-in"));
  } else {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-in");
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0, rootMargin: "0px 0px -8% 0px" });
    revealEls.forEach((el) => io.observe(el));
  }

  /* ========== PAUSE OFF-SCREEN LOOPS ========== */
  // endless animations (marquee, scroll cue) stop when they are not visible
  if ("IntersectionObserver" in window) {
    const loopIo = new IntersectionObserver((entries) => {
      entries.forEach((e) => e.target.classList.toggle("is-offscreen", !e.isIntersecting));
    });
    document.querySelectorAll(".marquee, .hero").forEach((el) => loopIo.observe(el));
  }

  /* ========== COUNT-UP ========== */
  const counters = document.querySelectorAll("[data-count]");
  const runCount = (el) => {
    const end = parseFloat(el.dataset.count);
    const suffix = el.dataset.suffix || "";
    if (reducedMotion) { el.textContent = end + suffix; return; }
    const dur = 1600;
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(Math.max((now - t0) / dur, 0), 1);
      const v = Math.round(end * (1 - Math.pow(1 - p, 3)));
      el.textContent = v + suffix;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  window.addEventListener("intro:start", () => setTimeout(() => counters.forEach(runCount), 500), { once: true });

  /* ========== CARD SPOTLIGHT ========== */
  if (!isTouch) {
    document.querySelectorAll(".card").forEach((card) => {
      card.addEventListener("pointermove", (e) => {
        const r = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${e.clientX - r.left}px`);
        card.style.setProperty("--my", `${e.clientY - r.top}px`);
      });
    });
  }

  /* ========== PROJECT CARD TILT ========== */
  if (!isTouch && !reducedMotion) {
    document.querySelectorAll(".project").forEach((card) => {
      let frame = 0;
      card.addEventListener("pointermove", (e) => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          const r = card.getBoundingClientRect();
          const px = (e.clientX - r.left) / r.width - 0.5;
          const py = (e.clientY - r.top) / r.height - 0.5;
          card.classList.add("is-tilting");
          card.style.setProperty("--ry", `${(px * 6).toFixed(2)}deg`);
          card.style.setProperty("--rx", `${(-py * 5).toFixed(2)}deg`);
        });
      });
      card.addEventListener("pointerleave", () => {
        cancelAnimationFrame(frame);
        card.classList.remove("is-tilting");
        card.style.setProperty("--rx", "0deg");
        card.style.setProperty("--ry", "0deg");
      });
    });
  }

  /* ========== PORTRAIT FALLBACK ========== */
  const portrait = document.querySelector(".portrait");
  if (portrait) {
    const img = portrait.querySelector("img");
    const fail = () => portrait.classList.add("no-photo");
    img.addEventListener("error", fail);
    if (img.complete && img.naturalWidth === 0) fail();
  }

  /* ========== YEAR ========== */
  const yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  /* ========== CONTACT FORM (Formspree) ========== */
  const form = document.getElementById("contactForm");
  const status = document.getElementById("formStatus");
  const tr = (key, fallback) => {
    if (!window.i18n) return fallback;
    const v = window.i18n.t(key);
    return v === key ? fallback : v;
  };

  if (form) {
    // the request as it will really be sent, written while the visitor types
    const answer = document.querySelector(".req__res");
    const showRequest = () => document.querySelectorAll("[data-req]").forEach((el) => {
      el.textContent = form.elements[el.dataset.req].value;
    });
    const showAnswer = (text, cls = "") => { answer.textContent = text; answer.className = "req__res " + cls; };
    form.addEventListener("input", () => { showRequest(); showAnswer(""); });
    showRequest();

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const val = (n) => form.querySelector(`[name="${n}"]`).value.trim();
      const name = val("name"), email = val("email"), subject = val("subject"), message = val("message");

      if (!name || !email || !subject || !message) {
        status.textContent = tr("contact.form_error", "Veuillez remplir tous les champs.");
        status.className = "form-status error";
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        status.textContent = tr("contact.form_email_error", "Adresse email invalide.");
        status.className = "form-status error";
        return;
      }

      const btn = form.querySelector(".btn-submit");
      btn.classList.add("loading");
      status.textContent = "";
      status.className = "form-status";
      showAnswer("...");
      const sentAt = performance.now();

      try {
        const res = await fetch(form.action, {
          method: "POST",
          body: new FormData(form),
          headers: { Accept: "application/json" },
        });
        showAnswer(`${res.status}${res.ok ? " OK" : ""}  ${Math.round(performance.now() - sentAt)} ms`, res.ok ? "is-ok" : "is-ko");
        if (res.ok) {
          status.textContent = tr("contact.form_success", "Message envoyé avec succès !");
          status.className = "form-status success";
          // copy for the private dashboard; the email has already gone, so a failure here is silent
          let sessionId;
          try { sessionId = sessionStorage.getItem("sif_chat_session"); } catch {}
          fetch(document.querySelector('meta[name="ai-api"]').content + "/api/contact", {
            method: "POST",
            keepalive: true,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name, email, subject, message, sessionId, lang: document.documentElement.lang }),
          }).catch(() => {});
          form.reset();
        } else {
          status.textContent = tr("contact.form_status_" + res.status,
            "Erreur " + res.status + ". " + tr("contact.form_submit_error", "Une erreur est survenue. Veuillez réessayer."));
          status.className = "form-status error";
        }
      } catch {
        showAnswer("ERR_NETWORK", "is-ko");
        const host = window.location.hostname;
        const local = window.location.protocol === "file:" || host === "localhost" || host === "127.0.0.1";
        status.textContent = local
          ? tr("contact.form_local_error", "Le formulaire de contact ne fonctionne que sur le site en ligne.")
          : tr("contact.form_submit_error", "Une erreur est survenue. Veuillez réessayer.");
        status.className = "form-status error";
      } finally {
        btn.classList.remove("loading");
        setTimeout(() => { status.textContent = ""; status.className = "form-status"; }, 6000);
      }
    });
  }
})();

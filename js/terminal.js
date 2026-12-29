/* Developer terminal (Ctrl/Cmd+K, the ` key or the >_ button).
   Loaded on first use by js/site.js, together with css/terminal.css.
   Section summaries are read from the live page, so they follow the
   current language. */
(() => {
  "use strict";

  const SELF = document.currentScript.src;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lang = () => (window.i18n ? window.i18n.getLang() : "fr");
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------- strings ---------- */
  const STR = {
    fr: {
      welcome: "Bienvenue sur le portfolio de Sif-Eddine.",
      start: "Tapez 'help' pour voir les commandes.",
      help: {
        help: "liste des commandes",
        whoami: "qui suis-je",
        about: "à propos",
        skills: "ma stack technique",
        projects: "mes projets (puis: open <n>)",
        journey: "expériences & formation",
        contact: "me contacter",
        "open <n>": "ouvrir l'étude de cas n",
        "goto <section>": "aller à une section",
        "cat profil.json": "mes informations en JSON",
        "git log": "mon parcours en historique Git",
        "grep <tech>": "projets qui utilisent une technologie",
        cv: "télécharger mon CV",
        "lang <fr|en|ar>": "changer de langue",
        "ask <question>": "poser une question à l'IA, ici",
        tour: "visite guidée, commentée par l'IA",
        chat: "ouvrir le chat IA",
        play: "jeu : le robot saute par-dessus les bugs",
        hire: "pourquoi me recruter",
        matrix: "…",
        clear: "effacer l'écran",
        exit: "fermer",
      },
      notFound: (c) => `commande introuvable : ${c}. Essayez 'help', ou 'ask <question>'.`,
      thinking: "réflexion",
      askUsage: "Usage : ask <votre question>",
      askMore: "↳ continuez dans le chat : tapez 'chat'",
      stopped: "^C interrompu",
      going: (s) => `↳ saut vers #${s}…`,
      openHint: "Tapez 'open <n>' pour ouvrir un projet, ou 'goto projects'.",
      noMatch: (q) => `Aucun projet avec "${q}".`,
      badProject: "Numéro de projet invalide.",
      badSection: (l) => `Sections : ${l}`,
      opening: (t) => `↳ ouverture de « ${t} »…`,
      cv: "↳ téléchargement de cv.pdf…",
      langSet: "Langue : français.",
      badLang: "Usage : lang fr | en | ar",
      chat: "↳ connexion à l'assistant IA…",
      hire: [
        "✓ Full stack : React, Spring Boot, Laravel, Node.js",
        "✓ Projets réels livrés en stage et en hackathon (finaliste Top 5/85)",
        "✓ Curieux, rigoureux, autonome — disponible",
      ],
      sudo: ["[sudo] mot de passe pour recruteur : ********", "Vérification des compétences…", "ACCÈS ACCORDÉ ✓ — Lançons votre projet."],
      matrix: "Réveille-toi…",
      reduced: "(animations réduites sur cet appareil)",
      offline: "Le jeu ne s'est pas chargé. Vérifiez la connexion et réessayez.",
      location: "Localisation",
      close: "Fermer le terminal",
      input: "Commande du terminal",
    },
    en: {
      welcome: "Welcome to Sif-Eddine's portfolio.",
      start: "Type 'help' to see the commands.",
      help: {
        help: "list commands",
        whoami: "who am I",
        about: "about me",
        skills: "my tech stack",
        projects: "my projects (then: open <n>)",
        journey: "experience & education",
        contact: "get in touch",
        "open <n>": "open case study n",
        "goto <section>": "jump to a section",
        "cat profil.json": "my details as JSON",
        "git log": "my path as a Git history",
        "grep <tech>": "projects that use a technology",
        cv: "download my resume",
        "lang <fr|en|ar>": "switch language",
        "ask <question>": "ask the AI, right here",
        tour: "guided tour, narrated by the AI",
        chat: "open the AI chat",
        play: "game: the robot jumps over bugs",
        hire: "why hire me",
        matrix: "…",
        clear: "clear the screen",
        exit: "close",
      },
      notFound: (c) => `command not found: ${c}. Try 'help', or 'ask <question>'.`,
      thinking: "thinking",
      askUsage: "Usage: ask <your question>",
      askMore: "↳ continue in the chat: type 'chat'",
      stopped: "^C stopped",
      going: (s) => `↳ jumping to #${s}…`,
      openHint: "Type 'open <n>' to open a project, or 'goto projects'.",
      noMatch: (q) => `No project with "${q}".`,
      badProject: "Invalid project number.",
      badSection: (l) => `Sections: ${l}`,
      opening: (t) => `↳ opening "${t}"…`,
      cv: "↳ downloading cv.pdf…",
      langSet: "Language: English.",
      badLang: "Usage: lang fr | en | ar",
      chat: "↳ connecting to the AI assistant…",
      hire: [
        "✓ Full stack: React, Spring Boot, Laravel, Node.js",
        "✓ Real projects shipped in internships and a hackathon (Top 5/85 finalist)",
        "✓ Curious, rigorous, autonomous — available now",
      ],
      sudo: ["[sudo] password for recruiter: ********", "Checking skills…", "ACCESS GRANTED ✓ — Let's build your project."],
      matrix: "Wake up…",
      reduced: "(reduced motion on this device)",
      offline: "The game did not load. Check your connection and try again.",
      location: "Location",
      close: "Close the terminal",
      input: "Terminal command",
    },
    ar: {
      welcome: "مرحباً بك في معرض أعمال سيف الدين.",
      start: "اكتب 'help' لعرض الأوامر.",
      help: {
        help: "قائمة الأوامر",
        whoami: "من أنا",
        about: "نبذة عني",
        skills: "التقنيات التي أستخدمها",
        projects: "مشاريعي (ثم: open <n>)",
        journey: "الخبرات والتكوين",
        contact: "تواصل معي",
        "open <n>": "فتح دراسة الحالة رقم n",
        "goto <section>": "الانتقال إلى قسم",
        "cat profil.json": "معلوماتي بصيغة JSON",
        "git log": "مساري كسجل Git",
        "grep <tech>": "المشاريع التي تستخدم تقنية",
        cv: "تحميل سيرتي الذاتية",
        "lang <fr|en|ar>": "تغيير اللغة",
        "ask <question>": "اسأل الذكاء الاصطناعي هنا",
        tour: "جولة موجهة يرويها المساعد",
        chat: "فتح الدردشة الذكية",
        play: "لعبة: الروبوت يقفز فوق الأخطاء",
        hire: "لماذا توظفني",
        matrix: "…",
        clear: "مسح الشاشة",
        exit: "إغلاق",
      },
      notFound: (c) => `أمر غير موجود: ${c}. جرّب 'help' أو 'ask <سؤال>'.`,
      thinking: "يفكر",
      askUsage: "الاستخدام: ask <سؤالك>",
      askMore: "↳ تابع في الدردشة: اكتب 'chat'",
      stopped: "^C تم الإيقاف",
      going: (s) => `↳ الانتقال إلى #${s}…`,
      openHint: "اكتب 'open <n>' لفتح مشروع، أو 'goto projects'.",
      noMatch: (q) => `لا يوجد مشروع يستخدم "${q}".`,
      badProject: "رقم مشروع غير صالح.",
      badSection: (l) => `الأقسام: ${l}`,
      opening: (t) => `↳ فتح «${t}»…`,
      cv: "↳ تحميل cv.pdf…",
      langSet: "اللغة: العربية.",
      badLang: "الاستخدام: lang fr | en | ar",
      chat: "↳ الاتصال بالمساعد الذكي…",
      hire: [
        "✓ مطور شامل: React و Spring Boot و Laravel و Node.js",
        "✓ مشاريع حقيقية في التداريب وهاكاثون (ضمن أفضل 5 من 85)",
        "✓ فضولي، دقيق ومستقل — متاح الآن",
      ],
      sudo: ["[sudo] كلمة المرور للمُوظِّف: ********", "التحقق من المهارات…", "تم منح الوصول ✓ — لنبدأ مشروعك."],
      matrix: "استيقظ…",
      reduced: "(الحركة مخفّضة على هذا الجهاز)",
      offline: "لم يتم تحميل اللعبة. تحقق من الاتصال وحاول مجدداً.",
      location: "الموقع",
      close: "إغلاق الطرفية",
      input: "أمر الطرفية",
    },
  };
  const S = () => STR[lang()] || STR.fr;

  const SECTIONS = ["home", "about", "skills", "projects", "journey", "contact"];
  // plain ASCII: the web font's Latin subset covers every character
  const BANNER = [
    "  ____  _     ",
    " / ___|| |    ",
    " \\___ \\| |    ",
    "  ___) | |___ ",
    " |____/|_____|",
  ];

  /* ---------- DOM ---------- */
  const term = document.createElement("div");
  term.className = "term";
  term.hidden = true;
  term.innerHTML = `
    <div class="term__backdrop" data-close></div>
    <div class="term__win" role="dialog" aria-modal="true" aria-label="Terminal" dir="ltr">
      <div class="term__bar">
        <span class="term__dots" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="term__name">sif@portfolio: ~</span>
        <button class="term__close" type="button" data-close><span aria-hidden="true">✕</span></button>
      </div>
      <div class="term__body">
        <div class="term__out" role="log" aria-live="polite"></div>
        <form class="term__line" autocomplete="off">
          <span class="term__prompt" aria-hidden="true"><b>sif@portfolio</b>:<i>~</i>$</span>
          <input class="term__input" type="text" spellcheck="false" autocapitalize="off" autocorrect="off" enterkeyhint="send">
        </form>
      </div>
      <canvas class="term__matrix" aria-hidden="true"></canvas>
    </div>`;
  document.body.appendChild(term);

  const win = $(".term__win", term);
  const body = $(".term__body", term);
  const out = $(".term__out", term);
  const form = $(".term__line", term);
  const input = $(".term__input", term);
  const closeBtn = $(".term__close", term);
  const matrixCanvas = $(".term__matrix", term);

  const syncLabels = () => {
    closeBtn.setAttribute("aria-label", S().close);
    input.setAttribute("aria-label", S().input);
  };
  syncLabels();
  window.addEventListener("langchange", syncLabels);

  /* ---------- output ---------- */
  // parts: string, or [text, className]
  const print = (parts, cls = "") => {
    const line = document.createElement("div");
    line.className = `term__row ${cls}`.trim();
    for (const p of [].concat(parts === undefined ? "" : parts)) {
      if (Array.isArray(p)) {
        const s = document.createElement("span");
        s.className = p[1];
        s.textContent = p[0];
        line.appendChild(s);
      } else line.appendChild(document.createTextNode(p));
    }
    out.appendChild(line);
    body.scrollTop = body.scrollHeight;
    return line;
  };
  const printSlow = async (lines, gap = 45) => {
    for (const l of lines) {
      print(l.parts !== undefined ? l.parts : l, l.cls);
      if (!reducedMotion) await wait(gap);
    }
  };
  const kv = (k, v, w = 14) => [[k.padEnd(w, " "), "t-key"], v];

  /* ---------- page data ---------- */
  const projects = () => {
    const onPage = $$("#projects .project__title a").map((a) => ({ title: txt(a), href: a.getAttribute("href") }));
    if (onPage.length) return onPage;
    // project pages: same order as the home page
    return [1, 3, 2, 4].map((n) => ({
      title: window.i18n ? window.i18n.t(`projects.p${n}_title`) : `project ${n}`,
      href: `project${n}.html`,
    }));
  };

  const summaries = {
    about: () => [
      [[txt($("#about .section__title")), "t-title"]],
      ...$$("#about p[data-i18n^='about.p']").slice(0, 2).map((p) => txt(p)),
    ],
    skills: () => {
      const rows = $$("#skills .skill").map((s) => [txt($(".skill__title", s)), $$(".chips > *", s).map(txt).join(" · ")]);
      const w = Math.max(...rows.map((r) => r[0].length)) + 2;
      return [[[txt($("#skills .section__title")), "t-title"]], ...rows.map(([k, v]) => kv(k, v, w))];
    },
    journey: () => [
      [[txt($("#journey .section__title")), "t-title"]],
      ...$$(".journey__row").map((r) => [[txt($(".journey__date", r)).padEnd(26, " "), "t-dim"], txt($(".journey__title", r))]),
    ],
    contact: () => {
      const mail = $("#contact .contact__mail");
      const tel = $("#contact a[href^='tel:'] span[dir]");
      return [
        [[txt($("#contact .contact__title")), "t-title"]],
        txt($("#contact .contact__intro")),
        [["email".padEnd(14, " "), "t-key"], [txt(mail), "t-link"]],
        [["phone".padEnd(14, " "), "t-key"], txt(tel)],
        [["github".padEnd(14, " "), "t-key"], ["github.com/sifeddine00", "t-link"]],
      ];
    },
  };

  /* ---------- navigation ---------- */
  const goto = async (id, delay = 700) => {
    print(S().going(id), "t-dim");
    await wait(delay);
    close(false);
    const link = $(`.nav__link[href="#${id}"]`);
    const target = document.getElementById(id);
    if (link) link.click();
    else if (target) target.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" });
    else window.location.href = `index.html#${id}`; // from a project page
  };

  /* ---------- game (js/game.js, loaded on first use) ---------- */
  let gameLoad = null;
  let stopGame = null;
  const loadGame = () => gameLoad || (gameLoad = new Promise((resolve, reject) => {
    const js = document.createElement("script");
    js.src = `js/game.js${new URL(SELF).search}`; // same ?v= as this file
    js.onload = () => resolve(window.portfolioGame);
    js.onerror = () => { gameLoad = null; reject(); };
    document.head.appendChild(js);
  }));
  const endGame = () => {
    if (stopGame) stopGame();
    stopGame = null;
    term.classList.remove("is-playing");
  };

  /* ---------- commands ---------- */
  const COMMANDS = {
    help() {
      const h = S().help;
      print("");
      for (const k of Object.keys(h)) print([[k.padEnd(18, " "), "t-cmd"], [h[k], "t-dim"]]);
      print("");
    },
    whoami() {
      const loc = $$("#about li").find((li) => li.querySelector("[data-i18n='about.info_location']"));
      print([["Sif-Eddine Laidi", "t-title"]]);
      if (loc) print(kv(S().location, txt($("strong", loc))));
      print(txt($(".hero__lead")), "t-dim");
    },
    about: () => section("about"),
    skills: () => section("skills"),
    journey: () => section("journey"),
    contact: () => section("contact"),
    projects() {
      projects().forEach((p, i) => print([[`[${i + 1}] `, "t-cmd"], p.title]));
      print(S().openHint, "t-dim");
    },
    async open(n) {
      const list = projects();
      const p = list[parseInt(n, 10) - 1];
      if (!p) { print(S().badProject, "t-err"); COMMANDS.projects(); return; }
      print(S().opening(p.title), "t-dim");
      await wait(500);
      window.location.href = p.href;
    },
    goto(s) {
      const id = (s || "").replace(/^#/, "").toLowerCase();
      if (!SECTIONS.includes(id)) { print(S().badSection(SECTIONS.join(", ")), "t-err"); return; }
      return goto(id, 300);
    },
    // these three read the home page: from a project page, go there
    cat(file) {
      if (file !== "profil.json") { print("usage: cat profil.json", "t-dim"); return; }
      const rows = $$("#about .json li");
      if (!rows.length) return goto("about");
      const value = (li) => {
        if ($("em", li)) return true;
        const list = $$(".json__list strong", li);
        return list.length ? list.map(txt) : txt($("strong, a", li));
      };
      const data = Object.fromEntries(rows.map((li) => [txt($("b", li)).toLowerCase(), value(li)]));
      print(JSON.stringify(data, null, 2));
    },
    git(sub) {
      if (sub !== "log") { print("usage: git log", "t-dim"); return; }
      const rows = $$(".journey__row");
      if (!rows.length) return goto("journey");
      rows.forEach((r, i) => {
        const branch = r.classList.contains("journey__row--branch");
        print([[branch ? "| * " : "*   ", "t-cmd"], [i ? "" : "(HEAD) ", "t-ok"], [txt($(".journey__title", r)), ""], " ", [txt($(".journey__date", r)), "t-dim"]], "t-graph");
      });
    },
    grep(...words) {
      const q = words.join(" ").replace(/["']/g, "").trim();
      if (!q) { print("usage: grep React", "t-dim"); return; }
      if (!$("#projects")) return goto("projects");
      let found = false;
      projects().forEach((p, i) => {
        const tech = $$("#projects .project")[i].dataset.tech.split(",").filter((t) => t.toLowerCase().includes(q.toLowerCase()));
        if (!tech.length) return;
        found = true;
        print([[`[${i + 1}] `, "t-cmd"], `${p.title}: `, [tech.join(", "), "t-ok"]]);
      });
      print(found ? S().openHint : S().noMatch(q), "t-dim");
    },
    cv() {
      print(S().cv, "t-dim");
      const a = document.createElement("a");
      a.href = "assets/cv.pdf";
      a.download = "";
      document.body.appendChild(a);
      a.click();
      a.remove();
    },
    lang(l) {
      if (!STR[l] || !window.i18n) { print(S().badLang, "t-err"); return; }
      window.i18n.setLanguage(l);
      print(S().langSet, "t-ok");
    },
    async chat() {
      print(S().chat, "t-dim");
      await wait(500);
      close(false);
      if (window.portfolioChat) window.portfolioChat.open();
    },
    async tour() {
      close(false);
      const c = window.portfolioChat;
      if (c && c.startTour) c.startTour();
      else if (c && c.loadAssistant) c.loadAssistant().then((a) => a.tour.start()).catch(() => {});
    },
    async ask(...words) {
      const q = words.join(" ").trim();
      if (!q) { print(S().askUsage, "t-dim"); return; }
      if (!window.portfolioChat || !window.portfolioChat.ask) { print(S().notFound("ask"), "t-err"); return; }

      // spinner until the first words arrive
      const FRAMES = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
      let f = 0;
      const spin = print([["", "t-accent"], ["", "t-dim"]]);
      const tickSpin = () => {
        spin.firstChild.textContent = FRAMES[f++ % FRAMES.length] + " ";
        spin.lastChild.textContent = `${S().thinking}…`;
      };
      tickSpin();
      const spinTimer = setInterval(tickSpin, 80);

      const row = document.createElement("div");
      row.className = "term__row t-ai";
      const textNode = document.createTextNode("");
      const caret = document.createElement("span");
      caret.className = "t-caret";
      row.append(textNode, caret);

      let raw = "";
      asking = new AbortController();
      const timeout = setTimeout(() => asking && asking.abort(), 45000);
      let res;
      try {
        res = await window.portfolioChat.ask(q, (d) => {
          if (!raw) { clearInterval(spinTimer); spin.replaceWith(row); }
          raw += d;
          textNode.textContent = plain(raw);
          body.scrollTop = body.scrollHeight;
        }, asking.signal);
      } finally {
        clearTimeout(timeout);
        clearInterval(spinTimer);
        if (spin.isConnected) spin.replaceWith(document.createTextNode(""));
        caret.replaceWith(document.createTextNode(""));
      }
      const stopped = asking && asking.signal.aborted;
      asking = null;
      if (stopped) print(S().stopped, "t-dim");
      if (res && res.error) { print(res.error, "t-err"); return; }
      if (raw) print(S().askMore, "t-dim");
    },
    async play() {
      let game;
      try { game = await loadGame(); } catch { print(S().offline, "t-err"); return; }
      if (!term.classList.contains("is-open")) return; // closed while loading
      endGame();
      term.classList.add("is-playing");
      stopGame = game.start(body, lang(), (where) => { endGame(); goto(where, 0); });
    },
    async hire() {
      await printSlow(S().hire.map((l) => ({ parts: l, cls: "t-ok" })), 220);
      await wait(400);
      return COMMANDS.chat();
    },
    async sudo(arg) {
      if (arg !== "hire-me") { print("usage: sudo hire-me", "t-dim"); return; }
      const [pw, check, ok] = S().sudo;
      print(pw, "t-dim");
      await wait(reducedMotion ? 0 : 350);
      print(check);
      const bar = print("");
      for (let i = 0; i <= 20; i++) {
        bar.textContent = `[${"█".repeat(i)}${"░".repeat(20 - i)}] ${i * 5}%`;
        if (!reducedMotion) await wait(45);
      }
      print(ok, "t-ok t-big");
      await wait(900);
      return goto("contact", 200);
    },
    async matrix() {
      print(S().matrix, "t-ok");
      if (reducedMotion) { print(S().reduced, "t-dim"); return; }
      await rain(3200);
    },
    clear() { out.textContent = ""; },
    exit() { close(); },
  };
  const ALIASES = { ls: "projects", cd: "goto", "?": "help", quit: "exit", resume: "cv", cls: "clear", ai: "ask" };

  // markdown from the AI, shown as plain console text
  const plain = (md) => md
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .replace(/\*\*|__|`/g, "")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/^\s*[-*]\s+/gm, "• ");
  let asking = null;
  const NAMES = [...Object.keys(COMMANDS), "sudo hire-me"];

  function section(id) {
    if (!document.getElementById(id)) return goto(id, 300); // project pages
    printSlow(summaries[id]().filter((l) => l !== ""), 25).then(() => goto(id, 900));
  }

  /* ---------- matrix rain (inside the window) ---------- */
  function rain(ms) {
    return new Promise((resolve) => {
      const ctx = matrixCanvas.getContext("2d");
      const r = win.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      matrixCanvas.width = r.width * dpr;
      matrixCanvas.height = r.height * dpr;
      ctx.scale(dpr, dpr);
      const fs = 14;
      const cols = Math.ceil(r.width / fs);
      const drops = Array.from({ length: cols }, () => Math.random() * -40);
      const chars = "アカサタナハマヤラワ01<>/{}=;ﾊﾐﾋｰｳｼﾅﾓﾆｻﾜﾂｵﾘ";
      matrixCanvas.classList.add("is-on");
      const t0 = performance.now();
      let last = 0;
      const frame = (now) => {
        if (now - last > 45) {
          last = now;
          ctx.fillStyle = "rgba(8, 24, 21, 0.16)";
          ctx.fillRect(0, 0, r.width, r.height);
          ctx.font = `${fs}px "JetBrains Mono", monospace`;
          for (let i = 0; i < cols; i++) {
            const y = drops[i] * fs;
            ctx.fillStyle = Math.random() < 0.08 ? "#ffffff" : "#f8dc90";
            ctx.fillText(chars[(Math.random() * chars.length) | 0], i * fs, y);
            if (y > r.height && Math.random() > 0.96) drops[i] = 0;
            drops[i] += 1;
          }
        }
        if (now - t0 < ms && !term.hidden) requestAnimationFrame(frame);
        else {
          matrixCanvas.classList.remove("is-on");
          setTimeout(() => ctx.clearRect(0, 0, matrixCanvas.width, matrixCanvas.height), 600);
          resolve();
        }
      };
      requestAnimationFrame(frame);
    });
  }

  /* ---------- input ---------- */
  const history = [];
  let hIndex = 0;

  async function run(raw) {
    const line = raw.trim();
    print([["sif@portfolio", "t-cmd"], ":", ["~", "t-accent"], "$ ", line], "t-echo");
    if (!line) return;
    history.push(line);
    hIndex = history.length;
    let [cmd, ...args] = line.split(/\s+/);
    cmd = cmd.toLowerCase();
    cmd = ALIASES[cmd] || cmd;
    const fn = COMMANDS[cmd];
    if (!fn) {
      if (/\?\s*$/.test(line) || line.split(/\s+/).length >= 3) {
        input.disabled = true;
        try { await COMMANDS.ask(line); } finally { input.disabled = false; if (!term.hidden) input.focus(); }
        return;
      }
      print(S().notFound(cmd), "t-err");
      return;
    }
    input.disabled = true;
    try { await fn(...args); } finally {
      input.disabled = false;
      if (!term.hidden && !stopGame) input.focus();
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = input.value;
    input.value = "";
    run(v);
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp" && history.length) {
      e.preventDefault();
      hIndex = Math.max(0, hIndex - 1);
      input.value = history[hIndex];
    } else if (e.key === "ArrowDown" && history.length) {
      e.preventDefault();
      hIndex = Math.min(history.length, hIndex + 1);
      input.value = history[hIndex] || "";
    } else if (e.key === "Tab" && !e.shiftKey && input.value.trim()) {
      e.preventDefault();
      const v = input.value.toLowerCase();
      const [c, arg] = v.split(/\s+/);
      let pool = NAMES;
      let prefix = "";
      if (arg !== undefined && (c === "goto" || c === "cd")) { pool = SECTIONS; prefix = `${c} `; }
      else if (arg !== undefined && c === "lang") { pool = Object.keys(STR); prefix = "lang "; }
      const typed = arg !== undefined ? arg : c;
      const hits = pool.filter((n) => n.startsWith(typed));
      if (hits.length === 1) input.value = prefix + hits[0] + (prefix ? "" : " ");
      else if (hits.length > 1) print(hits.join("   "), "t-dim");
    } else if (e.key === "l" && e.ctrlKey) {
      e.preventDefault();
      COMMANDS.clear();
    }
  });

  // keep focus inside the dialog: the input and the close button
  win.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (stopGame) {
      if (e.key !== "Tab") return;
      const stops = $$("button:not(:disabled)", win);
      const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
      if (document.activeElement !== edge && document.activeElement.matches("button")) return;
      e.preventDefault();
      (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
      return;
    }
    if (e.key !== "Tab") return;
    if (e.target === input && !e.shiftKey && input.value.trim()) return; // completion
    e.preventDefault();
    (document.activeElement === input ? closeBtn : input).focus();
  });
  term.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) close(); });
  body.addEventListener("click", (e) => { if (!window.getSelection().toString() && e.target.closest(".term__body")) input.focus(); });

  window.addEventListener("keydown", (e) => {
    if (asking && e.ctrlKey && e.key.toLowerCase() === "c" && !window.getSelection().toString()) {
      e.preventDefault();
      asking.abort();
    }
  });

  /* ---------- open / close ---------- */
  let opener = null;
  let booted = false;

  async function boot() {
    booted = true;
    await printSlow(BANNER.map((l) => ({ parts: l, cls: "t-banner" })), 35);
    print("");
    await printSlow([
      { parts: [[S().welcome, "t-title"]] },
      { parts: S().start, cls: "t-dim" },
      "",
    ], 60);
  }

  // command: typed for the visitor, e.g. "play" from the page button
  function open(from, command) {
    if (term.classList.contains("is-open")) return;
    opener = from && from !== document.body ? from : null;
    term.hidden = false;
    document.documentElement.classList.add("term-open");
    requestAnimationFrame(() => term.classList.add("is-open"));
    input.focus();
    const ready = booted ? null : boot();
    // after the frame above, once the window counts as open
    if (command) requestAnimationFrame(() => Promise.resolve(ready).then(() => term.classList.contains("is-open") && run(command)));
  }

  function close(restore = true) {
    if (term.hidden) return;
    endGame();
    term.classList.remove("is-open");
    document.documentElement.classList.remove("term-open");
    setTimeout(() => { if (!term.classList.contains("is-open")) term.hidden = true; }, reducedMotion ? 0 : 220);
    if (restore && opener && opener.focus) opener.focus();
  }

  window.portfolioTerminal = {
    open,
    close,
    toggle(from, command) { if (term.hidden || !term.classList.contains("is-open")) open(from, command); else close(); },
  };
})();

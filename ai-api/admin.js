/**
 * Espace prive /admin : conversations de l'assistant (table D1 chat_logs).
 *
 * Le mot de passe est le secret ADMIN_KEY (`wrangler.cmd secret put ADMIN_KEY`),
 * 16 caracteres minimum. Sans lui, l'espace reste ferme : aucune valeur par
 * defaut dans le code, qui est public. Changer le secret deconnecte tout le monde.
 */

const MIN_KEY = 16;
const SESSION_HOURS = 12;
const MAX_TRIES = 5; // mots de passe faux par IP
const TRIES_MINUTES = 15;
const PER_PAGE = 20;
const DAYS = 14;
const COOKIE = "sif_admin";
const FORM = "contact-form"; // valeur de model_used pour un message de formulaire
const FORMS_PER_DAY = 50;
const STATUS = { nouveau: "Nouveau", contacte: "Contacté", entretien: "Entretien", termine: "Terminé" };
const NEW_SQL = "session_id NOT IN (SELECT session_id FROM admin_follow WHERE status <> 'nouveau')";
const SITE = "https://sifeddine-laidi.cv";

// shortcut: phrases that usually mean "I don't know"; ask the model to flag it if this misses too many
const UNSURE = [
  "%n_ai pas%information%", "%ne dispose pas%", "%n_est pas précisé%", "%n_est pas mentionné%", "%pas de détail%",
  "%don_t have%information%", "%do not have%information%", "%not mentioned%", "%not specified%", "%no information%",
  "%ليس لدي%", "%لا أملك%", "%لا تتوفر%", "%غير مذكور%", "%ما عنديش%",
];
const UNSURE_SQL = `(${UNSURE.map(() => "ai_response LIKE ?").join(" OR ")})`;

const enc = new TextEncoder();

/* ---------- acces ---------- */
const configured = (env) => typeof env.ADMIN_KEY === "string" && env.ADMIN_KEY.length >= MIN_KEY && !!env.DB;

const hmacKey = (env) =>
  crypto.subtle.importKey("raw", enc.encode(env.ADMIN_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (s) => new Uint8Array((s.match(/../g) || []).map((h) => parseInt(h, 16)));

async function newSession(env) {
  const exp = String(Date.now() + SESSION_HOURS * 3600e3);
  return `${exp}.${hex(await crypto.subtle.sign("HMAC", await hmacKey(env), enc.encode(`admin:${exp}`)))}`;
}

async function hasSession(request, env) {
  const m = (request.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d+)\\.([0-9a-f]{64})(?:;|$)`));
  if (!m || Number(m[1]) < Date.now()) return false;
  return crypto.subtle.verify("HMAC", await hmacKey(env), unhex(m[2]), enc.encode(`admin:${m[1]}`));
}

async function samePassword(given, expected) {
  const [a, b] = await Promise.all([given, expected].map((s) => crypto.subtle.digest("SHA-256", enc.encode(s))));
  return crypto.subtle.timingSafeEqual(a, b);
}

const cookie = (value, maxAge) => `${COOKIE}=${value}; Path=/admin; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
const redirect = (to, headers = {}) => new Response(null, { status: 303, headers: { Location: to, "Cache-Control": "no-store", ...headers } });

async function login(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const since = Date.now() - TRIES_MINUTES * 60e3;
  await env.DB.prepare("DELETE FROM admin_tries WHERE at < ?").bind(since).run();
  // l'essai est compte avant la verification : des essais simultanes ne passent pas a travers
  await env.DB.prepare("INSERT INTO admin_tries (ip, at) VALUES (?, ?)").bind(ip, Date.now()).run();
  const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM admin_tries WHERE ip = ?").bind(ip).first();
  if (n > MAX_TRIES) return loginPage(`Trop d'essais. Réessayez dans ${TRIES_MINUTES} minutes.`, 429);

  const form = await request.formData();
  if (!(await samePassword(String(form.get("password") || ""), env.ADMIN_KEY))) return loginPage("Mot de passe incorrect.", 401);
  await env.DB.prepare("DELETE FROM admin_tries WHERE ip = ?").bind(ip).run();
  return redirect("/admin", { "Set-Cookie": cookie(await newSession(env), SESSION_HOURS * 3600) });
}

/* ---------- donnees ---------- */
const ensureTables = (env) => env.DB.batch([
  env.DB.prepare("CREATE TABLE IF NOT EXISTS admin_tries (ip TEXT NOT NULL, at INTEGER NOT NULL)"),
  env.DB.prepare("CREATE TABLE IF NOT EXISTS admin_follow (session_id TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'nouveau', note TEXT NOT NULL DEFAULT '')"),
]);

// Message d'un formulaire du site : range avec la conversation du meme visiteur.
export async function saveContact(env, m) {
  await ensureTables(env);
  // shortcut: one daily cap for everyone, Formspree still gets the rest; count per visitor if spam ever fills it
  const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM chat_logs WHERE model_used = ? AND created_at > datetime('now', '-1 day')").bind(FORM).first();
  if (n >= FORMS_PER_DAY) return false;
  await env.DB.batch([
    env.DB.prepare("INSERT INTO chat_logs (session_id, lang, country, user_name, user_contact, user_question, ai_response, model_used) VALUES (?, ?, ?, ?, ?, ?, '', ?)")
      .bind(m.sessionId, m.lang, m.country, m.name, m.email, m.text, FORM),
    // il ecrit de nouveau : il repasse en tete de liste, la note reste
    env.DB.prepare("UPDATE admin_follow SET status = 'nouveau' WHERE session_id = ?").bind(m.sessionId),
  ]);
  return true;
}

function filters(url) {
  const pick = (name, allowed) => (allowed.includes(url.searchParams.get(name)) ? url.searchParams.get(name) : "");
  return {
    q: (url.searchParams.get("q") || "").trim().slice(0, 100),
    lang: pick("lang", ["fr", "en", "ar"]),
    view: pick("view", ["contact", "people", "unsure"]),
    page: Math.max(1, Math.min(9999, parseInt(url.searchParams.get("page"), 10) || 1)),
  };
}

async function loadData(env, f) {
  const where = [], args = [];
  if (f.q) {
    const like = `%${f.q.replace(/[\\%_]/g, "\\$&")}%`;
    where.push(`(${["user_question", "ai_response", "user_name", "user_contact"].map((c) => `${c} LIKE ? ESCAPE '\\'`).join(" OR ")}
      OR session_id IN (SELECT session_id FROM admin_follow WHERE note LIKE ? ESCAPE '\\'))`);
    args.push(like, like, like, like, like);
  }
  if (f.lang) { where.push("lang = ?"); args.push(f.lang); }
  if (f.view === "contact") where.push(`user_contact IS NOT NULL AND ${NEW_SQL}`);
  if (f.view === "people") where.push("user_contact IS NOT NULL");
  if (f.view === "unsure") { where.push(UNSURE_SQL); args.push(...UNSURE); }
  const match = where.length ? `WHERE session_id IN (SELECT session_id FROM chat_logs WHERE ${where.join(" AND ")})` : "";

  const q = (sql, ...a) => env.DB.prepare(sql).bind(...a);
  // shortcut: Morocco is UTC+1; the day is one hour off during Ramadan
  const day = "date(created_at, '+1 hour')";
  const asked = `model_used IS NOT '${FORM}'`; // un message de formulaire n'est pas une question
  const [count, threads, totals, unsure, todo, langs, countries, days] = await env.DB.batch([
    q(`SELECT COUNT(DISTINCT session_id) AS n FROM chat_logs ${match}`, ...args),
    q(`SELECT session_id, MAX(id) AS last, MAX(user_name) AS name, MAX(user_contact) AS contact, MAX(country) AS country,
         ${NEW_SQL} AS fresh,
         (SELECT status FROM admin_follow a WHERE a.session_id = chat_logs.session_id) AS status,
         (SELECT note FROM admin_follow a WHERE a.session_id = chat_logs.session_id) AS note
       FROM chat_logs ${match} GROUP BY session_id
       ORDER BY (contact IS NOT NULL AND fresh) DESC, last DESC LIMIT ? OFFSET ?`, ...args, PER_PAGE, (f.page - 1) * PER_PAGE),
    q(`SELECT COALESCE(SUM(${asked}), 0) AS questions, COUNT(DISTINCT session_id) AS visitors, COALESCE(SUM(${asked} AND ${day} = date('now', '+1 hour')), 0) AS today FROM chat_logs`),
    q(`SELECT COUNT(*) AS n FROM chat_logs WHERE ${UNSURE_SQL}`, ...UNSURE),
    q(`SELECT COUNT(DISTINCT session_id) AS n FROM chat_logs WHERE user_contact IS NOT NULL AND ${NEW_SQL}`),
    q(`SELECT lang, COUNT(*) AS n FROM chat_logs WHERE ${asked} GROUP BY lang ORDER BY n DESC`),
    q("SELECT country, COUNT(DISTINCT session_id) AS n FROM chat_logs GROUP BY country ORDER BY n DESC LIMIT 5"),
    q(`SELECT ${day} AS d, COUNT(*) AS n FROM chat_logs WHERE ${asked} AND ${day} > date('now', '+1 hour', '-${DAYS} days') GROUP BY d`),
  ]);

  const ids = threads.results.map((t) => t.session_id);
  const messages = ids.length
    ? (await q(`SELECT *, ${UNSURE_SQL} AS unsure FROM chat_logs WHERE session_id IN (${ids.map(() => "?").join(",")}) ORDER BY id`, ...UNSURE, ...ids).all()).results
    : [];
  return {
    found: count.results[0].n,
    threads: threads.results.map((t) => ({ ...t, messages: messages.filter((m) => m.session_id === t.session_id) })),
    ...totals.results[0],
    unsure: unsure.results[0].n,
    todo: todo.results[0].n,
    langs: langs.results,
    countries: countries.results,
    days: days.results,
  };
}

async function exportFile(env, format) {
  const { results } = await env.DB.prepare("SELECT * FROM chat_logs ORDER BY id DESC").all();
  const name = `conversations-${new Date().toISOString().slice(0, 10)}`;
  const file = (body, type, ext) => new Response(body, {
    headers: { "Content-Type": `${type}; charset=utf-8`, "Content-Disposition": `attachment; filename="${name}.${ext}"`, "Cache-Control": "no-store" },
  });
  if (format === "json") return file(JSON.stringify(results, null, 2), "application/json", "json");
  const cols = {
    ID: "id", Conversation: "session_id", Date_UTC: "created_at", Nom: "user_name", Contact: "user_contact", Langue: "lang",
    Pays: "country", Question: "user_question", Reponse: "ai_response", Modele: "model_used", Duree_ms: "duration_ms",
  };
  // un texte de visiteur qui commence par = + - @ serait execute comme une formule par Excel
  const cell = (v) => `"${String(v ?? "").replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
  const lines = [Object.keys(cols).join(","), ...results.map((r) => Object.values(cols).map((c) => cell(r[c])).join(","))];
  return file(`\uFEFF${lines.join("\r\n")}`, "text/csv", "csv");
}

/* ---------- pages ---------- */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const country = (code) => {
  if (!/^[A-Z]{2}$/.test(code || "") || code === "XX") return "Pays inconnu";
  return new Intl.DisplayNames(["fr"], { type: "region", fallback: "code" }).of(code);
};
const when = (sql) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Casablanca" })
  .format(new Date(`${String(sql).replace(" ", "T")}Z`));
const LANG = { fr: "Français", en: "Anglais", ar: "Arabe" };
const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;

const CSS = `
@font-face{font-family:Inter;font-weight:300 600;font-display:swap;src:url(${SITE}/assets/fonts/inter-latin.woff2) format("woff2")}
@font-face{font-family:"JetBrains Mono";font-weight:500 700;font-display:swap;src:url(${SITE}/assets/fonts/jetbrainsmono-latin.woff2) format("woff2")}
:root{--bg:#08251f;--pane:#0a2c25;--line:#1d4a3f;--ink:#eef5f1;--soft:#a9beb5;--accent:#f2b33d;--mint:#7ee0b5;--mono:"JetBrains Mono",ui-monospace,monospace;color-scheme:dark}
*{box-sizing:border-box;margin:0}
body{background:var(--bg);color:var(--ink);font:16px/1.6 Inter,system-ui,sans-serif;padding:24px 20px 64px}
main,header{max-width:980px;margin:0 auto}
a{color:inherit}
:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
h1{font-size:28px;font-weight:600;letter-spacing:-.02em;line-height:1.2}
h2{font-size:17px;font-weight:600}
.cmd{font:500 14px/1.5 var(--mono);color:var(--soft)}.cmd b{color:var(--mint);font-weight:500}
header{display:flex;flex-wrap:wrap;gap:16px;align-items:end;justify-content:space-between;margin-bottom:32px}
.row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 16px;border:1px solid var(--line);border-radius:10px;background:none;color:var(--ink);font:500 15px Inter,system-ui,sans-serif;text-decoration:none;cursor:pointer}
.btn:hover{border-color:var(--accent)}
.btn--main{background:var(--accent);border-color:var(--accent);color:#08251f;font-weight:600}
.btn--quiet{border-color:transparent;color:var(--soft);padding:0 8px;border-width:0}.btn--quiet:hover{color:var(--ink);border-color:transparent;text-decoration:underline}
.nums{display:grid;grid-template-columns:repeat(4,1fr);border-block:1px solid var(--line);margin-bottom:32px}
.nums>*{padding:16px 20px 16px 0;text-decoration:none}.nums>*+*{border-left:1px solid var(--line);padding-left:20px}
.nums strong{display:block;font-size:32px;font-weight:600;line-height:1.2}.nums span{color:var(--soft);font-size:15px}
a:hover span{color:var(--accent)}
.stats{display:grid;grid-template-columns:1.6fr 1fr;gap:40px;margin-bottom:40px}
.chart{display:flex;height:120px;margin-top:28px;border-bottom:1px solid var(--line)}
.day{position:relative;flex:1;display:flex;align-items:flex-end;justify-content:center}
.day i{width:min(60%,20px);background:var(--accent);border-radius:4px 4px 0 0}
.day b{position:absolute;bottom:calc(var(--h) + 4px);font:500 13px/1 Inter,sans-serif}
.day span{position:absolute;bottom:calc(var(--h) + 8px);z-index:1;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:#061c17;font-size:13px;line-height:1.3;white-space:nowrap;visibility:hidden}
.day:hover span,.day:focus span{visibility:visible}.day:first-child span,.day:nth-child(2) span{left:0}.day:last-child span,.day:nth-last-child(2) span{right:0}
.axis{display:flex;justify-content:space-between;margin-top:6px;color:var(--soft);font-size:13px}
details{margin-top:10px;color:var(--soft);font-size:14px}summary{cursor:pointer}
table{margin-top:8px;border-collapse:collapse}td,th{padding:2px 24px 2px 0;text-align:left;font-weight:400;font-variant-numeric:tabular-nums}
.list{list-style:none;padding:0;margin:8px 0 20px}.list li{display:flex;justify-content:space-between;gap:16px;padding:4px 0;color:var(--soft)}.list b{color:var(--ink);font-weight:500;font-variant-numeric:tabular-nums}
.tools{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:12px}
input,select{min-height:44px;padding:0 14px;border:1px solid var(--line);border-radius:10px;background:#061c17;color:var(--ink);font:400 16px Inter,system-ui,sans-serif}
.tools input{flex:1 1 220px;min-width:0}
.tabs a{padding:8px 0;margin-right:14px;color:var(--soft);text-decoration:none;border-bottom:2px solid transparent}.tabs a[aria-current]{color:var(--ink);border-color:var(--accent)}
.thread{border:1px solid var(--line);border-radius:14px;background:var(--pane);padding:20px;margin-top:16px}
.thread--todo{border-color:var(--accent)}
.thread__top{display:flex;flex-wrap:wrap;gap:6px 16px;justify-content:space-between;align-items:baseline}
.thread__meta{color:var(--soft);font-size:14px}
.contact{margin-top:6px;font:500 15px var(--mono);color:var(--accent);overflow-wrap:anywhere}
.flag{color:var(--accent);font-size:14px}
.qa{margin-top:16px;padding-top:16px;border-top:1px solid var(--line)}
.qa p{white-space:pre-wrap;overflow-wrap:anywhere;max-width:72ch}.qa .q{font-weight:500}.qa .a{margin-top:6px;color:var(--soft)}
.thread form{display:inline}.thread form:first-child .btn--quiet{margin-left:-8px}.thread .row{margin-top:16px}
.thread .follow{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}.follow label{display:grid;gap:4px;color:var(--soft);font-size:14px}.follow label:nth-of-type(2){flex:1 1 260px}.follow .btn{align-self:end}
.empty{padding:40px 0;color:var(--soft)}
.login{max-width:380px;margin:12vh auto 0}.login form{display:grid;gap:12px;margin-top:24px}.login label{font-weight:500}
.error{margin-top:16px;padding:10px 14px;border:1px solid #f08a7a;border-radius:10px;color:#ffc9c0}
@media(max-width:720px){.nums{grid-template-columns:1fr 1fr}.nums>:nth-child(3){border-left:0;padding-left:0}.nums>:nth-child(n+3){border-top:1px solid var(--line)}.stats{grid-template-columns:1fr;gap:28px}.tools select,.tools .btn{flex:1}}
`;

function html(title, body, status = 200) {
  const nonce = crypto.randomUUID();
  return new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${CSS}</style></head><body>${body}<script nonce="${nonce}">
document.querySelectorAll("form[data-ask]").forEach((f)=>f.addEventListener("submit",(e)=>{if(!confirm(f.dataset.ask))e.preventDefault()}));
</script></body></html>`, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; font-src ${SITE}; script-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
    },
  });
}

const loginPage = (error = "", status = 200) => html("Espace privé", `<main class="login">
  <p class="cmd"><b>$</b> sudo admin</p>
  <h1>Espace privé</h1>
  ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
  <form method="post" action="/admin/login">
    <label for="password">Mot de passe</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
    <button class="btn btn--main">Se connecter</button>
  </form></main>`, status);

const closedPage = () => html("Espace privé", `<main class="login"><h1>Espace fermé</h1>
  <p class="error">Définissez le secret ADMIN_KEY (${MIN_KEY} caractères minimum), puis rechargez cette page.</p></main>`, 503);

function chart(rows) {
  const counts = new Map(rows.map((r) => [r.d, r.n]));
  const days = Array.from({ length: DAYS }, (_, i) => {
    const d = new Date(Date.now() + 3600e3 - (DAYS - 1 - i) * 86400e3).toISOString().slice(0, 10);
    return { n: counts.get(d) || 0, label: new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(d)) };
  });
  const max = Math.max(1, ...days.map((d) => d.n));
  const top = days.findIndex((d) => d.n === max);
  return `<h2 id="c">Questions par jour</h2>
    <div class="chart" role="group" aria-labelledby="c">${days.map((d, i) => `<div class="day" tabindex="0" style="--h:${Math.round(d.n / max * 100)}%" aria-label="${d.label} : ${plural(d.n, "question")}"><i style="height:var(--h)"></i>${i === top && d.n ? `<b>${d.n}</b>` : ""}<span>${d.label} : ${plural(d.n, "question")}</span></div>`).join("")}</div>
    <div class="axis"><span>${days[0].label}</span><span>Aujourd'hui</span></div>
    <details><summary>Voir en tableau</summary><table><tr><th>Jour</th><th>Questions</th></tr>${days.map((d) => `<tr><td>${d.label}</td><td>${d.n}</td></tr>`).join("")}</table></details>`;
}

const REPLY = {
  fr: ["Votre message sur mon portfolio", (n) => `Bonjour${n},\n\nMerci pour votre message sur mon portfolio.\n\n\n\nCordialement,\nSif-Eddine Laidi`],
  en: ["Your message on my portfolio", (n) => `Hello${n},\n\nThank you for your message on my portfolio.\n\n\n\nBest regards,\nSif-Eddine Laidi`],
  ar: ["رسالتك عبر موقعي", (n) => `مرحباً${n}،\n\nشكراً على رسالتك عبر موقعي.\n\n\n\nمع أطيب التحيات،\nSif-Eddine Laidi`],
};

function replyButton(contact, name, lang) {
  const [subject, write] = REPLY[lang] || REPLY.fr;
  const body = encodeURIComponent(write(name ? ` ${name}` : ""));
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) {
    const to = encodeURIComponent(contact).replace("%40", "@");
    return `<a class="btn" href="mailto:${esc(to)}?subject=${encodeURIComponent(subject)}&amp;body=${body.replace(/%0A/g, "%0D%0A")}">Répondre par email</a>`;
  }
  // 06..., 07... : numeros marocains sans indicatif
  const phone = contact.replace(/[\s().+-]/g, "").replace(/^00/, "").replace(/^0(?=[67]\d{8}$)/, "212");
  return /^[1-9]\d{7,14}$/.test(phone)
    ? `<a class="btn" href="https://wa.me/${phone}?text=${body}" target="_blank" rel="noopener noreferrer">Répondre sur WhatsApp</a>` : "";
}

function thread(t, back) {
  const todo = t.contact && t.fresh;
  const last = t.messages.at(-1);
  const contacts = [...new Set(t.messages.map((m) => m.user_contact).filter(Boolean))];
  const ids = `<input type="hidden" name="id" value="${esc(t.session_id)}"><input type="hidden" name="back" value="${esc(back)}">`;
  return `<article class="thread${todo ? " thread--todo" : ""}">
    <div class="thread__top"><h2>${esc(t.name || "Visiteur anonyme")}${todo ? ' <span class="flag">à recontacter</span>' : t.contact ? ` <span class="thread__meta">${STATUS[t.status].toLowerCase()}</span>` : ""}</h2>
      <p class="thread__meta">${esc(country(t.country))}, ${when(last.created_at)}, ${plural(t.messages.length, "message")}</p></div>
    ${contacts.map((c) => `<p class="contact">${esc(c)}</p>`).join("")}
    ${t.messages.map((m) => `<div class="qa">${m.model_used === FORM ? '<p class="flag">Message du formulaire</p>' : ""}<p class="q" dir="auto">${esc(m.user_question)}</p>${m.ai_response ? `<p class="a" dir="auto">${esc(m.ai_response)}</p>` : ""}${m.unsure ? '<p class="flag">L\'assistant ne savait peut-être pas répondre</p>' : ""}</div>`).join("")}
    ${t.contact ? `<form class="follow" method="post" action="/admin/follow">${ids}
      <label>Statut<select name="status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}"${t.status === k ? " selected" : ""}>${v}</option>`).join("")}</select></label>
      <label>Note privée<input name="note" maxlength="500" dir="auto" autocomplete="off" value="${esc(t.note)}"></label>
      <button class="btn">Enregistrer</button></form>` : ""}
    <div class="row">${contacts.map((c) => replyButton(c, t.name, last.lang)).join("")}
      <form method="post" action="/admin/delete" data-ask="Supprimer cette conversation ? Elle ne pourra pas être récupérée.">${ids}<button class="btn btn--quiet">Supprimer</button></form></div>
  </article>`;
}

function dashboard(d, f) {
  const link = (over) => {
    const p = new URLSearchParams(Object.entries({ q: f.q, lang: f.lang, view: f.view, page: "", ...over }).filter(([, v]) => v));
    return `/admin${p.size ? `?${p}` : ""}`;
  };
  const tab = (view, label) => `<a href="${esc(link({ view }))}"${f.view === view ? ' aria-current="page"' : ""}>${label}</a>`;
  const pages = Math.ceil(d.found / PER_PAGE);
  const total = Math.max(1, d.questions);
  return html("Contacts et conversations", `<header>
    <div><p class="cmd"><b>$</b> tail -f conversations.log</p><h1>Contacts et conversations</h1></div>
    <div class="row"><a class="btn" href="/admin/export?format=csv">Exporter en CSV</a><a class="btn" href="/admin/export?format=json">JSON</a>
      <form method="post" action="/admin/logout"><button class="btn btn--quiet">Se déconnecter</button></form></div>
  </header><main>
  <section class="nums" aria-label="Résumé">
    <a href="/admin?view=contact"><strong>${d.todo}</strong><span>à recontacter</span></a>
    <a href="/admin?view=unsure"><strong>${d.unsure}</strong><span>peut-être sans réponse</span></a>
    <div><strong>${d.today}</strong><span>${d.today > 1 ? "questions" : "question"} aujourd'hui</span></div>
    <div><strong>${d.visitors}</strong><span>${d.visitors > 1 ? "visiteurs" : "visiteur"}, ${plural(d.questions, "question")}</span></div>
  </section>
  <section class="stats"><div>${chart(d.days)}</div><div>
    <h2>Langues</h2><ul class="list">${d.langs.map((l) => `<li>${esc(LANG[l.lang] || l.lang)}<b>${Math.round(l.n / total * 100)} %</b></li>`).join("") || "<li>Aucune donnée</li>"}</ul>
    <h2>Pays des visiteurs</h2><ul class="list">${d.countries.map((c) => `<li>${esc(country(c.country))}<b>${c.n}</b></li>`).join("") || "<li>Aucune donnée</li>"}</ul>
  </div></section>
  <section aria-label="Conversations">
    <form class="tools" method="get" action="/admin">
      <input type="search" name="q" value="${esc(f.q)}" placeholder="Chercher un mot, un nom, un contact" aria-label="Chercher dans toutes les conversations">
      <select name="lang" aria-label="Langue"><option value="">Toutes les langues</option>${Object.entries(LANG).map(([k, v]) => `<option value="${k}"${f.lang === k ? " selected" : ""}>${v}</option>`).join("")}</select>
      ${f.view ? `<input type="hidden" name="view" value="${f.view}">` : ""}<button class="btn btn--main">Chercher</button></form>
    <nav class="row tabs" aria-label="Filtres">${tab("", "Toutes")}${tab("contact", "À recontacter")}${tab("people", "Tous les contacts")}${tab("unsure", "Peut-être sans réponse")}</nav>
    ${d.threads.map((t) => thread(t, link({ page: f.page > 1 ? f.page : "" }))).join("") || `<p class="empty">${d.visitors ? "Aucune conversation ne correspond. Essayez un autre mot ou un autre filtre." : "Aucune conversation pour le moment. La première question d'un visiteur apparaîtra ici."}</p>`}
    ${pages > 1 ? `<nav class="row" style="margin-top:24px" aria-label="Pages">${f.page > 1 ? `<a class="btn" href="${esc(link({ page: f.page - 1 }))}">Plus récentes</a>` : ""}<span class="thread__meta">Page ${f.page} sur ${pages}</span>${f.page < pages ? `<a class="btn" href="${esc(link({ page: f.page + 1 }))}">Plus anciennes</a>` : ""}</nav>` : ""}
  </section></main>`);
}

/* ---------- routes ---------- */
export async function handleAdmin(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, "");
  if (!configured(env)) return closedPage();
  await ensureTables(env);

  if (request.method === "POST") {
    if (request.headers.get("Origin") !== url.origin) return new Response("Forbidden", { status: 403 });
    if (path === "/admin/login") return login(request, env);
  }
  // les anciens liens ?key=... : on retire le mot de passe de l'adresse
  if (url.searchParams.has("key")) return redirect("/admin");
  if (!(await hasSession(request, env))) return path === "/admin" ? loginPage() : redirect("/admin");

  if (request.method === "POST") {
    if (path === "/admin/logout") return redirect("/admin", { "Set-Cookie": cookie("", 0) });
    const form = await request.formData();
    const id = String(form.get("id") || "");
    const back = String(form.get("back") || "");
    if (path === "/admin/follow") {
      const status = String(form.get("status") || "");
      if (!Object.hasOwn(STATUS, status)) return new Response("Bad request", { status: 400 });
      await env.DB.prepare("INSERT INTO admin_follow (session_id, status, note) VALUES (?, ?, ?) ON CONFLICT (session_id) DO UPDATE SET status = excluded.status, note = excluded.note")
        .bind(id, status, String(form.get("note") || "").trim().slice(0, 500)).run();
    } else if (path === "/admin/delete") {
      await env.DB.batch(["chat_logs", "admin_follow"].map((table) => env.DB.prepare(`DELETE FROM ${table} WHERE session_id = ?`).bind(id)));
    } else return new Response("Not found", { status: 404 });
    return redirect(/^\/admin(\?|$)/.test(back) ? back : "/admin");
  }
  if (path === "/admin/export") return exportFile(env, url.searchParams.get("format"));
  if (path !== "/admin") return new Response("Not found", { status: 404 });
  const f = filters(url);
  return dashboard(await loadData(env, f), f);
}

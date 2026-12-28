// Essais de l'espace /admin sur une base LOCALE factice (jamais en production) :
//   node ai-api/admin.test.mjs http://localhost:8790 <mot de passe local>
// La base doit contenir les conversations "lead1" (contact rh@exemple.test) et "evil" (HTML et formule).
import assert from "node:assert/strict";

const [base, password] = process.argv.slice(2);
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):/, "base locale uniquement");
let jar = "";
const go = (path, { body, origin = base, ip = "10.0.0.1", cookie = jar } = {}) => fetch(base + path, {
  method: body ? "POST" : "GET", redirect: "manual", body: body && new URLSearchParams(body),
  headers: { Cookie: cookie, Origin: origin, "CF-Connecting-IP": ip },
});
const text = async (path) => (await go(path)).text();
const test = async (name, fn) => {
  try { await fn(); console.log("ok  ", name); } catch (e) {
    process.exitCode = 1;
    console.log("FAIL", name, "|", e.message.split("\n").slice(0, 4).join(" "));
  }
};

await test("ferme sans session", async () => {
  assert.ok((await text("/admin")).includes('type="password"'));
  assert.equal((await go("/admin/export?format=csv")).status, 303);
  assert.equal((await go(`/api/admin/export?key=${password}`)).status, 404);
  assert.equal((await go(`/admin?key=${password}`)).headers.get("location"), "/admin");
  assert.equal((await go("/admin/delete", { body: { id: "s1" } })).status, 303);
  const forged = `sif_admin=${Date.now() + 1e6}.${"a".repeat(64)}`;
  assert.ok((await (await go("/admin", { cookie: forged })).text()).includes('type="password"'));
});
await test("connexion refusee depuis un autre site", async () => {
  assert.equal((await go("/admin/login", { body: { password }, origin: "https://evil.test" })).status, 403);
});
await test("connexion", async () => {
  const r = await go("/admin/login", { body: { password } });
  assert.equal(r.status, 303);
  const c = r.headers.get("set-cookie");
  assert.match(c, /HttpOnly; Secure; SameSite=Strict/);
  assert.ok(!c.includes(password));
  jar = c.split(";")[0];
});
const home = await text("/admin");
await test("contact a recontacter en premier, conversation entiere", async () => {
  assert.ok(home.includes("rh@exemple.test") && home.includes("nous cherchons un développeur"));
  assert.ok(home.indexOf("rh@exemple.test") < home.indexOf("Visiteur anonyme"));
  assert.ok(!home.includes(password));
});
await test("texte de visiteur jamais execute", async () => {
  assert.ok(!home.includes("<img src=x") && !home.includes("<script>alert"));
});
await test("recherche dans tous les messages", async () => {
  assert.ok((await text("/admin?q=100%25_ok")).includes("HYPERLINK"));
  for (const q of ["zzz%", "' OR 1=1 --"]) assert.ok((await text(`/admin?q=${encodeURIComponent(q)}`)).includes("Aucune conversation ne correspond"));
});
await test("filtres et pages", async () => {
  const unsure = await text("/admin?view=unsure");
  assert.ok(unsure.includes("ne savait peut-être pas") && !unsure.includes("rh@exemple.test"));
  assert.equal(((await text("/admin?view=contact")).match(/<article/g) || []).length, 2);
  assert.ok((await text("/admin?page=2")).includes("Page 2 sur"));
  assert.equal((await go("/admin?page=abc&lang=xx&view=zz")).status, 200);
});
await test("CSV : 11 colonnes, contact present, pas de formule", async () => {
  const rows = new TextDecoder().decode(await (await go("/admin/export?format=csv")).arrayBuffer()).trim().split("\r\n");
  assert.equal(rows[0].split(",").length, 11);
  const lead = rows.find((r) => r.includes("rh@exemple.test")).match(/"(?:[^"]|"")*"/g);
  assert.equal(lead.length, 11);
  assert.equal(lead[3], '"Recruteuse Test"');
  assert.equal(lead[4], '"rh@exemple.test"');
  assert.ok(rows.some((r) => r.includes(`"'=HYPERLINK`)));
  assert.ok(JSON.parse(await text("/admin/export?format=json")).length > 60);
});
const contact = (body, origin = "http://127.0.0.1:8000") => fetch(`${base}/api/contact`, {
  method: "POST", headers: { "Content-Type": "application/json", ...(origin && { Origin: origin }) }, body: JSON.stringify(body),
});
const card = (page, mark) => page.split("<article").find((a) => a.includes(mark)) || "";
const sara = { name: "Sara", email: "sara@exemple.test", subject: "Poste React", message: "Bonjour, un <b>poste</b>", lang: "en", sessionId: "sess_sara123" };
await test("statut et note", async () => {
  await go("/admin/follow", { body: { id: "lead1", status: "entretien", note: "rappeler \"lundi\" <b>" } });
  assert.ok(!(await text("/admin?view=contact")).includes("rh@exemple.test"));
  const lead = card(await text("/admin?view=people"), "rh@exemple.test");
  assert.ok(lead.includes('value="entretien" selected') && lead.includes("rappeler &#34;lundi&#34; &#60;b&#62;"));
  assert.ok((await text("/admin?q=rappeler")).includes("rh@exemple.test"));
  assert.equal((await go("/admin/follow", { body: { id: "lead1", status: "toString" } })).status, 400);
  await go("/admin/follow", { body: { id: "lead1", status: "nouveau", note: "" } });
  assert.ok((await text("/admin?view=contact")).includes("rh@exemple.test"));
});
await test("message du formulaire : range, sans compter comme question", async () => {
  const counts = (page) => page.match(/<strong>\d+<\/strong>/g).slice(1, 3).join();
  const before = await text("/admin");
  assert.equal((await contact(sara)).status, 200);
  const after = await text("/admin");
  assert.equal(counts(after), counts(before));
  const c = card(after, "sara@exemple.test");
  assert.ok(c.includes("Message du formulaire") && c.includes("Poste React") && c.includes("&#60;b&#62;poste"));
  assert.ok(c.includes("mailto:sara@exemple.test?subject=Your%20message") && c.includes("Hello%20Sara"));
});
await test("il ecrit de nouveau : retour en tete, note gardee", async () => {
  await go("/admin/follow", { body: { id: "sess_sara123", status: "termine", note: "vu" } });
  assert.equal((await contact({ ...sara, message: "Une relance" })).status, 200);
  const c = card(await text("/admin?view=contact"), "sara@exemple.test");
  assert.ok(c.includes("Une relance") && c.includes('value="vu"') && c.includes("2 messages"));
});
await test("WhatsApp pour un telephone, pas d'injection dans les liens", async () => {
  assert.ok(card(await text("/admin?view=people"), "+212 600").includes("https://wa.me/212600000000?text="));
  await contact({ ...sara, sessionId: 'x"', email: "a?bcc=z@evil.test" });
  assert.ok((await text("/admin?view=people")).includes("mailto:a%3Fbcc%3Dz@evil.test?subject="));
});
await test("formulaire : entrees refusees", async () => {
  assert.equal((await contact(sara, "https://evil.test")).status, 403);
  assert.equal((await contact(sara, null)).status, 403);
  for (const bad of [null, [], { ...sara, email: "x" }, { ...sara, name: " " }, { ...sara, message: 5 }]) assert.equal((await contact(bad)).status, 400);
});
await test("suppression d'une seule conversation", async () => {
  const count = async () => JSON.parse(await text("/admin/export?format=json")).length;
  const n = await count();
  assert.equal((await go("/admin/delete", { body: { id: "evil", back: "https://evil.test" } })).headers.get("location"), "/admin");
  assert.equal(await count(), n - 1);
  assert.equal((await go("/admin/delete", { body: { id: "lead1" }, origin: "https://evil.test" })).status, 403);
  assert.equal(await count(), n - 1);
});
await test("5 essais au maximum, meme simultanes", async () => {
  const tries = await Promise.all(Array.from({ length: 12 }, () => go("/admin/login", { body: { password: "faux" }, ip: "10.0.0.9", cookie: "" })));
  assert.equal(tries.filter((r) => r.status === 401).length, 5);
  assert.equal((await go("/admin/login", { body: { password }, ip: "10.0.0.9", cookie: "" })).status, 429);
});
await test("deconnexion", async () => {
  assert.match((await go("/admin/logout", { body: { x: 1 } })).headers.get("set-cookie"), /Max-Age=0/);
});
await test("50 messages de formulaire par jour au maximum", async () => {
  let last = 200;
  for (let i = 0; i < 60 && last === 200; i++) last = (await contact({ ...sara, sessionId: "sess_flood1" })).status;
  assert.equal(last, 429);
});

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
await test("recontacte puis annule", async () => {
  await go("/admin/done", { body: { id: "lead1" } });
  assert.ok(!(await text("/admin?view=contact")).includes("rh@exemple.test"));
  await go("/admin/done", { body: { id: "lead1" } });
  assert.ok((await text("/admin?view=contact")).includes("rh@exemple.test"));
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

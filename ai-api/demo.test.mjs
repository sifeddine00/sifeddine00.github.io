// Essais de la demo sur un serveur LOCAL :  node ai-api/demo.test.mjs http://localhost:8790
import assert from "node:assert/strict";
const base = process.argv[2];
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):/, "serveur local uniquement");
const test = async (name, fn) => {
  try { await fn(); console.log("ok  ", name); } catch (e) { process.exitCode = 1; console.log("FAIL", name, "|", e.message.split("\n").slice(0, 4).join(" ")); }
};
const call = async (path, { token, body, origin = "http://localhost:8000" } = {}) => {
  const r = await fetch(`${base}/demo${path}`, {
    method: body ? "POST" : "GET", body: body && JSON.stringify(body),
    headers: { Origin: origin, ...(token && { Authorization: `Bearer ${token}` }) },
  });
  return [r.status, await r.json().catch(() => null)];
};
const login = async (who, space) => (await call("/auth/login/", { body: { email: `${who}@demo.test`, password: "demo-1234", space } }))[1].access;
const space = crypto.randomUUID();
const [client, reviewer, stranger] = await Promise.all([login("client", space), login("reviewer", space), login("reviewer", crypto.randomUUID())]);
const CLEAN = "ATLAS ASSURANCE\nPolicy number: POL-2026-1\nInsured Name: Samira Haddadi, Casablanca\nPremium: 4500 MAD\nCoverage: 100000\nBeneficiary: Omar\nYear: 2022\nThis text has enough words to be read by all the agents of the demo.";
const send = async (text, token = client) => {
  const [status, up] = await call("/documents/upload-with-ocr/", { token, body: { text, filename: "a.png", policy_id: 1 } });
  assert.equal(status, 201);
  assert.equal((await call("/workflow/initiate/", { token, body: { document_id: up.document_id } }))[0], 200);
  return up.document_id;
};
let clean, bad;

await test("connexion : mauvais mot de passe, mauvais espace, autre site", async () => {
  assert.equal((await call("/auth/login/", { body: { email: "client@demo.test", password: "x", space } }))[0], 401);
  assert.equal((await call("/auth/login/", { body: { email: "constructor", password: "demo-1234", space } }))[0], 401);
  assert.equal((await call("/auth/login/", { body: { email: "client@demo.test", password: "demo-1234", space: "1" } }))[0], 400);
  assert.equal((await call("/auth/login/", { origin: "https://evil.test", body: {} }))[0], 403);
});
await test("jeton absent, faux ou modifie", async () => {
  const [h, , s] = client.split(".");
  const forged = `${h}.${Buffer.from(JSON.stringify({ email: "x", role: "reviewer", space, exp: 9e9 })).toString("base64url")}.${s}`;
  for (const token of [undefined, "a.b.c", forged]) assert.equal((await call("/documents/my-documents/", { token }))[0], 401);
});
await test("un document propre passe par les cinq agents", async () => {
  clean = await send(CLEAN);
  const [, docs] = await call("/documents/my-documents/", { token: client });
  assert.deepEqual(Object.keys(docs[0].ai_report.summary), ["intake", "classification", "extraction", "validation", "decision"]);
  assert.equal(docs[0].status, "requires_manual_review");
  assert.equal(docs[0].ai_report.client_name, "Samira Haddadi");
  assert.equal(docs[0].ai_report.summary.extraction.toon.data.vehicle_information.vehicle_year, "2022");
});
await test("chaque visiteur ne voit que son espace", async () => {
  assert.deepEqual(await call("/documents/my-documents/", { token: stranger }), [200, []]);
  assert.equal((await call(`/workflow/status/${clean}/`, { token: stranger }))[0], 404);
  assert.equal((await call(`/reviewer-decision/${clean}/`, { token: stranger, body: { decision: "approve" } }))[0], 404);
});
await test("le client ne decide pas, le relecteur decide une fois", async () => {
  assert.equal((await call(`/reviewer-decision/${clean}/`, { token: client, body: { decision: "approve" } }))[0], 403);
  assert.equal((await call(`/reviewer-decision/${clean}/`, { token: reviewer, body: { decision: "approved" } }))[0], 400);
  assert.equal((await call(`/reviewer-decision/${clean}/`, { token: reviewer, body: { decision: "approve" } }))[1].status, "approved");
  assert.equal((await call(`/reviewer-decision/${clean}/`, { token: reviewer, body: { decision: "reject" } }))[0], 409);
});
await test("un document suspect ne peut pas etre approuve", async () => {
  bad = await send(`${CLEAN}\nStatus: ACTIVE then EXPIRED`);
  assert.equal((await call("/reviewer-queue/", { token: reviewer }))[1][0].ai_report.fraud_detection.risk_level, "high");
  assert.deepEqual((await call("/reviewer-queue/", { token: reviewer }))[1][0].ai_report.evidence.fraud, ["active then expired"]);
  assert.equal((await call(`/reviewer-decision/${bad}/`, { token: reviewer, body: { decision: "approve" } }))[0], 409);
  assert.equal((await call(`/reviewer-decision/${bad}/`, { token: reviewer, body: { decision: "reject" } }))[1].status, "non_compliant");
});
await test("texte vide, trop long, limite par visiteur", async () => {
  for (const text of [undefined, "", "a b", "x".repeat(70000)]) assert.ok([400, 413].includes((await call("/documents/upload-with-ocr/", { token: client, body: { text } }))[0]));
  for (let i = 2; i < 15; i++) await send(CLEAN);
  assert.equal((await call("/documents/upload-with-ocr/", { token: client, body: { text: CLEAN } }))[0], 429);
});

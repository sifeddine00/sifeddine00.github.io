// Demo en ligne du projet FiveLinks : memes adresses que l'API Django d'origine, sous /demo.
// La connexion et le menage servent aussi aux demos NOUVLAIR (demo-nouvlair.js), examens (demo-examens.js) et ordonnances (demo-ordo.js).
// Chaque visiteur a son espace (identifiant tire au hasard dans son navigateur), efface en moins de 24 h.
import { clientName, detectFraud, evidence, ocrConfidence, runWorkflow } from "./demo-agents.js";
import { handleExamens, TABLE as EXAMENS } from "./demo-examens.js";
import { handleNouvlair, TABLE } from "./demo-nouvlair.js";
import { handleOrdo, TABLE as ORDO } from "./demo-ordo.js";

const HOURS = 23; // + le menage de chaque heure = moins de 24 h
const MAX_TEXT = 8000;
const PER_SPACE = 15;
// shortcut: one daily cap for everyone, a spammer can close the demo for a day; count per visitor if it happens
const PER_DAY = 400;
// Comptes de demonstration, affiches sur la page de connexion : ce ne sont pas des secrets.
const PASSWORD = "demo-1234";
const ROLES = { "client@demo.test": "client", "reviewer@demo.test": "reviewer", "etudiant@demo.test": "etudiant", "prof@demo.test": "prof", "admin@demo.test": "admin", "responsable@demo.test": "responsable", "surveillant@demo.test": "surveillant", "collegue@demo.test": "collegue", "medecin@demo.test": "medecin" };
const POLICIES = { 1: "Standard Policy", 2: "Premium Policy", 3: "Enterprise Policy" };

const enc = new TextEncoder();
const since = () => Date.now() - HOURS * 3600e3;
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

// La cle des jetons nait toute seule dans la base. Surtout pas derivee d'ADMIN_KEY : tout visiteur recoit un jeton.
let ready;
const setup = (env) => (ready ||= (async () => {
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS demo_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, space TEXT NOT NULL, at INTEGER NOT NULL, status TEXT NOT NULL, doc TEXT NOT NULL)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_demo_docs_space ON demo_docs(space)"),
    env.DB.prepare(TABLE),
    env.DB.prepare(EXAMENS),
    env.DB.prepare(ORDO),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS demo_key (id INTEGER PRIMARY KEY CHECK (id = 1), k TEXT NOT NULL)"),
    env.DB.prepare("INSERT OR IGNORE INTO demo_key (id, k) VALUES (1, ?)").bind(b64(crypto.getRandomValues(new Uint8Array(32)))),
  ]);
  const { k } = await env.DB.prepare("SELECT k FROM demo_key").first();
  return crypto.subtle.importKey("raw", unb64(k), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
})().catch((e) => { ready = null; throw e; }));

export const cleanDemo = async (env) => {
  await setup(env);
  await env.DB.batch(["demo_docs", "demo_nouvlair", "demo_examens", "demo_ordo"].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE at < ?`).bind(since())));
};

async function login(env, { email, password, space }) {
  const role = Object.hasOwn(ROLES, email) && password === PASSWORD && ROLES[email];
  if (!role) return [{ detail: "Invalid credentials" }, 401];
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(space)) return [{ detail: "Invalid demo space" }, 400];
  const part = (o) => b64(enc.encode(JSON.stringify(o)));
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ email, role, space, exp: Math.floor(Date.now() / 1000) + HOURS * 3600 })}`;
  return [{ access: `${body}.${b64(await crypto.subtle.sign("HMAC", await setup(env), enc.encode(body)))}`, role }];
}

async function session(request, env) {
  try {
    const [, head, body, sign] = request.headers.get("Authorization").match(/^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/);
    if (!(await crypto.subtle.verify("HMAC", await setup(env), unb64(sign), enc.encode(`${head}.${body}`)))) return null;
    const user = JSON.parse(new TextDecoder().decode(unb64(body)));
    return user.exp * 1000 > Date.now() ? user : null;
  } catch {
    return null; // jeton absent ou illisible
  }
}

async function upload(env, user, { filename, text, policy_id }) {
  if (typeof text !== "string") return [{ detail: "text is required" }, 400];
  text = text.replace(/\r\n?|[\u2028\u2029]/g, "\n").replaceAll("\0", "").slice(0, MAX_TEXT);
  const client = clientName(text);
  const n = text.split(/\s+/).filter(Boolean).length;
  if (text.trim().length < 50 || n < 10) return [{ detail: "Not enough readable text. Try a sharper picture, or one of the examples." }, 400];
  const counts = await env.DB.prepare("SELECT COUNT(*) AS day, COALESCE(SUM(space = ?), 0) AS mine FROM demo_docs WHERE at > ?").bind(user.space, since()).first();
  if (counts.mine >= PER_SPACE) return [{ detail: `This demo keeps ${PER_SPACE} documents per visitor. They are deleted after 24 hours.` }, 429];
  if (counts.day >= PER_DAY) return [{ detail: "The demo is full for today. Please come back tomorrow." }, 429];

  const confidence = ocrConfidence(text);
  const fraud = detectFraud(text);
  const hex = b64(crypto.getRandomValues(new Uint8Array(8))).replace(/[^A-Za-z0-9]/g, "").toUpperCase().padEnd(6, "0").slice(0, 6);
  const status = fraud.is_suspicious ? "requires_manual_review" : "pending";
  const doc = {
    matricule: `MAT-${hex}`,
    file: String(filename || "document").replace(/[^\w. -]/g, "_").slice(0, 60),
    policy: { name: POLICIES[policy_id] || POLICIES[1] },
    ai_report: { client_name: client, ocr_extraction: { success: true, confidence, text_length: text.length }, fraud_detection: fraud, text },
  };
  const { meta } = await env.DB.prepare("INSERT INTO demo_docs (space, at, status, doc) VALUES (?, ?, ?, ?)")
    .bind(user.space, Date.now(), status, JSON.stringify(doc)).run();
  return [{ document_id: meta.last_row_id, matricule: doc.matricule, status, ocr: { confidence }, fraud_detection: fraud }, 201];
}

// Toujours filtre par espace : un visiteur ne peut ni lire ni changer le document d'un autre.
const find = (env, user, id) =>
  env.DB.prepare("SELECT * FROM demo_docs WHERE id = ? AND space = ? AND at > ?").bind(Number(id) || 0, user.space, since()).first();
const save = (env, row, status, doc) =>
  env.DB.prepare("UPDATE demo_docs SET status = ?, doc = ? WHERE id = ? AND status = ?").bind(status, JSON.stringify(doc), row.id, row.status).run();
const show = (row) => ({ id: row.id, status: row.status, created_at: new Date(row.at).toISOString(), ...JSON.parse(row.doc) });

async function list(env, user, where = "") {
  const { results } = await env.DB.prepare(`SELECT * FROM demo_docs WHERE space = ? AND at > ? ${where} ORDER BY id DESC`).bind(user.space, since()).all();
  return [results.map(show)];
}

async function workflow(env, user, id) {
  const row = await find(env, user, id);
  if (!row) return [{ detail: "Document not found" }, 404];
  const doc = JSON.parse(row.doc);
  if (!doc.ai_report.summary) {
    const stages = runWorkflow(doc.ai_report.text, doc.ai_report.client_name);
    if (!stages) return [{ detail: "Not enough readable text for the agents" }, 400];
    Object.assign(doc.ai_report, {
      summary: stages, evidence: evidence(doc.ai_report.text, stages), ai_recommendation: stages.decision.toon.dec, overall_confidence: stages.decision.toon.conf,
      workflow_completed_at: new Date().toISOString(),
    });
    // la decision de l'IA reste un avis : seul un relecteur change le statut final
    await save(env, row, "requires_manual_review", doc);
  }
  return status(doc);
}
const status = ({ ai_report: r }) => (r.summary
  ? [{ summary: r.summary, completed_at: r.workflow_completed_at, overall_confidence: r.overall_confidence }]
  : [{ detail: "No workflow found for this document" }, 404]);

async function decide(env, user, id, { decision, feedback }) {
  if (user.role !== "reviewer") return [{ error: "Only a reviewer can decide" }, 403];
  if (!["approve", "reject"].includes(decision)) return [{ error: "decision must be 'approve' or 'reject'" }, 400];
  const row = await find(env, user, id);
  if (!row) return [{ error: "Document not found" }, 404];
  if (row.status !== "requires_manual_review") return [{ error: "This document is not waiting for a decision" }, 409];
  const doc = JSON.parse(row.doc);
  if (decision === "approve" && doc.ai_report.fraud_detection.is_suspicious) return [{ error: "A document with fraud warnings cannot be approved" }, 409];
  const result = { human_approved: decision === "approve", reviewed_at: new Date().toISOString(), reviewed_by: user.email };
  const next = decision === "approve" ? "approved" : "non_compliant";
  const { meta } = await save(env, row, next, { ...doc, ...result, human_reviewed: true, review_notes: String(feedback || "").slice(0, 500) });
  return meta.changes ? [{ status: next, ...result }] : [{ error: "This document is not waiting for a decision" }, 409];
}

// Renvoie [corps, statut]
export async function handleDemo(request, env) {
  const url = new URL(request.url);
  const [, route, id] = url.pathname.match(/^\/demo\/((?:auth|documents|reviewer-queue|reviewer-decision|workflow)(?:\/[a-z-]+)?)(?:\/(\d+))?\/$/) || [];
  const at = `${request.method} ${route}`;
  let body = {};
  if (request.method !== "GET") {
    const raw = await request.text();
    if (raw.length > 60000) return [{ detail: "Too large" }, 413];
    try { body = JSON.parse(raw); } catch { /* traite comme vide */ }
    if (!body || typeof body !== "object") body = {};
  }
  if (at === "POST auth/login") return login(env, body);

  const user = await session(request, env);
  if (!user) return [{ detail: "Please sign in again" }, 401];
  if (url.pathname.startsWith("/demo/nouvlair/")) return handleNouvlair(env, user, since(), request.method, url.pathname.slice(15), url.searchParams, body);
  if (url.pathname.startsWith("/demo/examens/api/")) return handleExamens(env, user, since(), request.method, url.pathname.slice(18), url.searchParams, body);
  if (url.pathname.startsWith("/demo/ordo/api/")) return handleOrdo(env, user, since(), request.method, url.pathname.slice(15), body);
  if (at === "GET documents/my-documents") return list(env, user);
  if (at === "GET reviewer-queue") return list(env, user, "AND status = 'requires_manual_review'");
  if (at === "POST documents/upload-with-ocr") return upload(env, user, body);
  if (at === "POST workflow/initiate") return workflow(env, user, body.document_id);
  if (at === "POST reviewer-decision") return decide(env, user, id, body);
  if (at === "GET workflow/status") {
    const row = await find(env, user, id);
    return row ? status(JSON.parse(row.doc)) : [{ detail: "Document not found" }, 404];
  }
  return [{ detail: "Not found" }, 404];
}

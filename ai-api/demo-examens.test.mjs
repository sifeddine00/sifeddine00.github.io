// Essais de la demo des examens sur un serveur LOCAL :  node ai-api/demo-examens.test.mjs http://localhost:8790
import assert from "node:assert/strict";
const base = process.argv[2];
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):/, "serveur local uniquement");
const test = async (name, fn) => {
  try { await fn(); console.log("ok  ", name); } catch (e) { process.exitCode = 1; console.log("FAIL", name, "|", e.message.split("\n").slice(0, 6).join(" ")); }
};
const send = async (token, method, path, body) => {
  const r = await fetch(`${base}/demo${path}`, { method, body: body && JSON.stringify(body), headers: { Origin: "http://localhost:8000", ...(token && { Authorization: `Bearer ${token}` }) } });
  return [r.status, await r.json().catch(() => null)];
};
const login = async (who, space) => (await send(null, "POST", "/auth/login/", { email: `${who}@demo.test`, password: "demo-1234", space }))[1].access;
const team = async (space = crypto.randomUUID()) => Object.fromEntries(await Promise.all(["surveillant", "collegue", "responsable", "admin", "client"].map(async (w) => [w, await login(w, space)])));
const go = (token, method, path, body) => send(token, method, `/examens/api/${path}`, body);
const ok = async (...args) => { const [status, body] = await go(...args); assert.ok(status < 300, `${args[1]} ${args[2]} ${status} ${JSON.stringify(body)}`); return body; };
const refused = async (status, pattern, ...args) => { const [s, body] = await go(...args); assert.equal(s, status, `${args[1]} ${args[2]} ${s} ${JSON.stringify(body)}`); if (pattern) assert.match(body.error, pattern); };
const t = await team();
const slot = (list, module) => list.find((s) => s.module === module && s.session.id === 2);
const line = (from, to) => ({ sessionId: 2, type: "SIMPLE", lignes: [{ surveillanceSourceId: from.id, utilisateurCibleId: to.surveillant.id, surveillanceCibleId: to.id }] });

await test("roles : chacun chez soi", async () => {
  await refused(401, null, null, "GET", "surveillances/my");
  await refused(403, null, t.client, "GET", "surveillances/my");
  for (const path of ["responsable/dashboard", "surveillances/search", "permutations", "admin/utilisateurs", "exports/surveillances", "exports/session/1/archive"]) await refused(403, null, t.surveillant, "GET", path);
  await refused(403, null, t.responsable, "GET", "admin/utilisateurs");
  await refused(403, null, t.surveillant, "PATCH", "responsable/sessions/2/statut", { statut: "VERROUILLEE" });
  await refused(403, null, t.surveillant, "POST", "responsable/import/preview", { exemple: "correct" });
  assert.equal((await ok(t.collegue, "GET", "public/me")).name, "Karim Bennis");
});
await test("planning de depart : aucun conflit, session active non passee", async () => {
  const b = await ok(t.responsable, "GET", "responsable/dashboard");
  assert.equal(b.conflitsAResoudre, 0);
  assert.equal(b.nbPermutationsEnAttenteValidation, 1);
  const mine = await ok(t.surveillant, "GET", "surveillant/dashboard");
  assert.ok(mine.prochaineSurveillance && mine.missionsPassees.length === 2 && mine.nbDemandesRecuesEnAttente === 1);
});
await test("echange complet : demande, accord, validation, planning a jour", async () => {
  const [mine, all] = [await ok(t.surveillant, "GET", "surveillances/my"), await ok(t.surveillant, "GET", "surveillances/all")];
  const [from, to] = [slot(mine, "Algorithmique avancée"), all.find((s) => s.surveillant.id === 4 && s.module === "Programmation Java" && s.session.id === 2)];
  const p = await ok(t.surveillant, "POST", "permutations", line(from, to));
  await refused(403, /déjà en cours/, t.surveillant, "POST", "permutations", line(from, to));
  await refused(403, /acceptées/, t.responsable, "PATCH", `permutations/${p.id}/validate`, { validate: true });
  await refused(403, /pas autorisé/, t.surveillant, "PATCH", `permutations/lignes/${p.lignes[0].id}/respond`, { statut: "ACCEPTEE" });
  const before = (await ok(t.responsable, "GET", "notifications/unread")).count;
  await ok(t.collegue, "PATCH", `permutations/lignes/${p.lignes[0].id}/respond`, { statut: "ACCEPTEE" });
  await refused(403, /déjà reçu/, t.collegue, "PATCH", `permutations/lignes/${p.lignes[0].id}/respond`, { statut: "REFUSEE" });
  assert.equal((await ok(t.responsable, "GET", "notifications/unread")).count, before + 1);
  await refused(403, null, t.collegue, "PATCH", `permutations/${p.id}/validate`, { validate: true });
  assert.equal((await ok(t.responsable, "PATCH", `permutations/${p.id}/validate`, { validate: true })).statut, "VALIDEE");
  assert.ok((await ok(t.surveillant, "GET", "surveillances/my")).some((s) => s.id === to.id));
  assert.ok((await ok(t.collegue, "GET", "surveillances/my")).some((s) => s.id === from.id));
  assert.equal((await ok(t.responsable, "GET", "responsable/dashboard")).conflitsAResoudre, 0);
});
await test("echange refuse : horaires qui se chevauchent, creneau d'un autre, session non active", async () => {
  const [mine, all] = [await ok(t.surveillant, "GET", "surveillances/my"), await ok(t.surveillant, "GET", "surveillances/all")];
  const omar = all.find((s) => s.surveillant.id === 5 && s.module === "Systèmes d'exploitation");
  await refused(403, /Conflit horaire : Omar Tazi/, t.surveillant, "POST", "permutations", line(slot(mine, "Bases de données"), omar));
  await refused(403, /vos propres/, t.surveillant, "POST", "permutations", line(omar, slot(all, "Réseaux")));
  const old = mine.find((s) => s.session.id === 1);
  await refused(403, /sessions actives/, t.surveillant, "POST", "permutations", { ...line(old, omar), sessionId: 1 });
  await refused(400, null, t.surveillant, "POST", "permutations", { sessionId: 2, lignes: [{}] });
});
await test("deux demandes pour le meme creneau : la seconde ne casse pas le planning", async () => {
  const v = await team();
  const all = await ok(v.surveillant, "GET", "surveillances/all");
  const of = (id, module) => all.find((s) => s.surveillant.id === id && s.module === module && s.session.id === 2);
  // Karim -> Yasmine (Reseaux) attend deja ; Yasmine propose ce meme creneau contre un autre de Karim
  const incoming = (await ok(v.surveillant, "GET", "permutations/incoming"))[0].lignes[0];
  const p = await ok(v.surveillant, "POST", "permutations", line(of(3, "Réseaux"), of(4, "Programmation Java")));
  await ok(v.surveillant, "PATCH", `permutations/lignes/${incoming.id}/respond`, { statut: "ACCEPTEE" });
  await ok(v.collegue, "PATCH", `permutations/lignes/${p.lignes[0].id}/respond`, { statut: "ACCEPTEE" });
  await ok(v.responsable, "PATCH", `permutations/${p.id}/validate`, { validate: true });
  await refused(403, /planning a changé/, v.responsable, "PATCH", "permutations/4/validate", { validate: true });
  assert.equal((await ok(v.responsable, "PATCH", "permutations/4/validate", { validate: false, commentaireRefus: "Trop tard" })).statut, "REFUSEE");
  assert.equal((await ok(v.responsable, "GET", "responsable/dashboard")).conflitsAResoudre, 0);
});
await test("echange depuis le calendrier : l'accord suffit, les autres demandes s'annulent", async () => {
  const v = await team();
  const [mine, all] = [await ok(v.surveillant, "GET", "surveillances/my"), await ok(v.surveillant, "GET", "surveillances/all")];
  const java = all.find((s) => s.surveillant.id === 4 && s.module === "Programmation Java");
  const p = await ok(v.surveillant, "POST", "permutations/calendar", { sessionId: 2, surveillanceSourceId: slot(mine, "Bases de données").id, targetSlot: java });
  assert.equal(p.lignes.length, 2);
  await ok(v.collegue, "PATCH", `permutations/lignes/${p.lignes.find((l) => l.utilisateurCible.id === 4).id}/respond`, { statut: "ACCEPTEE" });
  const done = (await ok(v.surveillant, "GET", "permutations/my"))[0];
  assert.deepEqual([done.statut, done.lignes.map((l) => l.statutAcceptation).sort()], ["VALIDEE", ["ACCEPTEE", "REFUSEE"]]);
  assert.ok((await ok(v.surveillant, "GET", "surveillances/my")).some((s) => s.id === java.id));
});
await test("import : erreurs ligne par ligne, corrections, puis session creee", async () => {
  const p = await ok(t.responsable, "POST", "responsable/import/preview", { exemple: "erreurs", nomSession: "Essai" });
  assert.deepEqual([p.totalLignes, p.lignesErreurs, p.peutImporter], [10, 4, false]);
  assert.ok(["Date invalide", "La salle", "Conflit horaire", "Utilisateur non trouvé"].every((m) => p.erreurs.some((e) => e.message.startsWith(m))));
  await refused(400, /erreurs/, t.responsable, "POST", `responsable/import/confirm/${p.importId}`);
  assert.equal((await ok(t.responsable, "GET", `responsable/import/errors/${p.importId}/download`)).feuilles[0].lignes.length, 10);
  const rows = p.apercuSurveillances.map((s) => ({ nom: s.surveillantNom, prenom: s.surveillantPrenom, email: s.email, date: s.date, heureDebut: s.heureDebut, heureFin: s.heureFin, local: s.salle || "Amphi 1", module: s.module, filiere: s.filiere, semestre: s.semestre }));
  rows[1].date = rows[0].date;
  const fixed = await ok(t.responsable, "POST", `responsable/import/revalidate/${p.importId}`, { rows: rows.slice(0, 8) });
  assert.ok(fixed.peutImporter, JSON.stringify(fixed.erreurs));
  const done = await ok(t.responsable, "POST", `responsable/import/confirm/${p.importId}`);
  assert.equal(done.surveillancesSauvegardees, 8);
  await refused(400, /réimporter/, t.responsable, "POST", `responsable/import/confirm/${p.importId}`);
  assert.equal((await ok(t.responsable, "GET", "responsable/imports/history"))[0].statut, "VALIDE");
  const again = await ok(t.responsable, "POST", "responsable/import/preview", { exemple: "correct" });
  assert.ok(again.peutImporter, "une semaine plus tard");
  assert.equal((await ok(t.responsable, "POST", `responsable/import/revalidate/${again.importId}`, { rows: rows.slice(0, 8) })).lignesErreurs, 8, "deja dans le planning");
});
await test("import : colonnes a associer", async () => {
  const v = await team();
  const p = await ok(v.responsable, "POST", "responsable/import/preview", { exemple: "colonnes" });
  assert.ok(p.needsColumnMapping && p.columnSuggestions.SALLE === "LOCAL" && p.columnSuggestions.NOM === "NOM");
  assert.ok((await ok(v.responsable, "POST", "responsable/import/preview", { exemple: "colonnes", columnMappingJson: JSON.stringify(p.columnSuggestions) })).peutImporter);
  await refused(400, null, v.responsable, "POST", "responsable/import/preview", { exemple: "../x" });
});
await test("sessions : changements permis, verrou, suppression", async () => {
  const s = "responsable/sessions";
  await refused(400, null, t.responsable, "PATCH", `${s}/4/statut`, { statut: "ARCHIVEE" });
  await refused(403, null, t.responsable, "PATCH", `${s}/1/statut`, { statut: "ACTIVE" });
  await refused(403, null, t.responsable, "PUT", `${s}/3`, { nomSession: "x" });
  await refused(400, /avant/, t.responsable, "PUT", `${s}/4`, { dateDebut: "2030-02-01", dateFin: "2030-01-01" });
  await refused(400, null, t.responsable, "PUT", `${s}/4`, { dateDebut: "2030-02-31" });
  await ok(t.responsable, "PUT", `${s}/4`, { joursBlocage: 60 });
  assert.equal((await ok(t.responsable, "PATCH", `${s}/4/statut`, { statut: "ACTIVE" })).statut, "VERROUILLEE", "verrou automatique");
  await ok(t.responsable, "PATCH", `${s}/2/statut`, { statut: "VERROUILLEE" });
  const mine = await ok(t.surveillant, "GET", "permutations/incoming");
  await refused(403, /non active/, t.surveillant, "PATCH", `permutations/lignes/${mine[0].lignes[0].id}/respond`, { statut: "ACCEPTEE" });
  await refused(403, null, t.responsable, "DELETE", `${s}/2`);
  await ok(t.responsable, "PATCH", `${s}/2/statut`, { statut: "ACTIVE" });
  await ok(t.responsable, "DELETE", `${s}/2`);
  assert.ok(!(await ok(t.responsable, "GET", "surveillances/all")).some((x) => x.session.id === 2));
});
await test("exports : tableaux complets, chacun ses donnees", async () => {
  const v = await team();
  const mine = await ok(v.surveillant, "GET", "exports/my/surveillances?format=pdf");
  assert.deepEqual([mine.format, mine.feuilles[0].lignes.length], ["pdf", 6]);
  assert.equal((await ok(v.responsable, "GET", "exports/session/2/planning?groupBy=salle")).feuilles.length, 5);
  await refused(403, null, v.responsable, "GET", "exports/session/2/archive");
  assert.equal((await ok(v.responsable, "GET", "exports/session/1/archive")).feuilles.length, 2);
});
await test("admin : roles, journal ; un compte en attente n'entre plus", async () => {
  const v = await team();
  await refused(403, /propre rôle/, v.admin, "PUT", "admin/utilisateurs/1", { role: "SURVEILLANT" });
  await refused(400, null, v.admin, "PUT", "admin/utilisateurs/3", { role: "ROI" });
  await ok(v.admin, "PUT", "admin/utilisateurs/3", { role: "ATTENTE" });
  await refused(403, null, v.surveillant, "GET", "surveillances/my");
  assert.equal((await ok(v.surveillant, "GET", "public/me")).role, "attente");
  assert.match((await ok(v.admin, "GET", "admin/audit"))[0].description, /Yasmine Alaoui passe de SURVEILLANT à ATTENTE/);
});
await test("recherche, pages et espaces separes", async () => {
  const r = await ok(t.responsable, "GET", "surveillances/search?nom=ALA&sessionId=1&size=1");
  assert.deepEqual([r.totalElements, r.totalPages, r.content.length], [2, 2, 1]);
  const other = await team();
  assert.equal((await ok(other.responsable, "GET", "responsable/sessions")).length, 4);
  await refused(404, null, t.admin, "GET", "constructor");
  await refused(404, null, t.admin, "GET", "responsable/sessions/999");
});

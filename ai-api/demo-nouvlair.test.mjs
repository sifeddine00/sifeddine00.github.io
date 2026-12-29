// Essais de la demo NOUVLAIR sur un serveur LOCAL :  node ai-api/demo-nouvlair.test.mjs http://localhost:8790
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
const space = crypto.randomUUID();
const [eleve, prof, admin, autre, client] = await Promise.all([login("etudiant", space), login("prof", space), login("admin", space), login("prof", crypto.randomUUID()), login("client", space)]);
const go = (token, method, path, body) => send(token, method, `/nouvlair/${path}`, body);
const ok = async (...args) => { const [status, body] = await go(...args); assert.ok(status < 300, `${args[1]} ${args[2]} ${status} ${JSON.stringify(body)}`); return body; };
const refused = async (status, ...args) => assert.equal((await go(...args))[0], status, `${args[1]} ${args[2]}`);
// joue un exercice ; solve(question) donne les textes choisis
const play = async (exercice_id, solve) => {
  const t = await ok(eleve, "POST", "tentatives", { exercice_id });
  const seen = [];
  for (const q of t.questions) {
    const texts = solve(q);
    if (texts) seen.push(await ok(eleve, "POST", `tentatives/${t.id}/reponses`, { question_id: q.id, choix: texts.map((x) => q.items.find((i) => i.text === x).id) }));
  }
  return { t, seen, end: await ok(eleve, "POST", `tentatives/${t.id}/terminer`) };
};

await test("sans jeton ou avec un compte de l'autre demo : refuse", async () => {
  await refused(401, null, "GET", "filieres");
  await refused(403, client, "GET", "filieres");
});
await test("chaque role ne change que ce qui est a lui", async () => {
  for (const p of ["questions", "exercices", "reponse-questions", "Groupes"]) await refused(403, eleve, "GET", p);
  await refused(403, eleve, "POST", "filieres", { nom: "x" });
  await refused(403, prof, "POST", "filieres", { nom: "x" });
  await refused(403, admin, "POST", "Groupes", { nom_Groupe: "x", filiere_id: 1 });
  await refused(403, prof, "POST", "tentatives", { exercice_id: 1 });
  for (const p of ["constructor", "tentatives/1/x", "filieres/1/2"]) await refused(404, eleve, "POST", p, {});
});
await test("l'exercice arrive sans les bonnes reponses", async () => {
  const t = await ok(eleve, "POST", "tentatives", { exercice_id: 1 });
  assert.equal(t.questions.length, 3);
  assert.deepEqual(Object.keys(t.questions[0].items[0]), ["id", "text"]);
  assert.deepEqual(t.questions[0].items.map((i) => i.id), [1, 2, 3]);
  assert.ok(!JSON.stringify(t).includes("HyperText"), "explication visible trop tot");
  assert.ok(!JSON.stringify(await ok(eleve, "GET", "competences/3")).includes("est_correct"));
});
const HTML = { "Qu'est-ce que HTML ?": ["Un langage de balisage"], "Quelle balise HTML est utilisée pour créer un lien hypertexte ?": ["<a>"], "Quelle balise crée une liste à puces ?": ["<ul>"] };
await test("QCM : note, une seule reponse par question, temps ecoule = zero", async () => {
  const good = await play(1, (q) => HTML[q.title]);
  assert.equal(good.end.score, 100);
  await refused(409, eleve, "POST", `tentatives/${good.t.id}/reponses`, { question_id: good.t.questions[0].id, choix: [1] });
  const mixed = await play(1, (q) => (q.title === "Qu'est-ce que HTML ?" ? ["Un navigateur web"] : q.title.includes("puces") ? [] : HTML[q.title]));
  assert.equal(mixed.end.score, 33);
  assert.deepEqual(mixed.seen[0].solution, ["Un langage de balisage"]);
  assert.equal((await ok(eleve, "POST", `tentatives/${mixed.t.id}/terminer`)).score, 33);
  assert.equal((await play(1, () => null)).end.score, 0);
});
await test("mise en ordre : juste, faux, incomplet", async () => {
  const order = ["const", "[count, setCount]", "=", "useState", "(0);"];
  assert.equal((await play(5, () => order)).end.score, 100);
  const wrong = await play(5, () => ["=", ...order.filter((x) => x !== "=")]);
  assert.equal(wrong.end.score, 0);
  assert.deepEqual(wrong.seen[0].statuts, [false, false, false, true, true]);
  assert.equal((await play(5, () => order.slice(0, 3))).end.score, 0);
});
await test("historique : meilleur score, moyenne, filtres", async () => {
  const all = await ok(eleve, "GET", "tentatives");
  const html = all.find((x) => x.exercice_id === 1);
  assert.deepEqual([html.score, html.average_score, html.attempt_count], [100, 44, 3]);
  assert.deepEqual((await ok(eleve, "GET", "tentatives/exercice/1")).stats, { total_attempts: 3, best_score: 100, average_score: 44 });
  assert.deepEqual((await ok(eleve, "GET", "tentatives/competence/3")).map((x) => x.exercice_id), [1]);
  assert.equal((await ok(eleve, "GET", "tentatives/module/3")).length, 2);
  assert.equal((await ok(eleve, "GET", "tentatives/module/1")).length, 0);
});
await test("le professeur ajoute une question, l'eleve la voit", async () => {
  const q = await ok(prof, "POST", "questions", { enonce: "2 + 2 ?", type: "QCM", duree_max: "00:01:00", score_max: "1", feedback: "4", competence_id: "3" });
  for (const [contenu, est_correct] of [["3", false], ["4", true]]) await ok(prof, "POST", "reponse-questions", { question_id: q.id, contenu, est_correct });
  const e = await ok(prof, "POST", "exercices", { titre: "Calcul", type: "QCM", competence_id: 3, question_ids: [q.id, 9] });
  const listed = (await ok(eleve, "GET", "competences/3/exercices")).find((x) => x.id === e.id);
  assert.equal(listed.questions_count, 1, "la question de mise en ordre ne va pas dans un QCM");
  assert.equal((await play(e.id, () => ["4"])).end.score, 100);
  await ok(prof, "DELETE", `questions/${q.id}`);
  assert.equal((await ok(eleve, "GET", "competences/3/exercices")).find((x) => x.id === e.id).questions_count, 0);
  await refused(422, eleve, "POST", "tentatives", { exercice_id: e.id });
});
await test("champs refuses", async () => {
  await refused(422, admin, "POST", "filieres", { nom: "  " });
  await refused(422, admin, "POST", "filieres", { nom: "x".repeat(501) });
  await refused(422, admin, "PUT", "filieres/1", { nom: "" });
  await refused(422, admin, "POST", "modules", { nom: "x", filiere_id: 99 });
  await refused(422, prof, "POST", "exercices", { titre: "x", type: "QCM", competence_id: 1, question_ids: [999] });
  await refused(422, prof, "POST", "exercices", { titre: "x", type: "QCM", competence_id: 1, question_ids: [] });
  await refused(422, prof, "POST", "questions", { enonce: "x", type: "autre", duree_max: "00:01:00", score_max: 1, competence_id: 1 });
  await refused(404, admin, "PUT", "filieres/99", { nom: "x" });
});
await test("supprimer une filiere supprime ce qui en depend", async () => {
  await ok(admin, "PUT", "filieres/2", { nom: "IA" });
  assert.equal((await ok(prof, "GET", "Groupes"))[1].nom_Filiere, "IA");
  await ok(admin, "DELETE", "filieres/1");
  assert.equal((await ok(admin, "GET", "modules")).length, 6);
  assert.deepEqual([(await ok(admin, "GET", "competences")).length, (await ok(prof, "GET", "exercices")).length, (await ok(prof, "GET", "reponse-questions")).length], [0, 0, 0]);
  assert.ok((await ok(eleve, "GET", "tentatives")).length > 0, "l'historique reste");
});
await test("un autre visiteur garde son propre catalogue", async () => {
  assert.equal((await ok(autre, "GET", "filieres")).length, 4);
});
await test("deux ecritures en meme temps : aucune perdue", async () => {
  const before = (await ok(autre, "GET", "Groupes")).length;
  const sent = await Promise.all(["a", "b", "c"].map((n) => go(autre, "POST", "Groupes", { nom_Groupe: n, filiere_id: 1 })));
  assert.equal((await ok(autre, "GET", "Groupes")).length, before + sent.filter(([s]) => s === 201).length);
});

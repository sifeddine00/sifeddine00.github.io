// Essais de la demo des ordonnances sur un serveur LOCAL :  node ai-api/demo-ordo.test.mjs http://localhost:8790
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
const login = async (who = "medecin") => (await send(null, "POST", "/auth/login/", { email: `${who}@demo.test`, password: "demo-1234", space: crypto.randomUUID() }))[1].access;
const go = (token, method, path, body) => send(token, method, `/ordo/api/${path}`, body);
const ok = async (...args) => { const [status, body] = await go(...args); assert.ok(status < 300, `${args[1]} ${args[2]} ${status} ${JSON.stringify(body)}`); return body; };
const refused = async (status, ...args) => { const [s, body] = await go(...args); assert.equal(s, status, `${args[1]} ${args[2]} ${s} ${JSON.stringify(body)}`); return body; };
const t = await login();
const someone = (x = {}) => ({ nom: "Test", prenom: "Ali", téléphone: "06 00 00 00 09", adresse: "Casablanca", email: "ali@example.com", date_naissance: "1990-01-31", genre: "Homme", profession: "Peintre", status_familiale: "Célibataire", groupe_sanguin: "O+", allergies: "", note: "", ...x });
const sheet = (x = {}) => ({ patient_id: "DOSS-1003", date_visite: "2026-01-15", diagnostic: "Grippe", medicaments: [{ medicament_id: 4, quantite_id: 1, posologie_id: 4 }], ...x });

await test("sans jeton ou avec un autre compte : refus", async () => {
  await refused(401, null, "GET", "patients");
  await refused(403, await login("client"), "GET", "patients");
});
await test("patient : ajouter, modifier, erreurs par champ", async () => {
  await ok(t, "POST", "add-patient", someone());
  const mine = (await ok(t, "GET", "patients")).at(-1);
  assert.equal(mine["téléphone"], "06 00 00 00 09");
  assert.ok((await refused(422, t, "POST", "add-patient", someone())).errors.email); // e-mail deja pris
  assert.deepEqual(Object.keys((await refused(422, t, "POST", "add-patient", someone({ nom: " ", email: "x", date_naissance: "2020-02-31" }))).errors).sort(), ["date_naissance", "email", "nom"]);
  await ok(t, "PUT", `patients/${mine.num_dossier}`, { ...mine, profession: "Menuisier" }); // garde son propre e-mail
  assert.equal((await ok(t, "GET", `patients/${mine.num_dossier}`)).profession, "Menuisier");
  await refused(404, t, "GET", "patients/DOSS-0");
});
await test("ordonnance : creer, relire, modifier, supprimer", async () => {
  await ok(t, "POST", "ordonnances", sheet());
  const [o] = await ok(t, "GET", "patients/DOSS-1003/ordonnances");
  assert.equal(o.diagnostic, "Grippe");
  await ok(t, "PUT", `ordonnances/${o.id}`, sheet({ medicaments: [...sheet().medicaments, { medicament_id: 10, quantite_id: 1, posologie_id: 9 }] }));
  const seen = await ok(t, "GET", `ordonnances/${o.id}`);
  assert.deepEqual(seen.medicaments.map((l) => l.medicament.nom_commercial), ["Doliprane", "Smecta"]);
  assert.equal(seen.patient.nom, "Berrada");
  await ok(t, "DELETE", `ordonnances/${o.id}`);
  assert.equal((await ok(t, "GET", "patients/DOSS-1003/ordonnances")).length, 0);
});
await test("ordonnance : rien d'enregistre si une ligne est fausse", async () => {
  for (const x of [{ medicaments: [] }, { medicaments: [null] }, { medicaments: [{ medicament_id: 999, quantite_id: 1, posologie_id: 1 }] }, { patient_id: "DOSS-0" }, { date_visite: "hier" }]) await refused(422, t, "POST", "ordonnances", sheet(x));
  assert.equal((await ok(t, "GET", "patients/DOSS-1003/ordonnances")).length, 0);
});
await test("medicaments, quantites, posologies", async () => {
  const { data } = await ok(t, "POST", "medicaments", { nom_commercial: "Aaa", nom_dci: "Bbb", forme: "Sirop", dosage: "" });
  assert.equal((await ok(t, "GET", "medicaments"))[0].id, data.id); // tri par nom
  assert.equal((await ok(t, "PUT", `medicaments/${data.id}`, { ...data, forme: "Gel" })).data.forme, "Gel");
  await ok(t, "DELETE", `medicaments/${data.id}`);
  assert.equal((await ok(t, "POST", "quantites", { valeur: "4", unite: "BTES" })).valeur, 4);
  await refused(422, t, "POST", "quantites", { valeur: "deux", unite: "BTES" });
  await ok(t, "POST", "posologies", { frequence: "1 CP", moment_prise: "A MIDI" });
});
await test("suppressions en cascade", async () => {
  await ok(t, "DELETE", "medicaments/12");
  assert.equal((await ok(t, "GET", "ordonnances/2")).medicaments.length, 1);
  await ok(t, "DELETE", "patients/DOSS-1002");
  await refused(404, t, "GET", "ordonnances/2");
});
await test("chaque visiteur a son espace", async () => {
  assert.equal((await ok(await login(), "GET", "patients")).length, 5);
});

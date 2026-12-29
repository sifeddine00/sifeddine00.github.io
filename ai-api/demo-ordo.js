// Demo en ligne de la plateforme d'ordonnances : memes adresses que l'API Laravel d'origine, sous /demo/ordo/api.
// Medecin et patients inventes. Les dates partent du jour de la visite.
import { byId, inSpace, refuse } from "./demo-nouvlair.js";

export const TABLE = "CREATE TABLE IF NOT EXISTS demo_ordo (space TEXT PRIMARY KEY, at INTEGER NOT NULL, rev INTEGER NOT NULL, data TEXT NOT NULL)";
const NOT_FOUND = refuse("Élément introuvable", 404);
const MEDECIN = {
  id: 1, nom: "EXEMPLE", prenom: "Salma", username: "demo", specialite: "Médecine générale", email: "medecin@demo.test", telephone: "05 00 00 00 00", adresse: "12, rue de l'Exemple, Casablanca",
  nom_ar: "مثال", prenom_ar: "سلمى", specialite_ar: "الطب العام", adresse_ar: "12، زنقة المثال، الدار البيضاء",
};
const PATIENT = ["nom", "prenom", "téléphone", "adresse", "email", "date_naissance", "genre", "profession", "status_familiale", "groupe_sanguin"];
const FREE = ["allergies", "note"];

const rows = (names, list) => list.map((r, i) => ({ id: i + 1, ...Object.fromEntries(names.map((n, j) => [n, r[j]])) }));
const day = (ago) => new Date(Date.now() - ago * 864e5).toISOString().slice(0, 10);
const line = (medicament_id, quantite_id, posologie_id) => ({ medicament_id, quantite_id, posologie_id });

function seed() {
  const patients = [
    ["Alami", "Nadia", "06 00 00 00 01", "Maârif, Casablanca", "nadia@example.com", "1988-04-12", "Femme", "Enseignante", "Marié", "A+", "Pénicilline", ""],
    ["Tahiri", "Omar", "06 00 00 00 02", "Ain Sebaâ, Casablanca", "omar@example.com", "1961-11-03", "Homme", "Retraité", "Marié", "O+", "", "Diabète de type 2, suivi tous les trois mois."],
    ["Berrada", "Hiba", "06 00 00 00 03", "Sidi Maârouf, Casablanca", "hiba@example.com", "2001-07-25", "Femme", "Étudiante", "Célibataire", "B+", "", ""],
    ["Mansouri", "Youssef", "06 00 00 00 04", "Hay Hassani, Casablanca", "youssef@example.com", "1979-02-08", "Homme", "Chauffeur", "Marié", "O-", "Aspirine", "Douleurs de dos au travail."],
    ["Chraibi", "Lina", "06 00 00 00 05", "Bourgogne, Casablanca", "lina@example.com", "1994-09-17", "Femme", "Architecte", "Célibataire", "AB+", "", ""],
  ].map((r, i) => ({ num_dossier: `DOSS-100${i + 1}`, medecin_id: 1, ...Object.fromEntries([...PATIENT, ...FREE].map((n, j) => [n, r[j]])) }));
  return {
    next: 2000,
    patients,
    medicaments: rows(["nom_commercial", "nom_dci", "forme", "dosage"], [
      ["Amlor", "Amlodipine", "Gélule", "5 mg"], ["Biafine", "Trolamine", "Émulsion", "0,67 %"], ["Clarityne", "Loratadine", "Comprimé", "10 mg"],
      ["Doliprane", "Paracétamol", "Comprimé", "500 mg"], ["Doliprane", "Paracétamol", "Comprimé", "1000 mg"], ["Efferalgan", "Paracétamol", "Comprimé effervescent", "500 mg"],
      ["Glucophage", "Metformine", "Comprimé", "850 mg"], ["Inexium", "Ésoméprazole", "Comprimé", "20 mg"], ["Mopral", "Oméprazole", "Gélule", "20 mg"],
      ["Smecta", "Diosmectite", "Sachet", "3 g"], ["Spasfon", "Phloroglucinol", "Comprimé", "80 mg"], ["Tahor", "Atorvastatine", "Comprimé", "10 mg"],
      ["Ventoline", "Salbutamol", "Aérosol", "100 µg"], ["Voltarène", "Diclofénac", "Gel", "1 %"], ["Zyrtec", "Cétirizine", "Comprimé", "10 mg"],
    ]),
    quantites: rows(["valeur", "unite"], [[1, "BTE"], [2, "BTES"], [3, "BTES"], [1, "FLC"], [2, "FLC"], [1, "TUBE"], [2, "TUBE"], [3, "QSP J"], [5, "QSP J"], [7, "QSP J"]]),
    posologies: rows(["frequence", "moment_prise"], [
      ["1 CP", "LE MATIN"], ["1 CP", "LE SOIR"], ["1 CP X 2/J", ""], ["1 CP X 3/J", ""], ["1 GEL", "LE MATIN"], ["1 GEL", "LE SOIR"],
      ["1 GEL X 2/J", ""], ["1 SC X 2/J", ""], ["1 SC X 3/J", ""], ["1 APPLICATION X 2/J", ""],
    ]),
    ordonnances: [
      { id: 1, patient_id: "DOSS-1002", medecin_id: 1, date_visite: day(96), diagnostic: "Diabète de type 2, contrôle", details: [line(7, 3, 3)] },
      { id: 2, patient_id: "DOSS-1002", medecin_id: 1, date_visite: day(5), diagnostic: "Diabète de type 2, renouvellement", details: [line(7, 3, 3), line(12, 1, 2)] },
      { id: 3, patient_id: "DOSS-1001", medecin_id: 1, date_visite: day(12), diagnostic: "Rhinite allergique", details: [line(15, 1, 2)] },
      { id: 4, patient_id: "DOSS-1004", medecin_id: 1, date_visite: day(2), diagnostic: "Lombalgie", details: [line(5, 1, 4), line(14, 6, 10)] },
    ],
  };
}

const invalid = (errors) => [{ message: "Les données ne sont pas valides.", errors }, 422];
const isDate = (v) => /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
// Champs propres dans out, et la liste des erreurs au format de Laravel
function read(body, required, free = []) {
  const [out, errors] = [{}, {}];
  for (const name of [...required, ...free]) {
    const v = body[name] ?? "";
    out[name] = typeof v === "string" || typeof v === "number" ? String(v).trim() : null;
    if (out[name] === null || out[name].length > 500) errors[name] = ["Ce champ n'est pas valide."];
    else if (!out[name] && required.includes(name)) errors[name] = ["Ce champ est obligatoire."];
  }
  return [out, errors];
}
const bad = (errors) => Object.keys(errors).length > 0;

function readPatient(d, body, self) {
  const [out, errors] = read(body, PATIENT, FREE);
  if (!errors.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) errors.email = ["Cette adresse e-mail n'est pas valide."];
  else if (d.patients.some((p) => p !== self && p.email === out.email)) errors.email = ["Un patient a déjà cette adresse e-mail."];
  if (!errors.date_naissance && !isDate(out.date_naissance)) errors.date_naissance = ["Cette date n'est pas valide."];
  return [out, errors];
}

function readOrdonnance(d, body) {
  const [out, errors] = read(body, ["date_visite"], ["diagnostic"]);
  if (!errors.date_visite && !isDate(out.date_visite)) errors.date_visite = ["Cette date n'est pas valide."];
  const list = body.medicaments;
  if (!Array.isArray(list) || !list.length || list.length > 30 || !list.every((l) => l && byId(d.medicaments, l.medicament_id) && byId(d.quantites, l.quantite_id) && byId(d.posologies, l.posologie_id))) errors.medicaments = ["La liste des médicaments n'est pas valide."];
  else out.details = list.map((l) => line(Number(l.medicament_id), Number(l.quantite_id), Number(l.posologie_id)));
  return [out, errors];
}

function full(d, { details, ...o }) {
  const lines = details.map((l) => ({ ...l, medicament: byId(d.medicaments, l.medicament_id), quantite: byId(d.quantites, l.quantite_id), posologie: byId(d.posologies, l.posologie_id) }));
  return { ...o, medecin: MEDECIN, patient: d.patients.find((p) => p.num_dossier === o.patient_id), medicaments: lines, details: lines };
}

function patientsRoute(d, method, num, sub, body) {
  if (!num) return method === "GET" ? [d.patients] : NOT_FOUND;
  const patient = d.patients.find((p) => p.num_dossier === num);
  if (!patient) return refuse("Patient non trouvé", 404);
  if (method === "GET") return sub === "ordonnances" ? [d.ordonnances.filter((o) => o.patient_id === num).map((o) => full(d, o))] : [patient];
  if (method === "PUT") {
    const [out, errors] = readPatient(d, body, patient);
    if (bad(errors)) return invalid(errors);
    Object.assign(patient, out);
    return [{ message: "Patient mis à jour avec succès !" }];
  }
  if (method !== "DELETE") return NOT_FOUND;
  d.patients = d.patients.filter((p) => p !== patient);
  d.ordonnances = d.ordonnances.filter((o) => o.patient_id !== num);
  return [{ message: "Patient supprimé avec succès !" }];
}

function medicamentsRoute(d, method, id, body) {
  if (method === "GET" && !id) return [d.medicaments.toSorted((a, b) => a.nom_commercial.localeCompare(b.nom_commercial, "fr"))];
  const med = id && byId(d.medicaments, id);
  if (id && !med) return refuse("Médicament non trouvé", 404);
  if (method === "GET") return [med];
  if (method === "DELETE" && med) {
    d.medicaments = d.medicaments.filter((m) => m !== med);
    for (const o of d.ordonnances) o.details = o.details.filter((l) => l.medicament_id !== med.id); // comme la cascade d'origine
    return [{ message: "Médicament supprimé avec succès" }];
  }
  if (method !== (med ? "PUT" : "POST")) return NOT_FOUND;
  const [out, errors] = read(body, ["nom_commercial", "nom_dci", "forme"], ["dosage"]);
  if (bad(errors)) return invalid(errors);
  if (med) return [{ message: "Médicament mis à jour avec succès", data: Object.assign(med, out) }];
  const data = { id: d.next++, ...out };
  d.medicaments.push(data);
  return [{ message: "Médicament ajouté avec succès", data }, 201];
}

function ordonnancesRoute(d, method, id, body) {
  const ordo = id && byId(d.ordonnances, id);
  if (id && !ordo) return refuse("Ordonnance non trouvée", 404);
  if (method === "GET" && ordo) return [full(d, ordo)];
  if (method === "DELETE" && ordo) {
    d.ordonnances = d.ordonnances.filter((o) => o !== ordo);
    return [{ message: "Ordonnance supprimée avec succès." }];
  }
  if (method !== (ordo ? "PUT" : "POST")) return NOT_FOUND;
  const [out, errors] = readOrdonnance(d, body);
  if (!ordo && !d.patients.some((p) => p.num_dossier === body.patient_id)) errors.patient_id = ["Ce patient n'existe pas."];
  if (bad(errors)) return invalid(errors);
  if (ordo) Object.assign(ordo, out);
  else d.ordonnances.push({ id: d.next++, patient_id: body.patient_id, medecin_id: 1, ...out });
  return [{ message: ordo ? "Ordonnance mise à jour avec succès." : "Ordonnance enregistrée avec succès." }, ordo ? 200 : 201];
}

// quantites et posologies : lire la liste, ajouter une ligne
function listRoute(d, table, method, body) {
  if (method === "GET") return [d[table]];
  if (method !== "POST") return NOT_FOUND;
  const [out, errors] = read(body, table === "quantites" ? ["valeur", "unite"] : ["frequence", "moment_prise"]);
  if (table === "quantites" && !errors.valeur) {
    out.valeur = Number(out.valeur);
    if (!Number.isInteger(out.valeur) || out.valeur < 1 || out.valeur > 1000) errors.valeur = ["La valeur doit être un nombre entier."];
  }
  if (bad(errors)) return invalid(errors);
  const item = { id: d.next++, ...out };
  d[table].push(item);
  return [item, 201];
}

function route(d, method, path, body) {
  const [area, id, sub] = path.split("/");
  if (path === "medecin" && method === "GET") return [MEDECIN];
  if (path === "add-patient" && method === "POST") {
    const [out, errors] = readPatient(d, body);
    if (bad(errors)) return invalid(errors);
    d.patients.push({ num_dossier: `DOSS-${d.next++}`, medecin_id: 1, ...out });
    return [{ message: "Patient ajouté avec succès" }, 201];
  }
  if (area === "patients") return patientsRoute(d, method, id, sub, body);
  if (area === "medicaments") return medicamentsRoute(d, method, id, body);
  if (area === "ordonnances") return ordonnancesRoute(d, method, id, body);
  if (path === "quantites" || path === "posologies") return listRoute(d, path, method, body);
  return NOT_FOUND;
}

// Renvoie [corps, statut]
export async function handleOrdo(env, user, since, method, path, body) {
  if (user.role !== "medecin") return refuse("Accès refusé", 403);
  return inSpace(env, "demo_ordo", seed, user, since, method, (d) => route(d, method, path, body));
}

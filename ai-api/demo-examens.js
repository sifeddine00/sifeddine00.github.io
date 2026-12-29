// Demo en ligne de la plateforme de surveillance d'examens : memes adresses que l'API Spring Boot d'origine, sous /demo/examens/api.
// Personnes, salles et dates sont inventees. Les dates partent du jour de la visite, pour que la session active le reste.
import { byId, inSpace, refuse } from "./demo-nouvlair.js";

export const TABLE = "CREATE TABLE IF NOT EXISTS demo_examens (space TEXT PRIMARY KEY, at INTEGER NOT NULL, rev INTEGER NOT NULL, data TEXT NOT NULL)";
const NOT_FOUND = refuse("Élément introuvable", 404);
const DENIED = refuse("Accès refusé", 403);
const no = (message, status = 403) => { throw Object.assign(new Error(message), { status }); };
const need = (item, message) => item || no(message, 400);

const ACCOUNTS = { admin: 1, responsable: 2, surveillant: 3, collegue: 4 };
const ROLES = ["ADMIN", "RESPONSABLE", "SURVEILLANT", "ATTENTE"];
const TYPES = ["NORMAL", "RATTRAPAGE", "EXCEPTIONNELLE"];
const MOVES = { PREPARATION: ["ACTIVE"], ACTIVE: ["PREPARATION", "VERROUILLEE"], VERROUILLEE: ["ACTIVE"], ARCHIVEE: [] };

const now = () => new Date().toISOString();
const today = () => new Date().toLocaleDateString("sv", { timeZone: "Africa/Casablanca" });
const shift = (date, days) => new Date(Date.parse(date) + days * 864e5).toISOString().slice(0, 10);
// n jours d'examen a partir d'aujourd'hui + start, sans les dimanches
const examDays = (start, n) => {
  const days = [];
  for (let i = start; days.length < n; i++) { const d = shift(today(), i); if (new Date(d).getUTCDay()) days.push(d); }
  return days;
};
const SLOTS = { A: ["08:30", "10:30"], B: ["11:00", "13:00"], C: ["14:30", "16:30"] };

function seed() {
  const users = [
    ["Benali", "Samir", "ADMIN"], ["Haddad", "Leila", "RESPONSABLE"], ["Alaoui", "Yasmine", "SURVEILLANT"], ["Bennis", "Karim", "SURVEILLANT"],
    ["Tazi", "Omar", "SURVEILLANT"], ["Idrissi", "Salma", "SURVEILLANT"], ["Fassi", "Hicham", "SURVEILLANT"], ["Chraibi", "Imane", "SURVEILLANT"],
    ["Lahlou", "Rachid", "SURVEILLANT"], ["Mansouri", "Sofia", "SURVEILLANT"], ["Berrada", "Adil", "ATTENTE"],
  ].map(([nom, prenom, role], i) => ({ id: i + 1, nom, prenom, emailInstitutionnel: `${prenom}.${nom}@universite.example`.toLowerCase(), role }));
  const days = { 1: examDays(-60, 4), 2: examDays(9, 7), 3: examDays(2, 3), 4: examDays(35, 4) };
  const sessions = [
    ["Session normale, semestre 1", "ARCHIVEE", "NORMAL"], ["Session normale, semestre 2", "ACTIVE", "NORMAL"],
    ["Session de rattrapage", "VERROUILLEE", "RATTRAPAGE"], ["Session exceptionnelle", "PREPARATION", "EXCEPTIONNELLE"],
  ].map(([nomSession, statut, typeSession], i) => ({ id: i + 1, nomSession, dateDebut: days[i + 1][0], dateFin: days[i + 1].at(-1), statut, typeSession, joursBlocage: 3, responsable: 2 }));
  const EXAMS = {
    1: "3 0 A Algorithmique|3 2 B Statistiques|4 0 A Analyse 1|4 3 C Réseaux|5 1 B Algorithmique|6 1 C Algèbre|7 2 A Statistiques|8 3 B Réseaux|9 0 C Analyse 1|10 2 C Algèbre",
    2: "3 0 A Algorithmique avancée|3 2 C Bases de données|3 4 B Réseaux|4 1 B Statistiques|4 3 A Programmation Java|4 5 C Algèbre 2|5 2 C Analyse 2|5 5 A Systèmes d'exploitation|6 3 C Bases de données|6 0 B Algèbre 2|7 5 B Programmation Java|7 1 A Statistiques|8 3 A Programmation Java|8 6 C Réseaux|9 0 A Algorithmique avancée|9 4 B Réseaux|10 2 C Analyse 2|10 6 A Systèmes d'exploitation",
    3: "3 1 A Bases de données|5 0 B Statistiques|6 0 A Algorithmique avancée|7 2 C Réseaux|8 1 B Analyse 2|9 2 A Algèbre 2",
    4: "4 0 A Programmation Java|5 1 B Réseaux|8 2 A Statistiques|10 3 C Bases de données",
  };
  const ROOMS = ["Amphi 1", "Salle A12", "Salle B04", "Salle C21", "Amphi 2"];
  const surveillances = Object.entries(EXAMS).flatMap(([session, list]) => list.split("|").map((line) => {
    const [, surveillant, day, slot, module] = line.match(/^(\d+) (\d) (\w) (.+)$/);
    const [heureDebut, heureFin] = SLOTS[slot];
    return { session: Number(session), surveillant: Number(surveillant), dateSurveillance: days[session][day], heureDebut, heureFin, module, filiere: /Ana|Alg.bre|Stat/.test(module) ? "Mathématiques" : "Informatique", semestre: session === "1" ? "S1" : "S2", statut: session === "1" ? "EFFECTUEE" : "PLANIFIEE" };
  })).map((s, i) => ({ id: i + 1, ...s, salle: ROOMS[i % ROOMS.length], email: users[s.surveillant - 1].emailInstitutionnel }));
  const ago = (hours) => new Date(Date.now() - hours * 3600e3).toISOString();
  const swap = (id, session, from, to, statut, hours, answer, extra) => ({
    id, session, initiateur: surveillances[from - 1].surveillant, type: "SIMPLE", statut, commentaireRefus: null, dateCreation: ago(hours), dateValidation: null, responsableValidation: null, ...extra,
    lignes: [{ id: 500 + id, surveillanceSource: from, surveillanceCible: to, utilisateurSource: surveillances[from - 1].surveillant, utilisateurCible: surveillances[to - 1].surveillant, statutAcceptation: answer, dateAcceptation: answer === "EN_ATTENTE" ? null : ago(hours - 2), commentaire: null }],
  });
  const d = {
    next: 1000, users, sessions, surveillances, notifications: [], audit: [], imports: [], brouillon: null,
    permutations: [
      swap(1, 1, 6, 7, "REFUSEE", 1500, "REFUSEE"),
      swap(2, 1, 10, 9, "VALIDEE", 1490, "ACCEPTEE", { dateValidation: ago(1480), responsableValidation: 2 }),
      swap(3, 2, 19, 22, "ACCEPTEE", 26, "ACCEPTEE"),
      swap(4, 2, 14, 13, "EN_ATTENTE", 5, "EN_ATTENTE"),
    ],
  };
  log(d, "SESSION_CREATION", `Session "${sessions[1].nomSession}" créée par Leila Haddad`, users[1], ago(200));
  log(d, "SESSION_STATUT", `Session "${sessions[1].nomSession}" passe de PREPARATION à ACTIVE par Leila Haddad`, users[1], ago(190));
  log(d, "SESSION_VERROUILLEE_AUTO", `Session "${sessions[2].nomSession}" automatiquement verrouillée`, null, ago(30));
  log(d, "PERMUTATION_CREATION", "Permutation créée par Salma Idrissi avec Hicham Fassi", users[5], ago(26));
  log(d, "PERMUTATION_CREATION", "Permutation créée par Karim Bennis avec Yasmine Alaoui", users[3], ago(5));
  notify(d, [2], "PERMUTATION_ATTENTE_VALIDATION", "Permutation à valider", "La permutation initiée par Salma Idrissi avec Hicham Fassi est prête à être validée.");
  notify(d, [3], "PERMUTATION_NOUVELLE", "Nouvelle demande de permutation", "Karim Bennis vous a envoyé une demande de permutation pour Statistiques.");
  return d;
}

const nom = (u) => `${u.prenom} ${u.nom}`;
const ids = (d, role) => d.users.filter((u) => u.role === role).map((u) => u.id);
function log(d, action, description, user, at = now()) {
  d.audit = [{ id: d.next++, action, description, utilisateur: user?.id ?? null, dateAction: at, adresseIp: null }, ...d.audit].slice(0, 150);
}
function notify(d, to, typeNotification, titre, message) {
  const at = now();
  d.notifications = [...[...new Set(to)].map((utilisateur) => ({ id: d.next++, utilisateur, typeNotification, canal: "INTERNE", titre, message, lu: false, dateEnvoi: at })), ...d.notifications].slice(0, 150);
}

// --- ce que l'API renvoie : les identifiants deviennent des objets ---
const outSession = (d, id) => { const { responsable, ...s } = byId(d.sessions, id); return s; };
const out = (d, id) => { const s = byId(d.surveillances, id); return s ? { ...s, session: outSession(d, s.session), surveillant: byId(d.users, s.surveillant) } : null; };
const outSwap = (d, { lignes, ...p }) => ({ ...p, session: outSession(d, p.session), initiateur: byId(d.users, p.initiateur), responsableValidation: byId(d.users, p.responsableValidation) ?? null });
const outLine = (d, l) => ({ ...l, surveillanceSource: out(d, l.surveillanceSource), surveillanceCible: out(d, l.surveillanceCible), utilisateurSource: byId(d.users, l.utilisateurSource), utilisateurCible: byId(d.users, l.utilisateurCible) });
const outFull = (d, p) => ({ ...outSwap(d, p), lignes: p.lignes.map((l) => outLine(d, l)) });
const newest = (key) => (a, b) => (a[key] < b[key] ? 1 : -1);
const early = (a, b) => (a.dateSurveillance + a.heureDebut).localeCompare(b.dateSurveillance + b.heureDebut);
const swapsOf = (d, me) => d.permutations.filter((p) => p.initiateur === me || p.lignes.some((l) => l.utilisateurCible === me || l.utilisateurSource === me));
const overlap = (a, b) => a.dateSurveillance === b.dateSurveillance && a.heureDebut < b.heureFin && a.heureFin > b.heureDebut;
const countBy = (list, key) => Object.entries(Object.groupBy(list, key)).map(([k, v]) => [k, v.length]).sort((a, b) => b[1] - a[1]);

// --- permutations ---
// la personne peut-elle prendre ce creneau, une fois le sien (given) rendu ?
function free(d, person, slot, given, where = "") {
  if (slot.dateSurveillance < today()) no(`Impossible d'échanger un créneau d'examen déjà passé : ${slot.module}`);
  if (d.surveillances.some((s) => s.surveillant === person && s.id !== slot.id && s.id !== given && overlap(s, slot))) no(`Conflit horaire : ${nom(byId(d.users, person))} surveille déjà un examen à cette date et à cette heure${where}`);
}
const checkLine = (d, l) => {
  const [from, to] = [byId(d.surveillances, l.surveillanceSource), byId(d.surveillances, l.surveillanceCible)];
  // depuis la demande, une autre permutation a pu deplacer un des deux creneaux
  if (from.surveillant !== l.utilisateurSource || (to && to.surveillant !== l.utilisateurCible)) no("Le planning a changé depuis cette demande : un des créneaux a déjà été échangé");
  free(d, l.utilisateurCible, from, to?.id);
  if (to) free(d, l.utilisateurSource, to, from.id);
};
const activeSession = (d, id, message) => {
  const s = need(byId(d.sessions, id), "Session non trouvée");
  if (s.statut !== "ACTIVE") no(message);
  return s;
};
function apply(d, p) {
  for (const l of p.lignes.filter((x) => x.statutAcceptation === "ACCEPTEE")) {
    for (const [slot, person] of [[l.surveillanceSource, l.utilisateurCible], [l.surveillanceCible, l.utilisateurSource]]) {
      const s = byId(d.surveillances, slot);
      if (s) { s.surveillant = person; s.email = byId(d.users, person).emailInstitutionnel; }
    }
  }
}
const newLine = (d, source, cible, person) => ({ id: d.next++, surveillanceSource: source.id, surveillanceCible: cible?.id ?? null, utilisateurSource: source.surveillant, utilisateurCible: person, statutAcceptation: "EN_ATTENTE", dateAcceptation: null, commentaire: null });
function addSwap(d, me, session, type, lignes) {
  if (d.permutations.length >= 80) no("Cette démo garde 80 permutations au maximum.", 429);
  const p = { id: d.next++, session: session.id, initiateur: me.id, type, statut: "EN_ATTENTE", commentaireRefus: null, dateCreation: now(), dateValidation: null, responsableValidation: null, lignes };
  d.permutations.push(p);
  const names = lignes.map((l) => nom(byId(d.users, l.utilisateurCible))).join(", ");
  log(d, "PERMUTATION_CREATION", `Permutation créée par ${nom(me)} avec ${names}`, me);
  const source = byId(d.surveillances, lignes[0].surveillanceSource);
  notify(d, lignes.map((l) => l.utilisateurCible), "PERMUTATION_NOUVELLE", "Nouvelle demande de permutation", `${nom(me)} vous a envoyé une demande de permutation pour ${source.module} du ${source.dateSurveillance}.`);
  notify(d, type === "SIMPLE" ? [...ids(d, "RESPONSABLE"), ...ids(d, "ADMIN")] : [], "PERMUTATION_NOUVELLE", "Nouvelle permutation créée", `Permutation créée par ${nom(me)} avec ${names}.`);
  return [outFull(d, p), 201];
}
function mySlot(d, me, session, id) {
  const s = need(byId(d.surveillances, id), "Surveillance source non trouvée");
  if (s.session !== session.id) no("La surveillance source n'appartient pas à cette session", 400);
  if (s.surveillant !== me.id) no("Vous ne pouvez échanger que vos propres surveillances");
  if (d.permutations.some((p) => p.lignes.some((l) => l.surveillanceSource === s.id) && ["EN_ATTENTE", "ACCEPTEE"].includes(p.statut))) no("Une demande est déjà en cours pour cette surveillance");
  return s;
}
function askSwap(d, me, body) {
  const session = activeSession(d, body.sessionId, "Les permutations ne sont autorisées que pour les sessions actives");
  if (!Array.isArray(body.lignes) || body.lignes.length !== 1) no("Une ligne est attendue", 400);
  const [{ surveillanceSourceId, surveillanceCibleId, utilisateurCibleId }] = body.lignes;
  const source = mySlot(d, me, session, surveillanceSourceId);
  const person = need(byId(d.users, utilisateurCibleId), "Utilisateur cible non trouvé");
  if (person.id === me.id) no("Choisissez un collègue");
  const cible = need(byId(d.surveillances, surveillanceCibleId), "Surveillance cible non trouvée");
  if (cible.session !== session.id) no("La surveillance cible n'appartient pas à cette session", 400);
  if (cible.surveillant !== person.id) no("Ce créneau n'appartient pas à ce collègue");
  const line = newLine(d, source, cible, person.id);
  checkLine(d, line);
  return addSwap(d, me, session, "SIMPLE", [line]);
}
function askCalendar(d, me, { sessionId, surveillanceSourceId, targetSlot }) {
  const session = activeSession(d, sessionId, "Les permutations ne sont autorisées que pour les sessions actives");
  const source = mySlot(d, me, session, surveillanceSourceId);
  const slots = d.surveillances.filter((s) => s.session === session.id && s.surveillant !== me.id && ["dateSurveillance", "heureDebut", "heureFin"].every((k) => s[k] === targetSlot?.[k]));
  if (!slots.length) no("Aucun autre surveillant de cette session sur ce créneau");
  let reason;
  const lines = slots.flatMap((cible) => {
    const line = newLine(d, source, cible, cible.surveillant);
    try { checkLine(d, line); return [line]; } catch (e) { reason = e.message; return []; }
  });
  if (!lines.length) no(reason);
  return addSwap(d, me, session, "MULTIPLE", lines);
}
function respond(d, me, lineId, { statut, commentaire }) {
  if (!["ACCEPTEE", "REFUSEE"].includes(statut)) no("Réponse invalide", 400);
  const p = need(d.permutations.find((x) => x.lignes.some((l) => l.id === Number(lineId))), "Ligne de permutation non trouvée");
  const line = byId(p.lignes, lineId);
  if (line.utilisateurCible !== me.id) no("Vous n'êtes pas autorisé à répondre à cette permutation");
  if (line.statutAcceptation !== "EN_ATTENTE") no("Cette permutation a déjà reçu une réponse");
  activeSession(d, p.session, "Impossible de répondre à une permutation pour une session non active");
  const yes = statut === "ACCEPTEE";
  if (yes) checkLine(d, line);
  Object.assign(line, { statutAcceptation: statut, dateAcceptation: now(), commentaire: String(commentaire || "").slice(0, 300) || null });
  const module = byId(d.surveillances, line.surveillanceSource).module;
  const from = byId(d.users, p.initiateur);
  if (yes) {
    for (const other of p.lignes.filter((l) => l.statutAcceptation === "EN_ATTENTE")) {
      Object.assign(other, { statutAcceptation: "REFUSEE", dateAcceptation: now(), commentaire: `Annulée automatiquement : ${nom(me)} a accepté ce créneau` });
      notify(d, [other.utilisateurCible], "LIGNE_REFUSEE", "Demande de permutation annulée", `La demande pour ${module} a été annulée car ${nom(me)} a accepté le créneau.`);
    }
  }
  if (yes && p.type === "MULTIPLE") {
    // depuis le calendrier, l'accord du collegue suffit
    Object.assign(p, { statut: "VALIDEE", dateValidation: now() });
    apply(d, p);
    notify(d, [from.id, me.id], "PERMUTATION_VALIDEE", "Permutation effectuée", `La permutation pour ${module} a été acceptée par ${nom(me)}. Le planning a été mis à jour.`);
    notify(d, ids(d, "ADMIN"), "PERMUTATION_VALIDEE", "Permutation automatique validée", `${nom(from)} ↔ ${nom(me)} pour ${module}`);
    log(d, "PERMUTATION_VALIDEE", `Permutation automatique validée : ${nom(from)} ↔ ${nom(me)}`, from);
    return [outLine(d, line)];
  }
  const word = yes ? "acceptée" : "refusée";
  const kind = yes ? "LIGNE_ACCEPTEE" : "LIGNE_REFUSEE";
  log(d, kind, `Ligne de permutation ${word} par ${nom(me)}`, me);
  notify(d, [from.id], kind, `Permutation ${word} par ${nom(me)}`, `La permutation a été ${word} par ${nom(me)} pour ${module}.`);
  if (!p.lignes.some((l) => l.statutAcceptation === "EN_ATTENTE")) {
    p.statut = yes ? "ACCEPTEE" : "REFUSEE";
    if (yes) notify(d, ids(d, "RESPONSABLE"), "PERMUTATION_ATTENTE_VALIDATION", "Permutation à valider", `La permutation initiée par ${nom(from)} avec ${nom(me)} est prête à être validée.`);
  }
  return [outLine(d, line)];
}
function validate(d, me, id, { validate: yes, commentaireRefus }) {
  const p = need(byId(d.permutations, id), "Permutation non trouvée");
  if (p.statut !== "ACCEPTEE") no("Seules les permutations acceptées par tous les participants peuvent être validées");
  activeSession(d, p.session, "Impossible de valider une permutation pour une session non active");
  const accepted = p.lignes.filter((l) => l.statutAcceptation === "ACCEPTEE");
  if (yes === true) accepted.forEach((l) => checkLine(d, l));
  const word = yes === true ? "validée" : "refusée";
  const reason = String(commentaireRefus || "").slice(0, 300);
  Object.assign(p, { statut: yes === true ? "VALIDEE" : "REFUSEE", dateValidation: now(), responsableValidation: me.id, commentaireRefus: reason || null });
  if (yes === true) apply(d, p);
  const names = `${nom(byId(d.users, p.initiateur))} ↔ ${accepted.map((l) => nom(byId(d.users, l.utilisateurCible))).join(", ")}`;
  const action = `PERMUTATION_${p.statut}`;
  log(d, action, `Permutation ${word} par ${nom(me)} : ${names}${reason && ` (${reason})`}`, me);
  notify(d, [p.initiateur, ...p.lignes.map((l) => l.utilisateurCible)], action, `Permutation ${word}`, `La permutation a été ${word} par ${nom(me)}.${yes === true ? " Le planning a été mis à jour." : reason && ` Motif : ${reason}`}`);
  notify(d, ids(d, "ADMIN"), action, `Permutation ${word}`, `Permutation ${word} par ${nom(me)} : ${names}`);
  return [outFull(d, p)];
}

// --- sessions ---
const people = (d, session) => d.surveillances.filter((s) => s.session === session.id).map((s) => s.surveillant);
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
function sessionFields(body, base) {
  const s = { ...base };
  if (body.nomSession != null) s.nomSession = String(body.nomSession).trim().slice(0, 100);
  for (const k of ["dateDebut", "dateFin", "typeSession"]) if (body[k]) s[k] = body[k];
  if (body.joursBlocage != null && body.joursBlocage !== "") s.joursBlocage = Number(body.joursBlocage);
  if (!s.nomSession) no("Le nom de la session est obligatoire", 400);
  if (!isDate(s.dateDebut) || !isDate(s.dateFin) || !TYPES.includes(s.typeSession)) no("Dates ou type de session invalides", 400);
  if (s.dateDebut > s.dateFin) no("La date de début doit être avant la date de fin", 400);
  if (!Number.isInteger(s.joursBlocage) || s.joursBlocage < 0 || s.joursBlocage > 60) no("Le nombre de jours de blocage doit être entre 0 et 60", 400);
  return s;
}
// la tache planifiee d'origine passe chaque jour ; ici elle passe quand une session est creee ou activee
function autoStatus(d, s) {
  const first = d.surveillances.filter((x) => x.session === s.id).map((x) => x.dateSurveillance).sort()[0] ?? s.dateDebut;
  const next = today() >= s.dateFin ? "ARCHIVEE" : today() >= shift(first, -s.joursBlocage) ? "VERROUILLEE" : null;
  if (!next || s.statut === next) return;
  s.statut = next;
  const word = next === "ARCHIVEE" ? "archivée" : "verrouillée";
  log(d, next === "ARCHIVEE" ? "SESSION_ARCHIVAGE_AUTO" : "SESSION_VERROUILLEE_AUTO", `Session "${s.nomSession}" automatiquement ${word}`, null);
  notify(d, [s.responsable, ...people(d, s), ...ids(d, "ADMIN")], next === "ARCHIVEE" ? "SESSION_ARCHIVAGE" : "SESSION_VERROUILLEE", `Session "${s.nomSession}" ${word}`, `La session a été automatiquement ${word}. Elle n'est plus modifiable.`);
}
function sessionsRoute(d, me, method, id, action, body) {
  const s = byId(d.sessions, id);
  if (method === "GET") return id ? (s ? [outSession(d, id)] : NOT_FOUND) : [d.sessions.map((x) => outSession(d, x.id))];
  if (!s) return NOT_FOUND;
  if (method === "PATCH" && action === "statut") {
    const { statut } = body;
    if (s.statut === "ARCHIVEE") no("Une session archivée ne peut pas changer de statut");
    if (!MOVES[s.statut].includes(statut)) no("Changement de statut non autorisé", 400);
    log(d, "SESSION_STATUT", `Session "${s.nomSession}" passe de ${s.statut} à ${statut} par ${nom(me)}`, me);
    const starts = s.statut === "PREPARATION";
    s.statut = statut;
    if (statut === "VERROUILLEE") notify(d, [s.responsable, ...people(d, s), ...ids(d, "ADMIN")], "SESSION_VERROUILLEE", `Session "${s.nomSession}" verrouillée`, "La session a été verrouillée. Aucune modification ou permutation n'est plus possible.");
    if (starts) autoStatus(d, s);
    return [outSession(d, s.id)];
  }
  if (["VERROUILLEE", "ARCHIVEE"].includes(s.statut)) no("Impossible de modifier ou de supprimer une session verrouillée ou archivée");
  if (method === "PUT") {
    Object.assign(s, sessionFields(body, s));
    log(d, "SESSION_MODIFICATION", `Session "${s.nomSession}" modifiée par ${nom(me)}`, me);
    return [outSession(d, s.id)];
  }
  if (method === "DELETE") {
    for (const k of ["surveillances", "permutations"]) d[k] = d[k].filter((x) => x.session !== s.id);
    d.sessions = d.sessions.filter((x) => x !== s);
    log(d, "SESSION_SUPPRESSION", `Session "${s.nomSession}" supprimée par ${nom(me)}`, me);
    notify(d, ids(d, "ADMIN"), "SESSION_SUPPRESSION", `Session "${s.nomSession}" supprimée`, `Session supprimée par ${nom(me)}.`);
    return [{ message: "Session supprimée avec succès" }];
  }
  return refuse("Méthode refusée", 405);
}

// --- import Excel ---
const FIELDS = ["NOM", "PRÉNOM", "EMAIL", "DATE", "LOCAL", "MODULE", "FILIÈRE", "SEMESTRE", "HEURE DÉBUT", "HEURE FIN"];
const KEYS = ["nom", "prenom", "email", "date", "local", "module", "filiere", "semestre", "heureDebut", "heureFin"];
const SYNONYMS = { SALLE: "LOCAL", MATIÈRE: "MODULE", COURRIEL: "EMAIL", DÉBUT: "HEURE DÉBUT", FIN: "HEURE FIN" };
// Le visiteur choisit un de ces plannings : aucun vrai fichier de personnel n'est envoye.
function examples(d) {
  // une semaine plus tard apres chaque import : le meme exemple peut resservir sans conflit
  const days = examDays(24 + 7 * d.imports.filter((i) => i.statut === "VALIDE").length, 5);
  const fr = (iso) => iso.split("-").reverse().join("/");
  const row = (user, day, slot, room, module, filiere = "Informatique") => {
    const u = d.users[user - 1];
    return [u.nom, u.prenom, u.emailInstitutionnel, fr(days[day]), room, module, filiere, "S4", ...SLOTS[slot]];
  };
  const good = [
    row(3, 0, "A", "Amphi 1", "Génie logiciel"), row(4, 0, "A", "Salle A12", "Génie logiciel"), row(5, 0, "C", "Salle B04", "Probabilités", "Mathématiques"), row(6, 1, "B", "Amphi 2", "Développement web"),
    row(7, 1, "B", "Salle C21", "Développement web"), row(8, 2, "A", "Salle A12", "Analyse numérique", "Mathématiques"), row(9, 3, "C", "Amphi 1", "Sécurité informatique"), row(10, 4, "B", "Salle B04", "Compilation"),
  ];
  const bad = good.map((r) => [...r]);
  bad[1][3] = "31/02/2027";
  bad[4][4] = "";
  bad.push(["Alaoui", "Yasmine", d.users[2].emailInstitutionnel, bad[0][3], "Salle C21", "Compilation", "Informatique", "S4", "09:30", "11:30"], ["Inconnu", "Paul", "paul.inconnu@universite.example", fr(days[2]), "Amphi 2", "Compilation", "Informatique", "S4", ...SLOTS.C]);
  const renamed = Object.fromEntries(Object.entries(SYNONYMS).map(([a, b]) => [b, a]));
  const file = (id, nom, texte, entetes, lignes) => ({ id, name: nom, texte, entetes, lignes, dateDebut: days[0], dateFin: days.at(-1) });
  return [
    file("correct", "planning-correct.xlsx", "8 lignes, sans erreur", FIELDS, good),
    file("erreurs", "planning-avec-erreurs.xlsx", "10 lignes, 4 à corriger", FIELDS, bad),
    file("colonnes", "planning-autres-colonnes.xlsx", "titres de colonnes différents", FIELDS.map((f) => renamed[f] ?? f), good),
  ];
}
function detect({ entetes }) {
  const found = entetes.filter((h) => FIELDS.includes(h));
  const others = entetes.filter((h) => !FIELDS.includes(h));
  return { detectedColumns: entetes, systemFields: FIELDS, missingFields: FIELDS.filter((f) => !found.includes(f)), unrecognizedColumns: others.filter((h) => !SYNONYMS[h]), columnSuggestions: Object.fromEntries(entetes.map((h) => [h, SYNONYMS[h] ?? (found.includes(h) ? h : null)]).filter(([, f]) => f)) };
}
const readDate = (v) => { const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); const iso = m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : v; return isDate(iso) ? iso : null; };
const readTime = (v) => { const m = v.match(/^(\d{1,2})[h:](\d{2})?(?::\d{2})?$/i); return m && m[1] < 24 && (m[2] ?? 0) < 60 ? `${m[1].padStart(2, "0")}:${m[2] ?? "00"}` : null; };
const plain = (v) => v.toLowerCase().replace(/\s+/g, "");
function checkRows(d, rows) {
  const erreurs = [];
  const seen = [];
  for (const [i, raw] of rows.entries()) {
    const r = Object.fromEntries(KEYS.map((k) => [k, String(raw?.[k] ?? "").trim().slice(0, 120)]));
    const bad = [];
    const missing = (k, label) => { if (!r[k]) bad.push(`${label} est obligatoire`); };
    missing("nom", "Le nom"); missing("prenom", "Le prénom"); missing("email", "L'email");
    const user = d.users.find((u) => r.nom && plain(u.nom) === plain(r.nom) && plain(u.prenom) === plain(r.prenom));
    if (!user) bad.push(`Utilisateur non trouvé pour : ${r.nom} ${r.prenom}`);
    else if (!["SURVEILLANT", "ADMIN"].includes(user.role)) bad.push(`${nom(user)} n'a pas le rôle SURVEILLANT`);
    const [date, start, end] = [readDate(r.date), readTime(r.heureDebut), readTime(r.heureFin)];
    if (!date) bad.push(`Date invalide : ${r.date || "vide"}`);
    if (!start) bad.push(`Heure de début invalide : ${r.heureDebut || "vide"}`);
    if (!end) bad.push(`Heure de fin invalide : ${r.heureFin || "vide"}`);
    if (start && end && start >= end) bad.push("L'heure de début doit être avant l'heure de fin");
    missing("local", "La salle"); missing("module", "Le module"); missing("filiere", "La filière"); missing("semestre", "Le semestre");
    const slot = { surveillant: user?.id, dateSurveillance: date, heureDebut: start, heureFin: end };
    if (user && date && start && end) {
      if (seen.some((s) => s.surveillant === user.id && overlap(s, slot))) bad.push(`Conflit horaire : ${nom(user)} a déjà une surveillance à cette heure dans ce fichier`);
      else if (d.surveillances.some((s) => s.surveillant === user.id && overlap(s, slot))) bad.push(`Conflit horaire : ${nom(user)} a déjà une surveillance à cette heure dans le planning`);
    }
    erreurs.push(...bad.map((message) => ({ ligne: i + 1, colonne: "GÉNÉRAL", valeur: "", message, niveau: "ERROR" })));
    seen.push({ ...slot, surveillantNom: r.nom, surveillantPrenom: r.prenom, email: r.email, surveillantEmail: user?.emailInstitutionnel ?? "", date: date ?? r.date, heureDebut: start ?? r.heureDebut, heureFin: end ?? r.heureFin, salle: r.local, module: r.module, filiere: r.filiere, semestre: r.semestre, valid: !bad.length, erreurMessage: bad.join(" ; ") || null });
  }
  return { rows: seen, erreurs };
}
function preview(d, imp, rows, erreurs, extra) {
  const good = rows.filter((r) => r.valid).length;
  Object.assign(imp, { lignesTotal: rows.length, lignesValides: good, lignesErreurs: rows.length - good });
  return [{ importId: imp.id, sessionNom: d.brouillon.session.nomSession, totalLignes: rows.length, lignesValides: good, lignesErreurs: rows.length - good, peutImporter: !erreurs.length && rows.length > 0, erreurs, apercuSurveillances: rows, ...extra }];
}
function importRoute(d, me, method, [step, id], body) {
  if (step === "exemples" && method === "GET") return [examples(d)];
  if (step === "errors" && method === "GET") {
    if (d.brouillon?.id !== Number(id)) no("Les données ne sont plus disponibles, veuillez réimporter le fichier", 400);
    return [{ format: "xlsx", nom: `erreurs_import_${id}`, feuilles: [{ nom: "Erreurs", entetes: ["Ligne", "Nom", "Prénom", "Email", "Date", "Heure début", "Heure fin", "Salle", "Module", "Filière", "Semestre", "Statut", "Erreur(s)"], lignes: d.brouillon.rows.map((r, i) => [i + 1, r.surveillantNom, r.surveillantPrenom, r.email, r.date, r.heureDebut, r.heureFin, r.salle, r.module, r.filiere, r.semestre, r.valid ? "Valide" : "Erreur", r.erreurMessage ?? ""]) }] }];
  }
  if (method !== "POST") return refuse("Méthode refusée", 405);
  if (step === "preview" || step === "detect-columns") {
    const file = need(examples(d).find((f) => f.id === body.exemple), "Choisissez un des plannings d'exemple");
    if (step === "detect-columns") return [detect(file)];
    const session = sessionFields(body, { nomSession: "Nouvelle session", dateDebut: file.dateDebut, dateFin: file.dateFin, typeSession: "NORMAL", joursBlocage: 3 });
    let mapping = {};
    try { mapping = JSON.parse(body.columnMappingJson || "{}") ?? {}; } catch { /* sans correspondance */ }
    const column = Object.fromEntries(FIELDS.map((f) => [f, file.entetes.findIndex((h) => (Object.hasOwn(mapping, h) ? mapping[h] : h) === f)]));
    const missing = FIELDS.filter((f) => column[f] < 0);
    const imp = { id: d.next++, nomFichier: file.name, dateImport: now(), statut: "EN_COURS", responsable: me.id };
    d.imports = [imp, ...d.imports].slice(0, 30);
    d.brouillon = { id: imp.id, session, rows: [] };
    if (missing.length) return preview(d, imp, [], missing.map((f) => ({ ligne: 0, colonne: f, valeur: "", message: `Colonne obligatoire manquante : ${f}`, niveau: "ERROR" })), Object.keys(mapping).length ? {} : { needsColumnMapping: true, ...detect(file) });
    const { rows, erreurs } = checkRows(d, file.lignes.map((l) => Object.fromEntries(FIELDS.map((f, i) => [KEYS[i], l[column[f]]]))));
    d.brouillon.rows = rows;
    return preview(d, imp, rows, erreurs);
  }
  const draft = d.brouillon;
  const imp = byId(d.imports, id);
  if (!imp || draft?.id !== imp.id) no("Les données de prévisualisation ne sont plus disponibles, veuillez réimporter le fichier", 400);
  if (step === "revalidate") {
    if (!Array.isArray(body.rows) || body.rows.length > 60) no("Lignes invalides", 400);
    const { rows, erreurs } = checkRows(d, body.rows);
    draft.rows = rows;
    return preview(d, imp, rows, erreurs);
  }
  if (step === "confirm") {
    if (d.sessions.length >= 12) no("Cette démo garde 12 sessions au maximum. Supprimez-en une.", 429);
    const { rows, erreurs } = checkRows(d, draft.rows.map((r) => ({ ...r, nom: r.surveillantNom, prenom: r.surveillantPrenom, local: r.salle })));
    if (erreurs.length || !rows.length) no("Certaines lignes ont des erreurs, veuillez les corriger avant de confirmer", 400);
    const session = { id: d.next++, ...draft.session, statut: "PREPARATION", responsable: me.id };
    d.sessions.push(session);
    d.surveillances.push(...rows.map((r) => ({ id: d.next++, session: session.id, surveillant: r.surveillant, dateSurveillance: r.dateSurveillance, heureDebut: r.heureDebut, heureFin: r.heureFin, module: r.module, filiere: r.filiere, semestre: r.semestre, statut: "PLANIFIEE", salle: r.salle, email: r.email })));
    imp.statut = "VALIDE";
    d.brouillon = null;
    notify(d, people(d, session), "SESSION_CREATION", "Nouvelle session créée", `La session "${session.nomSession}" a été créée par ${nom(me)}.`);
    notify(d, ids(d, "ADMIN"), "SESSION_CREATION", "Nouvelle session créée via import", `${rows.length} surveillances ajoutées à la session "${session.nomSession}".`);
    log(d, "IMPORT_CONFIRMATION", `Import "${imp.nomFichier}" confirmé : ${rows.length} surveillances dans la session "${session.nomSession}" par ${nom(me)}`, me);
    autoStatus(d, session);
    return [{ message: "Import validé avec succès", surveillancesSauvegardees: rows.length, sessionId: session.id, sessionNom: session.nomSession }];
  }
  return NOT_FOUND;
}

// --- tableaux de bord, recherche, exports ---
function board(d) {
  const waiting = d.permutations.filter((p) => p.statut === "ACCEPTEE").sort(newest("dateCreation"));
  const staff = d.users.filter((u) => u.role === "SURVEILLANT");
  const named = (list, a) => countBy(list, (s) => s[a]).map(([k, n]) => ({ [a]: k, nbCreneaux: n }));
  return [{
    permutationsParStatut: Object.fromEntries(countBy(d.permutations, (p) => p.statut)),
    permutationsEnAttenteValidation: waiting.map((p) => outFull(d, p)), nbPermutationsEnAttenteValidation: waiting.length,
    surveillancesParSession: d.sessions.map((s) => ({ sessionId: s.id, sessionNom: s.nomSession, total: d.surveillances.filter((x) => x.session === s.id).length })),
    conflitsAResoudre: d.surveillances.filter((a) => d.surveillances.some((b) => a !== b && a.surveillant === b.surveillant && overlap(a, b))).length,
    nbSurveillants: staff.length,
    statistiquesParSurveillant: staff.map((u) => ({ id: u.id, nom: u.nom, prenom: u.prenom, email: u.emailInstitutionnel, nbCreneaux: d.surveillances.filter((s) => s.surveillant === u.id).length, nbPermutations: swapsOf(d, u.id).length })),
    statistiquesParSalle: named(d.surveillances, "salle").map((r) => ({ ...r, tauxOccupation: r.nbCreneaux / d.surveillances.length })),
    statistiquesParModule: d.sessions.map((s) => ({ sessionId: s.id, sessionNom: s.nomSession, modules: named(d.surveillances.filter((x) => x.session === s.id), "module") })).filter((s) => s.modules.length),
  }];
}
function myBoard(d, me) {
  const mine = d.surveillances.filter((s) => s.surveillant === me.id).sort(early);
  const show = (list) => list.map((s) => out(d, s.id));
  const next = mine.filter((s) => s.dateSurveillance > today());
  const past = mine.filter((s) => s.dateSurveillance < today()).reverse();
  const lines = d.permutations.flatMap((p) => p.lignes);
  return [{
    creneauxAVenir: show(next), missionsPassees: show(past), prochaineSurveillance: next[0] ? out(d, next[0].id) : null, toutesLesMissions: show([...mine].reverse()),
    resume: { totalMissions: mine.length, nbMissionsAVenir: next.length, nbMissionsPassees: past.length, nbConfirmes: mine.filter((s) => s.statut === "PLANIFIEE").length, nbEnAttente: 0 },
    demandesPermutation: Object.fromEntries(countBy(lines.filter((l) => l.utilisateurCible === me.id || l.utilisateurSource === me.id), (l) => l.statutAcceptation)),
    nbDemandesRecuesEnAttente: lines.filter((l) => l.utilisateurCible === me.id && l.statutAcceptation === "EN_ATTENTE").length,
    historiquePermutations: swapsOf(d, me.id).map((p) => outFull(d, p)),
  }];
}
function search(d, q) {
  const has = (value, key) => !q.get(key) || value.toLowerCase().includes(q.get(key).toLowerCase());
  const statut = q.get("statutPermutation");
  const list = d.surveillances.filter((s) => {
    const u = byId(d.users, s.surveillant);
    return has(u.nom, "nom") && has(u.prenom, "prenom") && has(u.emailInstitutionnel, "email") && has(s.salle, "salle") && has(s.module, "module")
      && (!q.get("dateDebut") || s.dateSurveillance >= q.get("dateDebut")) && (!q.get("dateFin") || s.dateSurveillance <= q.get("dateFin"))
      && (!q.get("sessionId") || s.session === Number(q.get("sessionId"))) && (!q.get("statutSurveillance") || s.statut === q.get("statutSurveillance"))
      && (!statut || d.permutations.some((p) => p.statut === statut && p.lignes.some((l) => l.surveillanceSource === s.id || l.surveillanceCible === s.id)));
  });
  const size = Math.min(100, Math.max(1, Number(q.get("size")) || 20));
  const number = Math.max(0, Math.floor(Number(q.get("page")) || 0));
  return [{
    content: list.slice(number * size, (number + 1) * size).map((s) => { const u = byId(d.users, s.surveillant); return { id: s.id, nom: u.nom, prenom: u.prenom, email: u.emailInstitutionnel, surveillantNom: u.nom, surveillantPrenom: u.prenom, surveillantEmail: u.emailInstitutionnel, dateSurveillance: s.dateSurveillance, heureDebut: s.heureDebut, heureFin: s.heureFin, salle: s.salle, module: s.module, sessionNom: byId(d.sessions, s.session).nomSession, statutSurveillance: s.statut }; }),
    totalElements: list.length, totalPages: Math.ceil(list.length / size), number, size,
  }];
}
// Le navigateur fabrique le fichier (.xlsx ou .pdf) avec ces tableaux
function exportsRoute(d, me, staff, [a, b, c], q) {
  const slot = (s) => [s.dateSurveillance, s.heureDebut, s.heureFin, s.salle, s.module];
  const person = (s) => { const u = byId(d.users, s.surveillant); return [u.nom, u.prenom, u.emailInstitutionnel]; };
  const when = (v) => (v ? v.slice(0, 16).replace("T", " ") : "");
  const session = byId(d.sessions, a === "session" ? b : q.get("sessionId"));
  const inIt = (x) => !session || x.session === session.id;
  const swapRows = (list) => list.flatMap((p) => p.lignes.map((l) => [byId(d.sessions, p.session).nomSession, nom(byId(d.users, p.initiateur)), p.statut, when(p.dateCreation), when(p.dateValidation), nom(byId(d.users, l.utilisateurSource)), nom(byId(d.users, l.utilisateurCible)), l.statutAcceptation]));
  const SWAP = ["Session", "Initiateur", "Statut", "Création", "Validation", "De", "Vers", "Réponse"];
  const SLOT = ["Date", "Début", "Fin", "Salle", "Module"];
  const file = (name, format, titre, ...feuilles) => [{ nom: name, format, titre, sousTitre: session?.nomSession ?? "Toutes les sessions", feuilles: feuilles.map(([n, entetes, lignes]) => ({ nom: n, entetes, lignes })) }];
  const sorted = d.surveillances.filter(inIt).sort(early);
  if (a === "my") {
    const format = q.get("format") === "pdf" ? "pdf" : "xlsx";
    if (b === "surveillances") return file("mes-surveillances", format, `Mes surveillances : ${nom(me)}`, ["Mes surveillances", [...SLOT, "Session", "Statut"], sorted.filter((s) => s.surveillant === me.id).map((s) => [...slot(s), byId(d.sessions, s.session).nomSession, s.statut])]);
    if (b === "permutations") return file("mes-permutations", format, `Mes permutations : ${nom(me)}`, ["Mes permutations", SWAP, swapRows(swapsOf(d, me.id).filter(inIt))]);
  }
  if (!staff) return DENIED;
  if (a === "surveillances") return file("planning-surveillances", "xlsx", "Planning des surveillances", ["Planning", ["Nom", "Prénom", "Email", ...SLOT, "Session", "Statut"], sorted.map((s) => [...person(s), ...slot(s), byId(d.sessions, s.session).nomSession, s.statut])]);
  if (a === "permutations") return file("permutations", "xlsx", "Permutations", ["Permutations", SWAP, swapRows(d.permutations.filter(inIt))]);
  if (a === "session" && session && c === "planning") {
    const group = { salle: (s) => s.salle, surveillant: (s) => nom(byId(d.users, s.surveillant)) }[q.get("groupBy")] ?? (() => "Planning");
    return file(`planning-session-${session.id}`, "pdf", "Planning des surveillances", ...Object.entries(Object.groupBy(sorted, group)).sort().map(([n, list]) => [n, [...SLOT, "Surveillant"], list.map((s) => [...slot(s), nom(byId(d.users, s.surveillant))])]));
  }
  if (a === "session" && session && c === "archive") {
    if (!["VERROUILLEE", "ARCHIVEE"].includes(session.statut)) no("Seule une session verrouillée ou archivée peut être exportée");
    return file(`session-${session.id}-archive`, "xlsx", "Archive", ["Surveillances", ["Nom", "Prénom", "Email", ...SLOT, "Statut"], sorted.map((s) => [...person(s), ...slot(s), s.statut])], ["Permutations", SWAP, swapRows(d.permutations.filter(inIt))]);
  }
  return NOT_FOUND;
}

function route(d, account, method, path, q, body) {
  const me = byId(d.users, ACCOUNTS[account]);
  const at = (role) => me.role === role;
  const staff = at("RESPONSABLE") || at("ADMIN");
  const [area, a, b, c, e] = path.split("/");
  const get = method === "GET";
  if (path === "public/me" && get) return [{ authenticated: true, authorized: true, name: nom(me), email: me.emailInstitutionnel, role: me.role.toLowerCase() }];
  if (at("ATTENTE")) return DENIED;

  if (area === "notifications") {
    const mine = d.notifications.filter((n) => n.utilisateur === me.id);
    if (get) return a === "unread" ? [{ count: mine.filter((n) => !n.lu).length }] : [mine];
    if (method === "PATCH" && a === "read-all") { mine.forEach((n) => { n.lu = true; }); return [{ success: true }]; }
    const n = method === "PATCH" && b === "read" && byId(mine, a);
    if (!n) return NOT_FOUND;
    n.lu = true;
    return [{ success: true }];
  }
  if (area === "surveillances" && get) {
    const show = (list) => [list.map((s) => out(d, s.id))];
    if (a === "my") return show(d.surveillances.filter((s) => s.surveillant === me.id).sort(early).reverse());
    if (a === "all") return show(d.surveillances);
    if (a === "surveillants") return [d.users.filter((u) => u.role === "SURVEILLANT")];
    if (a === "surveillant") return show(d.surveillances.filter((s) => s.surveillant === Number(b)));
    if (a === "search") return staff ? search(d, q) : DENIED;
  }
  if (area === "permutations") {
    const full = (list) => [list.sort(newest("dateCreation")).map((p) => outFull(d, p))];
    if (get) {
      if (a === "my") return full(d.permutations.filter((p) => p.initiateur === me.id));
      if (a === "incoming") return full(d.permutations.filter((p) => p.lignes.some((l) => l.utilisateurCible === me.id && l.statutAcceptation === "EN_ATTENTE")));
      if (a === "requests") return [d.permutations.toSorted(newest("dateCreation")).flatMap((p) => p.lignes.filter((l) => l.utilisateurCible === me.id).map((l) => ({ ...outLine(d, l), permutation: outSwap(d, p) })))];
      if (!staff) return DENIED;
      if (!a) return full([...d.permutations]);
      if (a === "session") return full(d.permutations.filter((p) => p.session === Number(b)));
      const p = byId(d.permutations, a);
      return p ? [outFull(d, p)] : NOT_FOUND;
    }
    if (method === "POST" && !a) return at("SURVEILLANT") ? askSwap(d, me, body) : DENIED;
    if (method === "POST" && a === "calendar") return at("SURVEILLANT") ? askCalendar(d, me, body) : DENIED;
    if (method === "PATCH" && a === "lignes" && c === "respond") return respond(d, me, b, body);
    if (method === "PATCH" && b === "validate") return at("RESPONSABLE") ? validate(d, me, a, body) : DENIED;
  }
  if (area === "exports" && get) return exportsRoute(d, me, staff, [a, b, c], q);
  if (path === "surveillant/dashboard" && get) return myBoard(d, me);
  if (path === "responsable/sessions" && get) return sessionsRoute(d, me, method); // la liste sert aussi aux surveillants
  if (area === "responsable") {
    if (!staff) return DENIED;
    if (a === "dashboard" && get) return board(d);
    if (a === "sessions") return sessionsRoute(d, me, method, b, c, body);
    if (a === "imports" && b === "history" && get) return [d.imports.filter((i) => at("ADMIN") || i.responsable === me.id).map((i) => ({ ...i, responsable: byId(d.users, i.responsable) }))];
    if (a === "import") return importRoute(d, me, method, [b, c], body);
  }
  if (area === "admin") {
    if (!at("ADMIN")) return DENIED;
    if (a === "audit" && get) return [d.audit.filter((l) => l.action.includes((q.get("action") ?? "").toUpperCase())).map((l) => ({ ...l, utilisateur: byId(d.users, l.utilisateur) ?? null }))];
    if (a === "audit" && b === "backfill" && method === "POST") return [{ message: "Journal déjà complet", entreesCreees: 0 }]; // ici chaque action est notee des le depart
    if (a === "utilisateurs" && get) return [d.users];
    if (a === "utilisateurs" && method === "PUT") {
      const u = byId(d.users, b);
      if (!u) return NOT_FOUND;
      if (!ROLES.includes(body.role)) no("Rôle invalide", 400);
      if (u.id === me.id) no("Vous ne pouvez pas changer votre propre rôle");
      if (u.role !== body.role) log(d, "ROLE_MODIFICATION", `${nom(u)} passe de ${u.role} à ${body.role} par ${nom(me)}`, me);
      u.role = body.role;
      return [u];
    }
  }
  return NOT_FOUND;
}

// Renvoie [corps, statut]
export async function handleExamens(env, user, since, method, path, query, body) {
  if (!Object.hasOwn(ACCOUNTS, user.role)) return DENIED;
  return inSpace(env, "demo_examens", seed, user, since, method, (d) => {
    try {
      return route(d, user.role, method, path, query, body);
    } catch (e) {
      if (e.status) return refuse(e.message, e.status);
      throw e;
    }
  });
}

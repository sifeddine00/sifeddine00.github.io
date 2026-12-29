// Demo en ligne du projet NOUVLAIR : memes adresses que l'API Laravel d'origine, sous /demo/nouvlair.
// Un visiteur = une ligne : tout son espace en JSON (catalogue de depart + ses changements), efface en moins de 24 h.
const MAX_WRITES = 300;
// shortcut: 250 visitors per day for everyone (D1 free plan: 100 000 writes a day), raise with a paid plan
const MAX_SPACES = 250;
const MAX_SIZE = 150000;
const TYPES = ["QCM", "Mise en Ordre", "Remplissage de Cases Vides"];

export const TABLE = "CREATE TABLE IF NOT EXISTS demo_nouvlair (space TEXT PRIMARY KEY, at INTEGER NOT NULL, rev INTEGER NOT NULL, data TEXT NOT NULL)";

const rows = (names, list, first = 1) => list.map((r, i) => ({ id: first + i, ...Object.fromEntries(names.map((n, j) => [n, r[j] ?? null])) }));

function seed() {
  const reponses = [];
  const question = (competence_id, type, enonce, feedback, items, good) => {
    const id = seed.q++;
    items.forEach((contenu, i) => reponses.push({ id: reponses.length + 1, question_id: id, contenu, est_correct: type === "QCM" && i === good, ordre: type === "QCM" ? null : i + 1, indice: null, mot_complire: null, description: null }));
    return { id, enonce, type, description: null, duree_max: "00:00:30", score_max: 1, feedback, competence_id };
  };
  seed.q = 1;
  return {
    next: 1000,
    filieres: rows(["nom", "description"], [
      ["Développement Digital", "Formation en développement digital incluant les concepts front-end et back-end"],
      ["Intelligence Artificielle et Data Science", "Formation axée sur l'analyse de données, l'apprentissage automatique et l'intelligence artificielle"],
      ["Cybersécurité et Hacking Éthique", "Apprentissage des techniques de sécurité et d'intrusion pour protéger les systèmes informatiques"],
      ["Ingénierie Logicielle et DevOps", "Conception, développement et déploiement d'applications logicielles robustes"],
    ]),
    modules: rows(["nom", "description", "filiere_id"], [
      ["Adopter l'approche agile", "Maîtriser la méthodologie agile et ses outils", 1],
      ["Développement back-end", "Apprendre les bases du développement serveur avec Laravel", 1],
      ["Développement front-end", "Maîtriser les technologies front-end comme React", 1],
      ["Machine Learning", "Techniques d'apprentissage supervisé et non supervisé", 2],
      ["Big Data et Analyse de Données", "Gestion et exploitation de grandes quantités de données", 2],
      ["Pentesting et Sécurité Offensive", "Tests d'intrusion et sécurisation des systèmes", 3],
      ["Cryptographie Avancée", "Algorithmes et protocoles sécurisés pour protéger les données", 3],
      ["Architecture Logicielle", "Modélisation et conception d'applications évolutives", 4],
      ["Automatisation et CI/CD", "Déploiement automatisé d'applications avec Docker et Kubernetes", 4],
    ]),
    competences: rows(["nom", "description", "module_id"], [
      ["Analyser le cahier des charges", "Savoir interpréter et analyser les besoins clients", 1],
      ["Mettre en forme avec CSS", "Couleurs, textes et mise en page avec les feuilles de style", 3],
      ["Créer une page web en HTML", "Apprendre les balises de base", 3],
      ["Incorporer des données (Hooks)", "Accéder à l'état et à d'autres fonctionnalités de React", 3],
      ["Créer une API avec Laravel", "Routes, contrôleurs et réponses JSON", 2],
    ]),
    groupes: rows(["nom_Groupe", "filiere_id", "nombreEtudiants"], [["Groupe A", 1, 30], ["Groupe B", 2, 35], ["Groupe C", 3, 28]]),
    questions: [
      question(3, "QCM", "Qu'est-ce que HTML ?", "HTML signifie HyperText Markup Language.", ["Un langage de programmation", "Un langage de balisage", "Un navigateur web"], 1),
      question(3, "QCM", "Quelle balise HTML est utilisée pour créer un lien hypertexte ?", "La balise <a> est utilisée pour créer un lien.", ["<a>", "<link>", "<href>"], 0),
      question(3, "QCM", "Quelle balise crée une liste à puces ?", "<ul> crée une liste à puces, <ol> une liste numérotée.", ["<ol>", "<li>", "<ul>"], 2),
      question(2, "QCM", "Quelle propriété CSS est utilisée pour changer la couleur du texte ?", "La propriété color change la couleur du texte.", ["font-size", "color", "text-align"], 1),
      question(2, "QCM", "Quelle est la bonne propriété CSS pour une couleur de fond ?", "background-color est la bonne propriété.", ["background-color", "color-background", "bgcolor"], 0),
      question(2, "QCM", "Quelle propriété CSS change la police du texte ?", "font-family choisit la police.", ["font-style", "font-weight", "font-family"], 2),
      question(4, "QCM", "Quel hook garde un état dans un composant React ?", "useState renvoie la valeur et la fonction qui la change.", ["useEffect", "useState", "useRef"], 1),
      question(4, "QCM", "Quand s'exécute useEffect(fn, []) ?", "Un tableau vide veut dire : une seule fois, après le premier affichage.", ["Après le premier affichage", "À chaque affichage", "Jamais"], 0),
      question(1, "Mise en Ordre", "Remettez les étapes d'un sprint Scrum dans l'ordre.", "On planifie, on développe, on montre le résultat, puis on améliore l'équipe.", ["Planification du sprint", "Développement et mêlées quotidiennes", "Revue de sprint", "Rétrospective"]),
      question(1, "Mise en Ordre", "Dans quel ordre traite-t-on un besoin client ?", "On écoute avant d'écrire, et on fait valider avant de développer.", ["Écouter le client", "Écrire le cahier des charges", "Faire valider", "Développer"]),
      question(4, "Mise en Ordre", "Écrivez un état React nommé count.", "const [valeur, changerValeur] = useState(départ);", ["const", "[count, setCount]", "=", "useState", "(0);"]),
      question(5, "Mise en Ordre", "Écrivez une route Laravel qui renvoie la liste des filières.", "Route::get('adresse', [Contrôleur, 'méthode']);", ["Route::get(", "'/filieres',", "[FiliereController::class,", "'index']", ");"]),
    ],
    reponses,
    exercices: rows(["titre", "type", "competence_id", "question_ids"], [
      ["Quiz HTML", "QCM", 3, [1, 2, 3]],
      ["Quiz CSS", "QCM", 2, [4, 5, 6]],
      ["Quiz React Hooks", "QCM", 4, [7, 8]],
      ["Les étapes d'un projet agile", "Mise en Ordre", 1, [9, 10]],
      ["Écrire un état React", "Vertical mise en ordre", 4, [11]],
      ["Écrire une route Laravel", "Vertical mise en ordre", 5, [12]],
    ]),
    tentatives: [],
  };
}

// table : champs acceptes, "!" = obligatoire ; ref = identifiant qui doit exister dans l'autre table
const FIELDS = {
  filieres: { nom: "text!", description: "text" },
  modules: { nom: "text!", description: "text", filiere_id: "ref filieres" },
  competences: { nom: "text!", description: "text", module_id: "ref modules" },
  groupes: { nom_Groupe: "text!", filiere_id: "ref! filieres" },
  questions: { enonce: "text!", type: "type!", description: "text", duree_max: "time!", score_max: "int!", feedback: "text", competence_id: "ref! competences" },
  reponses: { contenu: "text!", est_correct: "bool", ordre: "int", indice: "text", mot_complire: "text", description: "text", question_id: "ref! questions" },
  exercices: { titre: "text!", type: "type!", competence_id: "ref! competences", question_ids: "ids!" },
};
const ROUTES = { filieres: "filieres", modules: "modules", competences: "competences", Groupes: "groupes", questions: "questions", exercices: "exercices", "reponse-questions": "reponses" };
const WRITERS = { filieres: "admin", modules: "admin", competences: "admin", groupes: "prof", questions: "prof", reponses: "prof", exercices: "prof" };
const CHILDREN = { filieres: [["modules", "filiere_id"], ["groupes", "filiere_id"]], modules: [["competences", "module_id"]], competences: [["exercices", "competence_id"], ["questions", "competence_id"]], questions: [["reponses", "question_id"]] };

export const byId = (list, id) => list.find((r) => r.id === Number(id));
export const refuse = (message, status = 422) => [{ message, error: message }, status];
const NOT_FOUND = refuse("Élément introuvable", 404);

function read(d, spec, value) {
  const [kind, table] = spec.replace("!", "").split(" ");
  if (value === undefined || value === null || value === "") return kind === "bool" ? false : null;
  if (kind === "bool") return value === true || value === 1;
  if (kind === "int") return Number.isInteger(Number(value)) && Math.abs(Number(value)) <= 1000 ? Number(value) : undefined;
  if (kind === "ref") return byId(d[table], value) ? Number(value) : undefined;
  if (kind === "ids") return Array.isArray(value) && value.length <= 50 && value.every((id) => byId(d.questions, id)) ? [...new Set(value.map(Number))] : undefined;
  if (typeof value !== "string" || value.length > 500) return undefined;
  if (kind === "type") return [...TYPES, "Vertical mise en ordre"].includes(value) ? value : undefined;
  if (kind === "time") return /^\d\d:[0-5]\d:[0-5]\d$/.test(value) ? value : undefined;
  return value.trim() || null;
}

// Renvoie les champs propres, ou le nom du champ refuse
function clean(d, table, body, partial) {
  const out = {};
  for (const [name, spec] of Object.entries(FIELDS[table])) {
    if (partial && !Object.hasOwn(body, name)) continue;
    out[name] = read(d, spec, body[name]);
    if (out[name] === undefined || (spec.includes("!") && (out[name] === null || out[name].length === 0))) return name;
  }
  return out;
}

function remove(d, table, ids) {
  for (const [child, key] of CHILDREN[table] || []) remove(d, child, d[child].filter((r) => ids.includes(r[key])).map((r) => r.id));
  if (table === "questions") for (const e of d.exercices) e.question_ids = e.question_ids.filter((id) => !ids.includes(id));
  d[table] = d[table].filter((r) => !ids.includes(r.id));
}

const answers = (d, q) => d.reponses.filter((r) => r.question_id === q.id).sort((a, b) => a.ordre - b.ordre || a.id - b.id);
// Une question se joue si elle va avec le type de l'exercice et si elle a de quoi repondre.
const playable = (d, ex) => ex.question_ids.map((id) => byId(d.questions, id)).filter((q) => {
  const list = answers(d, q);
  return ex.type === "QCM" ? q.type === "QCM" && list.some((r) => r.est_correct) : ex.type !== TYPES[2] && q.type === "Mise en Ordre" && list.length > 1;
});

const views = {
  filieres: (d, f) => ({ ...f, modules: d.modules.filter((m) => m.filiere_id === f.id).map((m) => ({ ...m, competences: d.competences.filter((c) => c.module_id === m.id) })) }),
  competences: (d, c) => {
    const module = byId(d.modules, c.module_id);
    return { ...c, module: module && { ...module, filiere: byId(d.filieres, module.filiere_id) } };
  },
  groupes: (d, g) => ({ nombreEtudiants: 0, ...g, nom_Filiere: byId(d.filieres, g.filiere_id)?.nom || "Non défini" }),
  exercices: (d, { question_ids, ...e }) => ({ ...e, competence: byId(d.competences, e.competence_id), questions: question_ids.map((id) => byId(d.questions, id)) }),
};
const view = (d, table, row) => (views[table] ? views[table](d, row) : row);

function catalogue(d, role, method, table, id, query, body) {
  if (method === "GET") {
    if (role === "etudiant" && !["filieres", "modules", "competences"].includes(table)) return refuse("Accès réservé au professeur", 403);
    if (id) return byId(d[table], id) ? [view(d, table, byId(d[table], id))] : NOT_FOUND;
    const filter = table === "modules" ? "filiere_id" : table === "competences" ? "module_id" : null;
    const wanted = filter && query.get(filter);
    return [d[table].filter((r) => !wanted || r[filter] === Number(wanted)).map((r) => view(d, table, r))];
  }
  if (role !== WRITERS[table]) return refuse(`Accès réservé : ${WRITERS[table] === "admin" ? "administrateur" : "professeur"}`, 403);
  if (method === "POST" && !id) {
    if (d[table].length >= 200) return refuse("Cette démo garde 200 éléments par liste.", 429);
    const fields = clean(d, table, body);
    if (typeof fields === "string") return refuse(`Champ invalide : ${fields}`);
    const row = { id: d.next++, ...fields };
    d[table].push(row);
    return [view(d, table, row), 201];
  }
  const row = byId(d[table], id);
  if (!row) return NOT_FOUND;
  if (method === "PUT") {
    const fields = clean(d, table, body, true);
    if (typeof fields === "string") return refuse(`Champ invalide : ${fields}`);
    return [view(d, table, Object.assign(row, fields))];
  }
  if (method === "DELETE") {
    remove(d, table, [row.id]);
    return [{ message: "Supprimé avec succès" }];
  }
  return refuse("Méthode refusée", 405);
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
const average = (list) => Math.round(list.reduce((n, t) => n + t.score, 0) / (list.length || 1));
const best = (list) => Math.max(0, ...list.map((t) => t.score));

// Le navigateur recoit les propositions melangees, sans les bonnes reponses : c'est le serveur qui corrige et qui note.
function start(d, { exercice_id }) {
  const ex = byId(d.exercices, exercice_id);
  if (!ex) return NOT_FOUND;
  const questions = playable(d, ex);
  if (!questions.length) return refuse("Aucune question disponible pour cet exercice.");
  const attempt = {
    id: d.next++, exercice_id: ex.id, exercice_titre: ex.titre, created_at: new Date().toISOString(), score: null, reponses: [],
    questions: questions.map((q) => ({ id: q.id, items: shuffle(answers(d, q).map((r) => r.id)) })),
  };
  // une tentative abandonnee ne sert plus ; on garde les 60 dernieres terminees
  d.tentatives = [...d.tentatives.filter((t) => t.score !== null || t.exercice_id !== ex.id).slice(-59), attempt];
  return [{
    id: attempt.id, titre: ex.titre, type: ex.type,
    questions: attempt.questions.map(({ id, items }) => {
      const q = byId(d.questions, id);
      return { id, title: q.enonce, description: q.description, items: items.map((r, i) => ({ id: i + 1, text: byId(d.reponses, r).contenu })) };
    }),
  }, 201];
}

function answer(d, attempt, { question_id, choix }) {
  const asked = attempt.questions.find((q) => q.id === question_id);
  const q = asked && byId(d.questions, question_id);
  if (!q) return NOT_FOUND;
  if (attempt.score !== null || attempt.reponses.some((r) => r.question_id === q.id)) return refuse("Vous avez déjà répondu à cette question.", 409);
  if (!Array.isArray(choix) || choix.length > 50) return refuse("Champ invalide : choix");
  const text = (id) => byId(d.reponses, id)?.contenu;
  const picked = choix.map((n) => asked.items[n - 1]);
  const list = answers(d, q);
  const qcm = q.type === "QCM";
  // en ordre, on compare les textes : deux elements identiques sont interchangeables
  const statuts = picked.map((id, i) => (qcm ? !!byId(d.reponses, id)?.est_correct : !!list[i] && text(id) === list[i].contenu));
  const estcorrecte = statuts.length === (qcm ? 1 : list.length) && statuts.every(Boolean);
  attempt.reponses.push({ question_id: q.id, estcorrecte });
  const good = qcm ? list.filter((r) => r.est_correct) : list;
  return [{ estcorrecte, statuts, bonnes: good.map((r) => asked.items.indexOf(r.id) + 1), solution: good.map((r) => r.contenu), explication: q.feedback }];
}

function finish(attempt) {
  // une question sans reponse compte zero
  attempt.score ??= Math.round((attempt.reponses.filter((r) => r.estcorrecte).length / attempt.questions.length) * 100);
  return [{ id: attempt.id, exercice_id: attempt.exercice_id, score: attempt.score, questions_count: attempt.questions.length }];
}

function history(d, kind, id) {
  const done = d.tentatives.filter((t) => t.score !== null).reverse()
    .map(({ questions, reponses, ...t }) => ({ ...t, questions_count: questions.length }));
  if (kind === "exercice") {
    const tentatives = done.filter((t) => t.exercice_id === Number(id));
    return [{ tentatives, stats: { total_attempts: tentatives.length, best_score: best(tentatives), average_score: average(tentatives) } }];
  }
  const competence = (t) => byId(d.exercices, t.exercice_id)?.competence_id;
  const kept = done.filter((t) => !kind || (kind === "competence" ? competence(t) : byId(d.competences, competence(t))?.module_id) === Number(id));
  return [[...new Set(kept.map((t) => t.exercice_id))].map((ex) => {
    const group = kept.filter((t) => t.exercice_id === ex);
    return { ...group[0], score: best(group), average_score: average(group), attempt_count: group.length };
  })];
}

function route(d, role, method, path, query, body) {
  const [name, a, b] = path.split("/");
  if (name === "competences" && b === "exercices" && method === "GET") {
    return [d.exercices.filter((e) => e.competence_id === Number(a)).map((e) => ({ id: e.id, titre: e.titre, type: e.type, questions_count: playable(d, e).length }))];
  }
  if (name === "tentatives") {
    if (role !== "etudiant") return refuse("Accès réservé à l'étudiant", 403);
    if (method === "GET") return history(d, a, b);
    if (method !== "POST") return refuse("Méthode refusée", 405);
    if (!a) return start(d, body);
    const attempt = byId(d.tentatives, a);
    if (attempt && b === "reponses") return answer(d, attempt, body);
    if (attempt && b === "terminer") return finish(attempt);
    return NOT_FOUND;
  }
  return Object.hasOwn(ROUTES, name) && b === undefined ? catalogue(d, role, method, ROUTES[name], a, query, body) : NOT_FOUND;
}

// Lit l'espace du visiteur, lance run(d), puis enregistre. Sert aussi a la demo des examens. Renvoie [corps, statut]
export async function inSpace(env, table, seed, user, since, method, run) {
  for (let i = 0; i < 4; i++) {
    const row = await env.DB.prepare(`SELECT rev, data FROM ${table} WHERE space = ? AND at > ?`).bind(user.space, since).first();
    const d = row ? JSON.parse(row.data) : seed();
    const result = run(d);
    if (method === "GET" || result[1] >= 400) return result;

    const data = JSON.stringify(d);
    if (data.length > MAX_SIZE || row?.rev >= MAX_WRITES) return refuse("Votre espace de démonstration est plein. Il sera effacé dans moins de 24 heures.", 429);
    if (!row && (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first()).n >= MAX_SPACES) return refuse("La démo est complète pour aujourd'hui. Revenez demain.", 429);
    // rev : si une autre requete du meme visiteur est passee avant, rien n'est ecrit et on recommence
    const { meta } = row
      ? await env.DB.prepare(`UPDATE ${table} SET data = ?, rev = rev + 1 WHERE space = ? AND rev = ?`).bind(data, user.space, row.rev).run()
      : await env.DB.prepare(`INSERT INTO ${table} (space, at, rev, data) VALUES (?, ?, 1, ?) ON CONFLICT(space) DO UPDATE SET at = excluded.at, rev = 1, data = excluded.data WHERE at <= ?`)
        .bind(user.space, Date.now(), data, since).run();
    if (meta.changes) return result;
  }
  return refuse("Trop de demandes en même temps. Réessayez.", 409);
}

export async function handleNouvlair(env, user, since, method, path, query, body) {
  if (!["etudiant", "prof", "admin"].includes(user.role)) return refuse("Accès refusé", 403);
  return inSpace(env, "demo_nouvlair", seed, user, since, method, (d) => route(d, user.role, method, path, query, body));
}

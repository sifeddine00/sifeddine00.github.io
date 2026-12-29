// Les cinq agents et la detection de fraude du projet FiveLinks (hackathon), reecrits depuis Python.
// Compares aux originaux par compare.mjs (garde hors du depot, comme le code de l equipe). Deux corrections voulues par rapport a eux :
// l'annee du vehicule est complete ("2022", pas "20") et les noms s'arretent a la fin de la ligne.

// Regles Unicode de Python : \b et \d y connaissent les accents et les chiffres arabes, pas en JavaScript.
const W = "[\\p{L}\\p{N}_]";
const re = (source, flags = "") => new RegExp(
  source.replaceAll("\\b", `(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))`).replaceAll("\\d", "\\p{Nd}"), "u" + flags);
const findAll = (pattern, text) => Array.from(text.matchAll(pattern), (m) => m[1] ?? m[0]);

const words = (text) => text.split(/\s+/).filter(Boolean);
const size = (text) => [...text].length;
const count = (text, part) => text.split(part).length - 1;
const float = (n) => (Number.isInteger(n) ? n.toFixed(1) : String(n));
// round() de Python : une egalite exacte va vers le chiffre pair
export function round(n, digits) {
  const scaled = n * 10 ** digits;
  if (Number.isInteger(n * 2 ** (digits + 1)) && Math.abs(scaled % 1) === 0.5) return (2 * Math.round(scaled / 2)) / 10 ** digits;
  return Number(n.toFixed(digits));
}

// ---------------------------------------------------------------- lecture

export function ocrConfidence(text) {
  if (size(text.trim()) < 10) return 0.3;
  let score = 1;
  for (const [pattern, penalty] of [["|", -0.02], ["rn", -0.01], ["[]", -0.02], ["()", -0.01]]) {
    if (text.includes(pattern)) score += penalty;
  }
  const n = words(text).length;
  if (n > 100) score += 0.1;
  else if (n < 10) score -= 0.2;
  if (/\p{Uppercase}/u.test(text) && /\p{Lowercase}/u.test(text)) score += 0.05;
  return round(Math.max(0, Math.min(1, score)), 3);
}

const NOT_NAMES = new Set(("date type number address email phone details information name policy client policyholder full " +
  "national cin id matricule vehicle brand model year registration chassis premium amount coverage status active issued " +
  "authorized signature company stamp morocco insurance provider issuing by of").split(" "));
const CLIENT = re("(?:Full Name|Policyholder|Client Name|Full name|FULL NAME|Nom Complet|Titulaire|Name)\\s*:\\s*([A-Z][A-Za-z\\s\\-]+?)(?:\\s{2,}|,|\\n|$)", "gm");

export function clientName(text) {
  for (const found of findAll(CLIENT, text)) {
    const name = found.trim().replace(/\s+/g, " ")
      .replace(/\s+(National|ID|CIN|Matricule|Date|Address|Email|Phone|National ID).*$/i, "").trim();
    const parts = words(name);
    if (parts.every((p) => NOT_NAMES.has(p.toLowerCase())) || name.length < 5 || name.length >= 60) continue;
    if (parts.length >= 2 && parts.every((p) => p.length > 1)) return name;
  }
  return "";
}

// ---------------------------------------------------------------- fraude

const DANGER = {
  fraud: "fraudulent_content", forgery: "document_tampering", counterfeit: "fake_document", threat: "threatening_content",
  violence: "violent_content", terrorism: "terrorism_content", bomb: "explosive_mention", extort: "extortion_attempt",
  blackmail: "blackmail_attempt",
};
const CONTRADICTIONS = [
  [/(?:approved|compliant)\s+.*(?:rejected|denied)/, "Document Status Contradiction"],
  [/(?:valid|active)\s+.*(?:expired|invalid)/, "Policy Status Contradiction"],
  [/(?:confirmed|verified)\s+.*(?:unconfirmed|unverified)/, "Verification Contradiction"],
];
const MISSING = ["amount|value|total", "name|holder|insured", "date|period|term"]
  .map((label) => new RegExp(`(?:${label})\\s*[:=]?\\s*(?:\\?|n/a|unknown|—|-)`));
const DATE = "(\\d{1,2}[/\\-]\\d{1,2}[/\\-]\\d{2,4})";
const EXPIRY = [
  "expiry\\s*(?:date|d)?\\s*[:=]?\\s*", "expir(?:y|ed)\\s*(?:date|d)?\\s*[:=]?\\s*",
  "exp(?:iry)?\\s*date?\\s*[:=]?\\s*", "(?:until|expires?|valid until)\\s*[:=]?\\s*",
].map((start) => re(start + DATE, "g"));

function chunkFindings(text, index) {
  const lower = text.toLowerCase();
  const findings = [];
  const add = (points, type, severity, details) => findings.push({ points, type, severity, details });
  const dates = findAll(re("\\d{1,2}[/\\-]\\d{1,2}[/\\-]\\d{2,4}", "g"), text);
  const unique = new Set(dates).size;
  if (dates.length > unique && dates.length > 2) add(15, "Date Inconsistency", "medium", `Found ${dates.length} dates with ${unique} unique values`);
  for (const [pattern, details] of CONTRADICTIONS) if (pattern.test(lower)) add(20, "Data Contradiction", "high", details);
  const missing = MISSING.filter((pattern) => pattern.test(lower)).length;
  if (missing >= 2) add(25, "Missing Critical Information", "high", `${missing} critical fields missing or unknown`);
  if (index === 1 && /signature|signed/.test(lower)) add(10, "Signature Anomaly", "medium", "Signature appears in header/first section (unusual location)");
  return findings;
}

// strptime("%m/%d/%Y") puis "%d/%m/%Y", avec / ou - : une des lectures possibles est-elle trop ancienne ?
function isOld(date, now) {
  const m = date.match(/^(\d{1,2})([/-])(\d{1,2})\2(\d{4})$/);
  return !!m && [[m[1], m[3]], [m[3], m[1]]].some(([month, day]) => {
    const d = new Date(Date.UTC(m[4], month - 1, day));
    return d.getUTCMonth() === month - 1 && d.getUTCDate() === Number(day) && d.getTime() < now - 180 * 864e5;
  });
}

export function detectFraud(text, now = Date.now()) {
  const r = { is_suspicious: false, risk_level: "safe", manipulation_score: 0, fraud_indicators: [], danger_flags: [], recommendations: [] };
  if (size(text) < 10) return r;
  const lower = text.toLowerCase();
  const indicate = (points, type, severity, details, action = "Manual review recommended") => {
    r.manipulation_score += points;
    r.fraud_indicators.push({ type, severity, details, action });
  };

  for (const [keyword, category] of Object.entries(DANGER)) {
    const at = lower.indexOf(keyword);
    if (at < 0) continue;
    const from = size(lower.slice(0, at));
    const context = [...text].slice(Math.max(0, from - 40), from + 80).slice(0, 100).join("").replaceAll("\n", " ");
    r.danger_flags.push({ keyword, category, severity: "high", context });
    r.manipulation_score += 25;
  }

  const lines = text.split("\n");
  const per = Math.max(1, Math.floor(lines.length / 3));
  const scores = [1, 2, 3].map((i) => {
    const findings = chunkFindings(lines.slice((i - 1) * per, i === 3 ? undefined : i * per).join("\n"), i);
    for (const f of findings) indicate(f.points, f.type, f.severity, `[Chunk ${i}] ${f.details}`);
    return findings.reduce((sum, f) => sum + f.points, 0);
  });
  const worst = Math.max(...scores);
  if (worst > 0) r.is_suspicious = true;
  if (worst >= 20) r.risk_level = "high";
  else if (worst >= 15) r.risk_level = "medium";

  const expired = EXPIRY.flatMap((pattern) => findAll(pattern, lower)).find((date) => isOld(date, now));
  if (expired) {
    indicate(20, "Document Validity", "medium", `Policy expired on ${expired} (more than 6 months ago)`, "Requires manual review");
    r.is_suspicious = true;
    r.risk_level = "medium";
  }

  const seen = new Map();
  for (const line of lines.map((l) => l.trim())) if (size(line) > 15) seen.set(line, (seen.get(line) || 0) + 1);
  const repeated = [...seen.values()].filter((n) => n > 2).length;
  if (repeated) indicate(20, "excessive_repetition", repeated >= 5 ? "high" : "medium", `${repeated} lines repeated 3+ times`);

  const n = words(text).length;
  if (n < 15) indicate(10, "suspiciously_short", "medium", `Document only ${n} words`, "Verify document completeness");
  const special = (text.match(/[^\p{L}\p{N}\s]/gu) || []).length / size(text);
  if (special > 0.2) indicate(10, "unusual_characters", "medium", `${round(special * 100, 1).toFixed(1)}% special characters (expected <15%)`, "Check for OCR errors or document damage");
  const large = findAll(re("\\b\\d{6,}\\b", "g"), text).length;
  if (large > 10) indicate(5, "suspicious_numbers", "low", `Found ${large} large numbers`, "Verify financial amounts and dates");
  if (["amount: 0", "value: 0", "total: 0"].some((zero) => lower.includes(zero))) {
    indicate(15, "zero_amounts", "medium", "Zero values found where amounts expected", "Verify document authenticity");
  }

  const say = (...lines) => r.recommendations.push(...lines);
  if (r.risk_level === "medium") say("⚠️ Caution: Document has been flagged - Manual review recommended");
  else if (r.risk_level === "high") say("🚨 ALERT: High-risk document - Escalate to compliance officer");
  else if (r.manipulation_score >= 50 || r.danger_flags.length) {
    r.risk_level = "high";
    r.is_suspicious = true;
    say("🚨 ALERT: High-risk document - Escalate to compliance officer", "- Verify document source and chain of custody", "- Request original physical document");
  } else if (r.manipulation_score >= 25) {
    r.risk_level = "medium";
    r.is_suspicious = true;
    say("⚠️ Caution: Document has potential issues - Manual review recommended", "- Inspect problematic areas manually");
  } else say("✓ Document appears safe - Proceed with normal workflow");
  return r;
}

// ---------------------------------------------------------------- agents

function intake(text) {
  const issues = [];
  let score = 1;
  if (size(text.trim()) < 50) { issues.push("Insufficient document content"); score *= 0.5; }
  const n = words(text).length;
  if (n < 20) { issues.push("Too few words in document"); score *= 0.7; }
  const errors = ["|", "¡", "¿", "€", "£"].reduce((sum, c) => sum + count(text, c), 0);
  if (errors > 10) { issues.push(`High OCR error rate (${errors} errors detected)`); score *= 0.8; }
  if (/scan|image/.test(text.toLowerCase())) score *= 0.95;
  const q = round(score, 2);
  return {
    reasoning: `Document quality assessment based on OCR confidence, word count (${n} words), and error patterns. Found ${issues.length} quality issues.`,
    conclusion: `Document is ${score >= 0.7 ? "suitable for processing" : "not suitable for automated processing"} with quality score ${float(q)}`,
    confidence: q,
    toon: {
      agent: "intake", q_score: q, readability: score >= 0.8 ? "high" : score >= 0.5 ? "medium" : "low", word_count: n, iss: issues,
      rec: score >= 0.9 ? "Proceed to classification" : score >= 0.7 ? "Proceed with caution - some quality issues"
        : score >= 0.5 ? "Consider document reprocessing or manual review" : "Document quality insufficient - require resubmission",
      toks_est: Math.floor(size(text) / 4),
    },
  };
}

const TYPES = {
  passport: [["passport", "country", "surname", "given name", "nationality"], "Requires identity verification"],
  driver_license: [["driving", "license", "operator", "class", "endorsement"], "Verify driving record"],
  insurance_policy: [["policy", "premium", "coverage", "insured", "beneficiary"], "Extract policy details"],
  id_card: [["identification", "id", "citizen", "resident", "national"], "Verify with issuing authority"],
  utility_bill: [["account", "amount due", "bill", "service", "meter"], "Verify account holder"],
  bank_statement: [["statement", "account", "balance", "transaction", "bank"], "Extract transaction history"],
  invoice: [["invoice", "amount", "payment", "service", "total"], "Extract payment terms"],
  contract: [["agreement", "signature", "parties", "terms", "conditions"], "Review terms and conditions"],
};

function classification(text) {
  const lower = text.toLowerCase();
  const scores = Object.entries(TYPES).map(([type, [patterns]]) => [type, patterns.filter((p) => lower.includes(p)).length / patterns.length]);
  const [best, score] = scores.reduce((a, b) => (b[1] > a[1] ? b : a));
  const type = score ? best : "unknown";
  const matched = scores.filter(([, s]) => s > 0.3).map(([t]) => t);
  const title = type.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  return {
    reasoning: `Classification based on pattern matching against 8 document types. Found ${matched.length} matching categories.`,
    conclusion: score ? `Document is most likely a ${title}` : "Document type could not be determined",
    confidence: round(score, 2),
    toon: { agent: "classification", dtype: type, conf: round(score, 2), matched, rec: score ? TYPES[type][1] : "Manual review recommended" },
  };
}

const COMPANIES = ["atlas", "allianz", "axa", "generali", "maroc", "mamda", "daman"];
const FIELDS = {
  policy_details: {
    policy_number: "(?:policy\\s*(?:number|no|n°|#)\\s*:?\\s*)([A-Z0-9\\-\\/]+)",
    policy_date: "(?:policy\\s*date|effective\\s*date)\\s*:?\\s*(\\d{1,2}[\\/\\-]\\d{1,2}[\\/\\-]\\d{4})",
    expiry_date: "(?:expiry\\s*date|expiration|expires)\\s*:?\\s*(\\d{1,2}[\\/\\-]\\d{1,2}[\\/\\-]\\d{4})",
    premium: "(?:premium|amount\\s*due)\\s*:?\\s*\\$?([\\d,\\.]+)",
    coverage_amount: "(?:coverage|sum\\s*insured|liability\\s*limit)\\s*:?\\s*\\$?([\\d,\\.]+)",
  },
  insured_information: {
    insured_name: "(?:insured|policyholder|assured)\\s*(?:name)?\\s*:?\\s*([A-Z][a-z]+(?:\\s+[A-Z][a-z]+)*)",
    insured_address: "(?:address|location)\\s*:?\\s*([^,\\n]+(?:,\\s*[^,\\n]+)*)",
  },
  vehicle_information: {
    vehicle_make: "(?:make|manufacturer|brand)\\s*:?\\s*([A-Z][a-z]+)",
    vehicle_model: "(?:model)\\s*:?\\s*([A-Z0-9][a-z0-9\\s]*)",
    vehicle_year: "(?:year|manufacturing)\\s*:?\\s*((?:19|20)\\d{2})",
    license_plate: "(?:license\\s*plate|registration|plate\\s*no)\\s*:?\\s*([A-Z0-9\\-]+)",
    vin: "(?:vin|chassis\\s*no|serial)\\s*:?\\s*([A-Z0-9]{17}|[A-Z0-9]{10,})",
  },
};
const COVERAGE = {
  liability: /third\s*party\s*liability|liability\s*insurance/, collision: /collision/, comprehensive: /comprehensive|all\s*risk/,
  property_damage: /property\s*damage/, bodily_injury: /bodily\s*injury/, medical: /medical\s*payments|med\s*pay/,
};
const GENERIC = {
  email: re("\\b[A-Za-z0-9._%+\\-]+@[A-Za-z0-9.\\-]+\\.[A-Z\\|a-z]{2,}\\b", "g"),
  phone: re("\\b\\d{3}[\\-.]?\\d{3}[\\-.]?\\d{4}\\b", "g"),
  date: re("\\b\\d{1,2}[\\-/]\\d{1,2}[\\-/]\\d{2,4}\\b", "g"),
  amount: re("\\$[\\d,]+\\.?\\d{0,2}|(?<!\\d)\\d+\\s*(?:USD|EUR|MAD)", "g"),
  account_number: re("[Aa]ccount[:\\s]+([A-Z0-9]{8,})", "g"),
};
const SCORES = { policy_details: 0.85, insured_information: 0.88, vehicle_information: 0.82 };

function extraction(text, type, client) {
  const data = {};
  const scores = {};
  const add = (name, value, score) => { data[name] = value; scores[name] = score; };
  if (type === "insurance_policy") {
    const lower = text.toLowerCase();
    const company = COMPANIES.find((c) => lower.includes(c));
    if (company) add("insurance_company", company.toUpperCase(), 0.95);
    for (const [group, patterns] of Object.entries(FIELDS)) {
      const found = {};
      for (const [field, pattern] of Object.entries(patterns)) {
        const [value] = findAll(re(pattern, "gi"), text);
        if (value) found[field] = value.split("\n")[0].trim();
      }
      if (Object.keys(found).length) add(group, found, SCORES[group]);
    }
    const coverage = Object.fromEntries(Object.entries(COVERAGE).filter(([, p]) => p.test(lower)).map(([k]) => [k, true]));
    if (Object.keys(coverage).length) add("coverage_types", coverage, 0.9);
  }
  if (client) add("client_name", client, 0.95);
  for (const [name, pattern] of Object.entries(GENERIC)) {
    const [value] = findAll(pattern, text);
    if (value && !(name in data)) add(name, value, 0.9);
  }
  const company = words((data.insurance_company || "").toLowerCase());
  const names = findAll(re("\\b[A-Z][a-z]+(?:\\s+[A-Z][a-z]+)\\b", "g"), text)
    .filter((n) => n.toLowerCase() !== client.toLowerCase() && !company.includes(n.toLowerCase()));
  if (names.length) add("names", names.slice(0, 5), 0.85);

  const all = Object.values(scores);
  const n = all.length;
  const average = n ? round(all.reduce((a, b) => a + b, 0) / n, 2) : 0;
  return {
    reasoning: `Extracted ${n} fields using pattern matching and natural language analysis.`,
    conclusion: `Successfully extracted ${n} key data points with average confidence ${float(average)}`,
    confidence: average,
    toon: { agent: "extraction", data, scores, field_count: n },
  };
}

const RULES = {
  email: (v) => (/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}$/.test(v) ? [] : ["Failed pattern validation"]),
  phone: (v) => (re("^\\d{3}[\\-.]?\\d{3}[\\-.]?\\d{4}$").test(v) ? [] : ["Failed pattern validation"]),
  date: () => [],
  account_number: (v) => (v.length > 20 ? ["Value too long (max: 20)"] : []), // 8 caracteres au moins : garanti par l'extraction
};

function validation(data) {
  const results = {};
  const issues = [];
  let score = 1;
  for (const [field, value] of Object.entries(data)) {
    if (!(field in RULES)) continue;
    const errors = RULES[field](String(value));
    issues.push(...errors.map((e) => `${field}: ${e}`));
    results[field] = { valid: !errors.length, score: errors.length ? 0.5 : 1 };
    if (errors.length) score *= 0.8;
  }
  const ok = !issues.length;
  return {
    reasoning: `Validated ${Object.keys(results).length} extracted fields against 4 compliance rules.`,
    conclusion: `Data is ${ok ? "compliant" : "non-compliant"} with ${issues.length} validation issues found.`,
    confidence: round(score, 2),
    toon: { agent: "validation", compl: ok, c_score: round(score, 2), results, iss: issues },
  };
}

const ACTIONS = {
  approved: "Process document immediately", review: "Assign to human reviewer", reject: "Request document resubmission with corrections",
};

function decision(stages) {
  const q = stages.intake.toon.q_score;
  const c = stages.classification.toon.conf;
  const { c_score: v, compl } = stages.validation.toon;
  const score = q * 0.2 + c * 0.2 + v * 0.6;
  const [dec, explain] = score >= 0.85 && compl ? ["approved", "Document passed all checks with high confidence"]
    : score >= 0.7 ? ["review", "Document requires human review due to moderate confidence levels"]
      : score >= 0.5 ? ["reject", "Document has multiple issues requiring resubmission"]
        : ["reject", "Document quality or compliance issues prevent approval"];
  return {
    reasoning: `Final decision based on weighted scores: intake (${q.toFixed(2)}) 20%, classification (${c.toFixed(2)}) 20%, validation (${v.toFixed(2)}) 60%.`,
    conclusion: `Recommend ${dec.toUpperCase()} - ${explain}`,
    confidence: round(score, 2),
    toon: { agent: "decision", dec, explain, conf: round(score, 2), rec: ACTIONS[dec], summary: { intake: q, classification: c, compliance: compl, validation: v } },
  };
}

// null : trop peu de texte (l'original s'arrete aussi apres le premier agent)
export function runWorkflow(text, client) {
  const stages = { intake: intake(text) };
  if (stages.intake.toon.q_score < 0.5) return null;
  stages.classification = classification(text);
  stages.extraction = extraction(text, stages.classification.toon.dtype, client);
  stages.validation = validation(stages.extraction.toon.data);
  stages.decision = decision(stages);
  return stages;
}

// Les mots du document sur lesquels chaque agent s'appuie, pour les montrer sur l'image.
export function evidence(text, stages) {
  const lower = text.toLowerCase();
  const { dtype } = stages.classification.toon;
  const { data } = stages.extraction.toon;
  const lines = text.split("\n");
  const per = Math.max(1, Math.floor(lines.length / 3));
  const clues = Object.keys(DANGER).filter((k) => lower.includes(k));
  for (const i of [1, 2, 3]) { // memes trois parties que detectFraud
    const chunk = lines.slice((i - 1) * per, i === 3 ? undefined : i * per).join("\n").toLowerCase();
    clues.push(...CONTRADICTIONS.map(([p]) => chunk.match(p)?.[0]));
    const missing = MISSING.map((p) => chunk.match(p)?.[0]).filter(Boolean);
    if (missing.length >= 2) clues.push(...missing);
    if (i === 1) clues.push(chunk.match(/signature|signed/)?.[0]);
  }
  clues.push(lower.match(/(?:amount|value|total): 0/)?.[0], EXPIRY.flatMap((p) => findAll(p, lower)).find((d) => isOld(d, Date.now())));
  return {
    classification: dtype === "unknown" ? [] : TYPES[dtype][0].filter((p) => lower.includes(p)),
    extraction: Object.values(data).flatMap((v) => (typeof v === "object" ? Object.values(v) : v)).filter((v) => typeof v === "string"),
    validation: Object.keys(stages.validation.toon.results).map((field) => data[field]),
    fraud: clues.filter(Boolean),
  };
}

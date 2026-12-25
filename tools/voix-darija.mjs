#!/usr/bin/env node
/**
 * Records the Darija voice of the guided tour (assets/audio/tour/ar/NN.mp3)
 * with ElevenLabs. Run it on your own computer:
 *
 *   node tools/voix-darija.mjs                 compare voices, then record the missing clips
 *   node tools/voix-darija.mjs voice=ID 4 7    record clips 4 and 7 again with the same voice
 *   node tools/voix-darija.mjs library         use a voice from the ElevenLabs library (paid plan only)
 *
 * The key is asked for each time and never saved: only the MP3 files go online.
 */
import { mkdir, writeFile, access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets", "audio", "tour", "ar");
const API = "https://api.elevenlabs.io";
const MODEL = "eleven_v4";

// Same order as STEPS in js/assistant.js. Written as it is said: numbers in
// Darija words, no symbols. The captions on screen keep the short form.
const LINES = [
  "مرحبا بيك! أنا المساعد ديال سيف الدين. غادي نورّيك البورتفوليو ديالو، جزء بجزء.",
  "بالأرقام: وصل للطوب خمسة من خمسة وتمانين فالهاكاثون ديال Capgemini، دار ربعة ديال المشاريع، كيخدم بأكثر من خمسطاش تكنولوجيا، ودوّز جوج ستاجات فالشركات.",
  "سيف الدين ديفلوبور full stack من الدار البيضاء. فضولي، منظم وكيعرف يخدم بوحدو، وكيقلب على خدمة فين يبيّن المهارات ديالو فمشاريع جديدة.",
  "من الناحية التقنية كيغطي كلشي: React و JavaScript و Bootstrap للواجهة، Spring Boot و Laravel و Node.js و PHP للسيرفر، و PostgreSQL و MySQL و MongoDB و Oracle للداتا.",
  "وكيعرف حتى الأدوات: Git و Docker و CI CD، الأمان ب Keycloak و OAuth و JWT، والداتا ب Python و Power BI و OCR والأنظمة multi-agents.",
  "كيهضر العربية، الفرنسية مزيان، والإنجليزية.",
  "أول مشروع هو الستاج ديال آخر العام: منصة ديال مراقبة الامتحانات. كتنظم الحراسة أوتوماتيكيا، كتوزع المراقبين، وكتبّع كلشي مباشرة، ب React و Spring Boot و Keycloak و PostgreSQL.",
  "فالهاكاثون ديال Capgemini، الفريق ديالو صاوب حل multi-agents كيقرا الوثائق، كيصنفها، كيخرج منها المعلومات وكيتأكد منها بوحدو، ب OCR. والنتيجة: وصلو للفينال، طوب خمسة من خمسة وتمانين.",
  "فواحد الستاج، طوّر منصة ديال الوصفات الطبية كتخرّج الـ PDF أوتوماتيكيا، ب React و Laravel و MySQL.",
  "ومشروع ديال القراية: منصة ديال التعلم فيها الدروس، التمارين والإحصائيات ديال التقدم، ب React و Spring Boot و MySQL.",
  "دابا المسار ديالو. فألفين وستة وعشرين دار الستاج ديال آخر العام فكلية العلوم بن مسيك، على المنصة ديال مراقبة الامتحانات.",
  "فبداية ألفين وستة وعشرين شارك فالهاكاثون ديال الذكاء الاصطناعي عند Capgemini المغرب مع الفريق FiveLinks، ووصلو للطوب خمسة من خمسة وتمانين.",
  "فألفين وربعة وعشرين دار ستاج فالدار البيضاء على المنصة ديال الوصفات الطبية، ب React و Laravel.",
  "من جهة القراية، كيكمّل إجازة مهنية فتطوير البرمجيات ف Supemir.",
  "وقبل: دبلوم تقني متخصص فالتطوير الرقمي ف ISTAG، شعبة web full stack، وباك دولي علوم فيزيائية.",
  "ودابا نوبتك! كتب ليه هنا ولا خلّي ليه ميساج، كيجاوب بزربة.",
];

/* ---------- questions ---------- */
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
const answers = rl[Symbol.asyncIterator]();
let hidden = false;
const echo = rl._writeToOutput?.bind(rl);
if (echo) rl._writeToOutput = (s) => { if (!hidden) echo(s); };
async function ask(question, secret = false) {
  process.stdout.write(question);
  hidden = secret;
  const { value, done } = await answers.next();
  hidden = false;
  if (secret) process.stdout.write("\n");
  if (done) throw new Error("Stopped.");
  return value.trim();
}
// opens a file or a link with the default Windows program
const play = (target) => { if (process.stdin.isTTY) spawn("explorer.exe", [target], { stdio: "ignore", detached: true }).unref(); };

/* ---------- ElevenLabs ---------- */
let key;
async function call(url, body) {
  const res = await fetch(API + url, {
    method: body ? "POST" : "GET",
    headers: { "xi-api-key": key, ...(body && { "Content-Type": "application/json" }) },
    body: body && JSON.stringify(body),
  });
  if (res.ok) return res;
  const { detail } = await res.json().catch(() => ({}));
  throw new Error(`ElevenLabs refused (${res.status}): ${detail?.message || JSON.stringify(detail) || res.statusText}`);
}

// Library voices are blocked for scripts on the free plan. Two kinds still work:
// new voices designed from a description, and ElevenLabs' own default voices.
const DESCRIPTION = "Native Moroccan Arabic, Darija from Casablanca (not Modern Standard Arabic, not Egyptian, not Gulf). Male, 25-30. Studio quality. Persona: friendly young guide. Emotion: warm, welcoming, confident. Clear, natural voice at a relaxed conversational pace, close to the microphone, no background noise.";
const SAMPLE = `${LINES[0]} ${LINES[15]}`; // a design needs 100 characters or more

async function compareVoices() {
  for (;;) {
    console.log("Making the voices to compare, about a minute...");
    const list = [];
    try {
      const { previews } = await (await call("/v1/text-to-voice/design", { voice_description: DESCRIPTION, model_id: "eleven_ttv_v4", text: SAMPLE })).json();
      previews.forEach((p, i) => list.push({ name: `Designed Moroccan voice ${i + 1}`, generated: p.generated_voice_id, type: p.media_type, audio: p.audio_base_64 }));
    } catch (e) { console.log(`Designed voices: ${e.message}`); }
    try {
      const { voices } = await (await call("/v2/voices?voice_type=default&page_size=100")).json();
      const arabic = (v) => (v.verified_languages || []).some((l) => l.language === "ar");
      for (const v of voices.sort((a, b) => arabic(b) - arabic(a)).slice(0, 3)) {
        const res = await speech(v.voice_id, SAMPLE);
        list.push({ name: v.name, id: v.voice_id, type: "audio/mpeg", audio: Buffer.from(await res.arrayBuffer()).toString("base64") });
      }
    } catch (e) { console.log(`Default voices: ${e.message}`); }
    if (!list.length) throw new Error("No voice could be made with this key.");

    const page = path.join(os.tmpdir(), "voix-darija.html");
    const safe = (x) => String(x).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    await writeFile(page, `<!doctype html><meta charset="utf-8"><title>Darija voices</title><body style="font:18px system-ui;max-width:600px;margin:40px auto"><h1>Which voice?</h1>${list.map((v, i) => `<h3>${i + 1}. ${safe(v.name)}</h3><audio controls src="data:${safe(v.type)};base64,${safe(v.audio)}"></audio>`).join("")}`);
    list.forEach((v, i) => console.log(`${String(i + 1).padStart(3)}. ${v.name}`));
    console.log(`Listen to them on the page that opens: ${page}`);
    play(page);
    for (;;) {
      const a = await ask("\nType the number of the voice you like, 'm' for new voices (uses more credits), or 'q' to stop: ");
      if (/^q/i.test(a)) throw new Error("Stopped. Nothing was recorded.");
      if (/^m/i.test(a)) break;
      const v = list[Number(a) - 1];
      if (!v) { console.log("Please type a number from the list."); continue; }
      if (v.id) return v.id;
      if (!/^y/i.test(await ask(`Save "${v.name}" in your ElevenLabs account and use it? (y/n) `))) continue;
      try {
        return (await (await call("/v1/text-to-voice", { voice_name: "Guide Darija", voice_description: DESCRIPTION, generated_voice_id: v.generated })).json()).voice_id;
      } catch (e) { console.log(`${e.message}\nPlease choose another voice.`); }
    }
  }
}

async function moroccanVoices() {
  const found = new Map();
  for (const q of ["language=ar&locale=ar-MA", "language=ar&accent=moroccan", "search=darija", "search=moroccan"]) {
    const { voices } = await (await call(`/v1/shared-voices?page_size=30&${q}`)).json();
    for (const v of voices) if (/darija|morocc|maroc|ar-MA/i.test([v.name, v.accent, v.locale, v.description].join(" "))) found.set(v.voice_id, v);
  }
  return [...found.values()];
}

async function chooseVoice() {
  const voices = await moroccanVoices();
  if (!voices.length) throw new Error("No Moroccan voice found in the ElevenLabs library.");
  voices.forEach((v, i) => console.log(`${String(i + 1).padStart(3)}. ${v.name}  (${v.gender}, ${v.free_users_allowed ? "free plan allowed" : "paid plan only"})`));
  for (;;) {
    const a = await ask("\nType 'l 3' to listen to voice 3, or '3' to choose it: ");
    const v = voices[Number(a.replace(/^l\s*/i, "")) - 1];
    if (!v) { console.log("Please type a number from the list."); continue; }
    if (/^l/i.test(a)) { if (v.preview_url) play(v.preview_url); else console.log("This voice has no sample."); continue; }
    if (!v.is_added_by_user) {
      if (!/^y/i.test(await ask(`Add "${v.name}" to your ElevenLabs voices and use it? (y/n) `))) continue;
      try {
        return (await (await call(`/v1/voices/add/${v.public_owner_id}/${v.voice_id}`, { new_name: v.name })).json()).voice_id;
      } catch (e) { console.log(`${e.message}\nPlease choose another voice.`); continue; }
    }
    return v.voice_id;
  }
}

const file = (n) => path.join(OUT, `${String(n).padStart(2, "0")}.mp3`);
const speech = (voice, text) => call(`/v1/text-to-speech/${voice}?output_format=mp3_44100_64`, { text, model_id: MODEL, language_code: "ar" });
async function record(voice, n) {
  const res = await speech(voice, LINES[n - 1]);
  await writeFile(file(n), Buffer.from(await res.arrayBuffer()));
  console.log(`  ${n}/${LINES.length} saved`);
}

/* ---------- run ---------- */
async function main() {
  const args = process.argv.slice(2);
  const library = args.includes("library");
  const known = args.find((a) => a.startsWith("voice="))?.slice(6);
  const again = args.filter((a) => a !== "library" && !a.startsWith("voice=")).map(Number);
  if (again.some((n) => !LINES[n - 1])) throw new Error(`Clip numbers go from 1 to ${LINES.length}.`);
  const todo = [];
  for (let n = 1; n <= LINES.length; n++) {
    const exists = await access(file(n)).then(() => true, () => false);
    if (again.length ? again.includes(n) : !exists) todo.push(n);
  }
  if (!todo.length) { console.log("All the clips are already recorded."); return; }

  key = await ask("Paste your ElevenLabs key (it stays invisible), then press Enter: ", true);
  if (!key) throw new Error("No key given.");
  const voice = known || await (library ? chooseVoice : compareVoices)();
  await mkdir(OUT, { recursive: true });

  // one clip first: don't spend the credits on a voice that sounds wrong
  const [first, ...rest] = todo;
  await record(voice, first);
  play(file(first));
  if (rest.length) {
    const chars = rest.reduce((sum, n) => sum + LINES[n - 1].length, 0);
    if (!/^y/i.test(await ask(`Does it sound right? Record the other ${rest.length} clips (about ${chars} characters)? (y/n) `))) {
      console.log(`Stopped. To try another voice from the start: node tools/voix-darija.mjs ${todo.join(" ")}`);
      return;
    }
    for (const n of rest) await record(voice, n);
  }
  console.log(`Done. To record a clip again with this voice, for example clip 4:\n  node tools/voix-darija.mjs voice=${voice} 4`);
}
main().catch((e) => { console.error(`\n${e.message}`); process.exitCode = 1; }).finally(() => rl.close());

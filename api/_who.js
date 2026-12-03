// Who Freya is talking to. The owner (Eesah) keeps his personal context exactly as before; every other account
// gets the same engine with his name, his work (JSE) and his masjid taken out, so nothing of his leaks into
// their prompts, questions or replies.
const { current, isOwner } = require('./_db');

const first = () => { const c = current() || {}; return c.first || (c.name ? String(c.name).split(/\s+/)[0] : 'there'); };
const name = () => (isOwner() ? 'Eesah' : first());

// he/him/his -> the person's first name (reads naturally and works for anyone). Exported for tests.
const N = () => { const f = first(); return f === 'there' ? 'the user' : f; }, NU = () => N().toUpperCase();
const PRONOUNS = [
  [/\bhimself\b/g, () => 'themselves'], [/\bHimself\b/g, () => 'Themselves'], [/\bHIMSELF\b/g, () => 'THEMSELVES'],
  [/\b[Hh]e's\b/g, () => N() + "'s"], [/\b[Hh]e'd\b/g, () => N() + ' would'], [/\b[Hh]e'll\b/g, () => N() + ' will'],
  [/\bhis\b/g, () => N() + "'s"], [/\bHis\b/g, () => N() + "'s"], [/\bHIS\b/g, () => NU() + "'S"],
  [/\bhim\b/g, () => N()], [/\bHim\b/g, () => N()], [/\bHIM\b/g, () => NU()],
  [/\bhe\b/g, () => N()], [/\bHe\b/g, () => N()], [/\bHE\b/g, () => NU()]
];
const RULES = [
  [/Paramvir Bhambra,? who goes by Eesah/g, () => first()],
  [/Paramvir Bhambra/g, () => first()],
  [/\(Paramvir Bhambra\)/g, () => ''],
  [/\s*\(he is COO of JSE Academic\)/g, () => ''],
  [/he is COO of JSE Academic \(UK\)\.\s*/g, () => ''],
  [/,? for JSE and for your career/g, () => ' and for your career'],
  [/Tell me about your role at JSE Academic as you see it/g, () => 'Tell me about your work or studies as you see them'],
  [/the three biggest goals for JSE/g, () => 'the three biggest goals for your work'],
  [/held JSE, or you, back/g, () => 'held you back'],
  [/alignment with JSE goals/g, () => 'alignment with your goals'],
  [/JSE goals/g, () => 'work goals'],
  [/JSE Academic/g, () => 'their work'],
  [/\bJSE\b/g, () => 'work'],
  [/MahmudSabir \/ Al Furqan Masjid, Tyseley/g, () => 'their local masjid'],
  [/MahmudSabir \(Al Furqan\) Masjid, Tyseley/g, () => 'the masjid'],
  [/Islamic values matter to him; be respectful\./g, () => 'Respect their values and beliefs.'],
  [/a Muslim man \(Eesah\)/g, () => 'a Muslim (' + first() + ')'],
  [/Mind & Deen/g, () => 'Mind'],
  [/headspace and deen/g, () => 'headspace'],
  [/Values, deen, character, lifestyle/g, () => 'Values, character, lifestyle'],
  [/\bEesah's\b/g, () => first() + "'s"],
  [/\bEESAH\b/g, () => first().toUpperCase()],
  [/\bEesah\b/g, () => first()],
  // Gender-neutral for everyone but the owner: no "he/him/his" about the person Freya is talking to.
  [/\bhigh value man\b/g, () => 'high value person'],
  [/\bMuslim man\b/g, () => 'Muslim'],
  [/\bMind & Deen\b/g, () => 'Mind'] // Deen lives behind the home Salah button (Islamic Mode), not in Life
];
function personalize(text) {
  if (isOwner() || typeof text !== 'string') return text;
  let t = text;
  for (const [re, f] of RULES) t = t.replace(re, f);
  return t;
}
// he/him/his -> their first name. ONLY for app-written text (instructions, tool descriptions, cues), never for
// anything that carries the user's own words or memories.
function neutral(text) {
  if (isOwner() || typeof text !== 'string') return text;
  let t = personalize(text);
  for (const [re, f] of PRONOUNS) t = t.replace(re, f);
  return t;
}
function neutralAll(v) {
  if (isOwner()) return v;
  if (typeof v === 'string') return neutral(v);
  if (Array.isArray(v)) return v.map(neutralAll);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'name' || k === 'type' || k === 'enum' ? x : neutralAll(x)]));
  return v;
}
// Leads every Gemini prompt for other accounts: the shared instructions were first written about the owner.
const genderNote = () => isOwner() ? '' : `NOTE: you are working for ${N()}, a NEURO user. Never assume their gender: refer to them as ${N()} or "they/them", never "he/him/his" or "she/her" unless they have told you. Any "he/him/his" in the instructions below just means ${N()}.`;
// Deep-apply to prompt parts / plain objects of strings.
function personalizeAll(v) {
  if (isOwner()) return v;
  if (typeof v === 'string') return personalize(v);
  if (Array.isArray(v)) return v.map(personalizeAll);
  if (v && typeof v === 'object' && !v.inlineData && !v.inline_data) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, personalizeAll(x)]));
  return v;
}
module.exports = { first, name, personalize, personalizeAll, neutral, neutralAll, genderNote, PRONOUNS };

// Brand check: plain-language rules for how presentations should sound and read.
//
// Pure functions with no page code, used by the page (embedded into index.html by `npm run sync`)
// and by the tests. The word lists below are also written into the AI's writing rules
// (prompts/system.txt), so the AI is told exactly what this check looks for.
//
// What it does:
//   autoFixDeck(deck)   quietly tidies mechanical things (exclamation marks, emoji, curly quotes, stray periods)
//   checkDeck(deck, {request})  lists what is left, each with a plain explanation and a severity:
//        "fix"   a rule about voice or structure is broken
//        "check" a fact worth double-checking (a number or quote that wasn't in the request, a Sunday, an endorsement claim)
//        "fill"  [bracketed] text still needs to be filled in
//        "tip"   optional polish
//
// The sources for these rules are docs/brand-brief.md and docs/official-site-tokens.md.

const LEXICON = {
  hype: ['amazing', 'awesome', 'incredible', 'unbelievable', 'mind-blowing', 'jaw-dropping', 'game-changing', 'game changer', 'revolutionary',
    'world-class', 'best-in-class', 'cutting-edge', 'next-level', 'supercharge', 'unleash', 'crush it', 'epic', 'blow your mind', 'second to none', 'unparalleled', 'unmatched'],
  jargon: ['synergy', 'synergies', 'synergize', 'leverage', 'leveraging', 'utilize', 'utilizing', 'circle back', 'touch base', 'bandwidth',
    'low-hanging fruit', 'move the needle', 'deep dive', 'ideate', 'paradigm', 'value-add', 'take it offline', 'going forward', 'at the end of the day', 'actionable', 'learnings'],
  pressure: ['no excuses', 'failure is not an option', "don't miss out", 'last chance', 'hurry', 'act now', 'or else', 'whatever it takes', 'at all costs'],
  puns: ['eat mor', 'chikin', 'moo-ving', 'mooving', 'udderly', 'cluck', 'clucking', 'poultry in motion', 'egg-cellent', 'eggs-cellent', 'fowl', 'chick-tastic', 'hen-ergy'],
  slang: ['lit', 'vibes', 'slay', 'no cap', 'yeet', 'bruh', 'lowkey', 'highkey', 'squad goals'],
  insults: ['lazy', 'careless', 'sloppy', 'stupid', 'dumb', 'idiot', 'useless', 'pathetic'],
};

// Plainer words to suggest for jargon.
const PLAIN = {
  utilize: 'use', utilizing: 'using', leverage: 'use', leveraging: 'using', synergy: 'teamwork', synergies: 'teamwork', synergize: 'work together',
  'circle back': 'follow up', 'touch base': 'check in', bandwidth: 'time', 'low-hanging fruit': 'easy wins', 'move the needle': 'make a difference',
  'deep dive': 'closer look', ideate: 'brainstorm', paradigm: 'approach', 'value-add': 'benefit', 'take it offline': 'talk after', 'going forward': 'from now on',
  actionable: 'useful', learnings: 'lessons',
};

const ACRONYMS = new Set(['FIFO', 'HACCP', 'OSHA', 'USDA', 'FDA', 'COVID', 'SOPS', 'KPIS', 'SMART', 'NPS', 'ASAP']);
const SOFT_SUBJECTS = new Set(['our team', 'the team', 'team', 'our restaurant', 'we', 'us', 'all of us', 'our guests', 'our team members', 'everyone']);

const GENERIC_HEADLINES = /^(overview|introduction|intro|summary|conclusion|agenda|background|results?|details?|updates?|questions\??|q&a|thank you|thanks|next steps?|recap|objectives?|goals?|key points?|topics?|discussion|notes?)$/i;
const WEAK_CLOSINGS = /^(thank you|thanks|thank you!?|questions\??|any questions\??|the end|end|q&a|that'?s all|thanks for listening|thank you for your time)$/i;

const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const termRe = term => new RegExp(`(?<![\\w-])${escapeRe(term)}(?![\\w-])`, 'i');
const TERM_PATTERNS = Object.entries(LEXICON).flatMap(([kind, terms]) => terms.map(term => ({ kind, term, re: termRe(term) })));

const EMOJI = /[\p{Extended_Pictographic}\uFE0F\u200D]/gu;
const BRACKET = /\[[^\]]*\]/g;
const wordCount = t => (String(t).trim().match(/\S+/g) || []).length;
const stripBrackets = t => String(t).replace(BRACKET, ' ');

// Every piece of visible text on a slide, with a friendly name for it.
function textFields(s) {
  const out = [];
  const add = (field, text, label, kind) => { if (typeof text === 'string' && text.trim()) out.push({ field, text, label, kind }); };
  add('title', s.title, 'headline', 'headline');
  add('subtitle', s.subtitle, 'subtitle', 'sentence');
  (s.bullets || []).forEach((t, i) => add(`bullets.${i}`, t, s.layout === 'steps' || s.layout === 'cards' ? 'heading' : 'point', 'label'));
  (s.details || []).forEach((t, i) => { if (s.layout === 'steps' || s.layout === 'cards') add(`details.${i}`, t, 'sentence', 'sentence'); });
  add('leftHeading', s.leftHeading, 'heading', 'label');
  (s.leftBullets || []).forEach((t, i) => add(`leftBullets.${i}`, t, 'point', 'label'));
  add('rightHeading', s.rightHeading, 'heading', 'label');
  (s.rightBullets || []).forEach((t, i) => add(`rightBullets.${i}`, t, 'point', 'label'));
  add('stat', s.stat, 'number', 'stat');
  add('statLabel', s.statLabel, 'caption', 'label');
  add('quote', s.quote, 'quote', 'quote');
  add('attribution', s.attribution, 'attribution', 'sentence');
  return out;
}

/* ---------- the AI's writing rules: fill in the word lists ---------- */
function fillPromptTemplate(template) {
  return template.replace(/\{\{AVOID:(\w+)\}\}/g, (_, kind) => {
    if (!LEXICON[kind]) throw new Error(`Unknown word list in the writing rules: ${kind}`);
    return LEXICON[kind].map(w => `"${w}"`).join(', ');
  });
}

/* ---------- quiet tidy-up ---------- */
function curlQuotes(t) {
  return t
    .replace(/(\w)'(\w)/g, '$1\u2019$2')
    .replace(/'(\d{2}s?)\b/g, '\u2019$1')
    .replace(/(^|[\s(\[{\u2014\u2013-])"/g, '$1\u201C')
    .replace(/"/g, '\u201D')
    .replace(/(^|[\s(\[{\u2014\u2013-])'/g, '$1\u2018')
    .replace(/'/g, '\u2019');
}

function tidyText(text, kind) {
  const changes = new Set();
  let t = text;
  const step = (kindName, next) => { if (next !== t) { changes.add(kindName); t = next; } };
  step('emoji', t.replace(EMOJI, ''));
  step('exclamation', t.replace(/\?!+|!+\?/g, '?').replace(/!+/g, '.').replace(/\.{2,}(?!\.)/g, '.').replace(/\.\s+\./g, '.'));
  step('spaces', t.replace(/[ \t]{2,}/g, ' ').replace(/\s+([,.;:?])/g, '$1').trim());
  step('quotes', curlQuotes(t));
  // headlines, bullets, headings and captions read as labels: no trailing period when it is a single sentence
  if (['headline', 'label'].includes(kind) && !/[.!?]\s/.test(t)) step('periods', t.replace(/[.;,:]+$/, ''));
  return { text: t, changes: [...changes] };
}

function autoFixDeck(deck) {
  const fixed = structuredClone(deck);
  const log = [];
  (fixed.slides || []).forEach((s, i) => {
    for (const f of textFields(s)) {
      const { text, changes } = tidyText(f.text, f.kind);
      if (!changes.length) continue;
      const [key, idx] = f.field.split('.');
      if (idx === undefined) s[key] = text; else s[key][+idx] = text;
      for (const kind of changes) log.push({ slide: i, field: f.field, kind });
    }
    if (typeof s.notes === 'string' && s.notes) {
      const { text, changes } = tidyText(s.notes, 'sentence');
      if (changes.length) { s.notes = text; for (const kind of changes) log.push({ slide: i, field: 'notes', kind }); }
    }
  });
  return { deck: fixed, changes: log };
}

// What the quiet tidy-up did, as one phrase a person can read ("removed emoji and exclamation marks, and tidied the
// punctuation"). Spacing alone is not worth mentioning, and neither is a period that only went away because the
// exclamation mark before it did ("Great job!" -> "Great job." -> "Great job").
function describeChanges(changes) {
  const byproduct = c => c.kind === 'periods' && changes.some(o => o.kind === 'exclamation' && o.slide === c.slide && o.field === c.field);
  const kinds = new Set(changes.filter(c => !byproduct(c)).map(c => c.kind));
  const removed = [kinds.has('emoji') && 'emoji', kinds.has('exclamation') && 'exclamation marks'].filter(Boolean);
  const parts = [];
  if (removed.length) parts.push('removed ' + removed.join(' and '));
  if (kinds.has('periods') || kinds.has('quotes')) parts.push('tidied the punctuation');
  return parts.length === 2 ? `${parts[0]}${removed.length === 2 ? ',' : ''} and ${parts[1]}` : (parts[0] ?? '');
}

/* ---------- the check ---------- */
const NUMBER_PATTERNS = [
  /\$\s?\d[\d,]*(?:\.\d+)?/g,
  /\b\d+(?:\.\d+)?\s?%/g,
  /\b\d{1,2}:\d{2}\s?(?:am|pm|a\.m\.|p\.m\.)?/gi,
  /\b\d+(?:\.\d+)?\s?(?:minutes?|mins?|seconds?|secs?|hours?|hrs?|days?|weeks?|months?|years?)\b/gi,
  /\b(?:19|20)\d{2}\b/g,
  /\b\d{1,3}(?:,\d{3})+\b/g,
  /(?<![\d,.])\d+\s?(?:Guests?|Team Members?|orders?|cars?|meals?|trays?)\b/gi,
];
const digitsOf = s => (s.replace(/(?<=\d),(?=\d{3}\b)/g, '').match(/\d+(?:\.\d+)?/g) || []).map(x => x.replace(/^0+(?=\d)/, ''));   // "1,200" and "1200" are the same number

// The text in one field of a slide, found by the same names the check uses ("title", "bullets.2", "notes").
function fieldText(s, field) {
  if (!s || !field) return '';
  const [key, idx] = field.split('.');
  const value = idx === undefined ? s[key] : s[key]?.[+idx];
  return typeof value === 'string' ? value : '';
}

// `reviewed` is a list of keys (issue.key) for things a person looked at and decided are fine. A "fix" or "check"
// with a reviewed key is not raised again. The key is the kind of issue plus the word, number or text it is about,
// so it survives moving slides around.
function checkDeck(deck, { request, reviewed } = {}) {
  const issues = [];
  const seen = new Set();
  const slides = deck?.slides ?? [];
  const keep = new Set(Array.isArray(reviewed) ? reviewed : []);
  const add = (slide, severity, code, message, extra = {}) => {
    const dedupe = `${slide}|${code}|${extra.text ?? ''}|${extra.field ?? ''}`;
    if (seen.has(dedupe)) return;
    seen.add(dedupe);
    const key = `${code}|${String(extra.text ?? fieldText(slides[slide], extra.field)).trim().toLowerCase()}`;
    if ((severity === 'fix' || severity === 'check') && keep.has(key)) return;
    issues.push({ slide, severity, code, message, key, ...extra });
  };
  const requestDigits = typeof request === 'string' ? new Set(digitsOf(request)) : null;
  let pleasure = 0;

  slides.forEach((s, i) => {
    const fields = textFields(s);
    const everything = [...fields, ...(s.notes ? [{ field: 'notes', text: s.notes, label: 'notes', kind: 'sentence' }] : [])];

    // voice
    for (const f of everything) {
      const clean = stripBrackets(f.text);
      if (f.kind !== 'quote' && /!/.test(clean)) add(i, 'fix', 'exclamation', 'Exclamation marks can feel like shouting. A period sounds warmer.', { field: f.field, text: f.text });
      if (EMOJI.test(clean)) add(i, 'fix', 'emoji', 'Skip the emoji. Clean, plain text looks more polished.', { field: f.field });
      EMOJI.lastIndex = 0;
      for (const w of clean.match(/\b[A-Z]{4,}\b/g) || []) {
        if (!ACRONYMS.has(w)) add(i, 'fix', 'shout', `All capitals can feel like shouting: "${w}". Sentence case reads warmer.`, { field: f.field, text: w });
      }
      for (const { kind, term, re } of TERM_PATTERNS) {
        if (!re.test(clean)) continue;
        const hint = PLAIN[term.toLowerCase()];
        const messages = {
          hype: `"${term}" is hype. Say what is actually good, plainly.`,
          jargon: `"${term}" is business-speak.${hint ? ` Try "${hint}".` : ' Plain words are warmer.'}`,
          pressure: `"${term}" can feel like pressure. Say what to do, kindly.`,
          puns: `Skip the wordplay ("${term}"). Warm and clear beats clever.`,
          slang: `"${term}" is slang. Plain words keep everyone included.`,
          insults: `"${term}" is harsh about people. Describe the behavior or the goal instead.`,
        };
        add(i, 'fix', kind === 'puns' ? 'pun' : kind, messages[kind], { field: f.field, text: term });
      }
      if (/\b(official(ly)?|approved|endorsed|certified|authorized|sanctioned)\b[^.]{0,40}\b(chick-?fil-?a|corporate|cfa|support center|home office)\b|\b(chick-?fil-?a|corporate|cfa|support center|home office)\b[^.]{0,40}\b(official(ly)?|approved|endorsed|certified|authorized|sanctioned)\b/i.test(clean)) {
        add(i, 'check', 'endorsement', 'Avoid saying this is official or approved by Chick-fil-A unless corporate has actually approved it.', { field: f.field });
      }
      if (/\bsundays?\b/i.test(clean) && !/\b(closed|rest|resting|off)\b/i.test(clean)) {
        add(i, 'check', 'sunday', 'Chick-fil-A restaurants are closed on Sundays. Make sure nothing here promises Sunday service.', { field: f.field });
      }
      if (/\bemployees?\b|\bworkers?\b|\bstaff\b/i.test(clean)) {
        add(i, 'tip', 'terms', 'Chick-fil-A says "Team Members" for the people who work in the restaurant.', { field: f.field });
      }
      if (/\bfranchisees?\b|\bfranchise owners?\b/i.test(clean)) {
        add(i, 'tip', 'terms', 'Chick-fil-A says "Owner-Operator" for the person who runs a restaurant.', { field: f.field });
      }
      if (/\bteam members?\b/.test(clean)) add(i, 'tip', 'capital', 'Capitalize "Team Members", as Chick-fil-A does.', { field: f.field });
      pleasure += (clean.match(/\bmy pleasure\b/gi) || []).length;
    }

    // facts to double-check
    if (requestDigits) {
      for (const f of fields) {
        if (f.kind === 'quote' && !f.text) continue;
        for (const re of NUMBER_PATTERNS) {
          for (const m of stripBrackets(f.text).match(re) || []) {
            const ds = digitsOf(m);
            if (ds.length && !ds.every(d => requestDigits.has(d))) {
              add(i, 'check', 'number', `Check "${m.trim()}". It isn't in your description, so make sure it's accurate.`, { field: f.field, text: m.trim() });
            }
          }
        }
      }
      if (s.layout === 'quote' && stripBrackets(s.attribution || '').trim() && !SOFT_SUBJECTS.has(s.attribution.trim().toLowerCase()) && !/^(one of )?our (core )?values?\b/i.test(s.attribution.trim()) && !String(request).toLowerCase().includes(s.attribution.trim().toLowerCase())) {
        add(i, 'check', 'quote', `Check this quote. Make sure ${s.attribution.trim()} really said it and is happy for it to be shared.`, { field: 'quote' });
      }
    }

    // structure
    const content = !['title', 'section', 'closing'].includes(s.layout);
    const headline = (s.title || '').trim();
    if (content && headline && GENERIC_HEADLINES.test(headline.replace(/[.:!]+$/, ''))) {
      add(i, 'fix', 'generic-headline', 'This headline names the topic. Say the point instead, like "Every Guest should feel welcome."', { field: 'title', text: headline });
    }
    if (s.layout === 'closing' && WEAK_CLOSINGS.test(headline.replace(/[.!]+$/, ''))) {
      add(i, 'fix', 'weak-closing', 'End with a next step, not just thanks. Say what happens next and who does it.', { field: 'title', text: headline });
    }
    if (content && wordCount(stripBrackets(headline)) > 12) add(i, 'tip', 'long-headline', `This headline is long (${wordCount(headline)} words). Shorter reads better from the back of the room.`, { field: 'title' });
    if (['bullets', 'agenda'].includes(s.layout) && (s.bullets || []).filter(t => t.trim()).length > 5) add(i, 'tip', 'many-bullets', 'That is a lot of points. Fewer, shorter points land better. Detail can go in the notes.', { field: 'bullets' });
    for (const f of fields) {
      const limit = f.field.startsWith('details') ? 22 : f.kind === 'label' && /bullets/.test(f.field) ? 16 : 0;
      if (limit && wordCount(stripBrackets(f.text)) > limit) add(i, 'tip', 'long-line', `This line is long (${wordCount(f.text)} words). A short phrase works better, with the rest in the notes.`, { field: f.field });
    }
    if (content && headline) {
      const words = headline.split(/\s+/).filter(w => /[A-Za-z]/.test(w));
      const small = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with', 'is', 'our', 'we']);
      const caps = words.filter((w, k) => k > 0 && !small.has(w.toLowerCase()) && /^[A-Z][a-z]/.test(w) && !/^(Guest|Guests|Team|Members?|Owner-Operators?|Operators?|Chick-fil-A|I|Sunday)$/.test(w));
      if (words.length >= 4 && caps.length >= 3) add(i, 'tip', 'title-case', 'Sentence case reads warmer: "Greet every Guest", not "Greet Every Guest".', { field: 'title' });
    }
    if ((s.layout === 'steps' || s.layout === 'cards')) {
      const missing = (s.bullets || []).filter((b, k) => b.trim() && !(s.details?.[k] || '').trim()).length;
      if (missing) add(i, 'tip', 'missing-detail', `${missing === 1 ? 'One item has' : `${missing} items have`} no sentence under the heading. A short sentence makes each one clear.`, { field: 'details' });
    }

    // brackets still to fill
    const brackets = [...fields, ...(s.notes ? [{ text: s.notes }] : [])].flatMap(f => f.text.match(BRACKET) || []);
    const visibleBrackets = fields.flatMap(f => f.text.match(BRACKET) || []);
    if (visibleBrackets.length) add(i, 'fill', 'placeholder', `${visibleBrackets.length === 1 ? '1 bracket' : `${visibleBrackets.length} brackets`} to fill in on this slide.`, { count: visibleBrackets.length });
    else if (brackets.length) add(i, 'fill', 'placeholder-notes', 'The notes still have [brackets] to fill in.', { count: brackets.length });
  });

  if (pleasure > 1) add(null, 'tip', 'my-pleasure', `"My pleasure" appears ${pleasure} times. Once keeps it genuine.`);
  if (slides.length && slides.at(-1).layout !== 'closing') add(slides.length - 1, 'fix', 'no-closing', 'End with a "Next step" slide so everyone knows what happens next.');

  const counts = { fix: 0, check: 0, fill: 0, tip: 0 };
  for (const issue of issues) counts[issue.severity]++;
  const fillSlides = [...new Set(issues.filter(x => x.severity === 'fill' && x.code === 'placeholder').map(x => x.slide))];
  return { issues, counts, fillSlides, fillCount: issues.filter(x => x.code === 'placeholder').reduce((n, x) => n + x.count, 0), ok: counts.fix === 0 && counts.check === 0 };
}

// One short line for the Brand check chip.
function summarizeCheck(result) {
  const { fix, check, fill, tip } = result.counts;
  const parts = [];
  if (fix) parts.push(`${fix} to fix`);
  if (check) parts.push(`${check} to check`);
  if (result.fillCount) parts.push(`${result.fillCount} ${result.fillCount === 1 ? 'bracket' : 'brackets'} to fill in`);
  if (!parts.length) return tip ? `Sounds like us. ${tip} optional ${tip === 1 ? 'tip' : 'tips'}.` : 'Sounds like us.';
  return parts.join(' · ');
}

export { LEXICON, PLAIN, fillPromptTemplate, autoFixDeck, describeChanges, checkDeck, summarizeCheck };

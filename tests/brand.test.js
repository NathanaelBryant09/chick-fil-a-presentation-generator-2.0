// Tests for how presentations sound: the brand check, the quiet tidy-up, the AI's writing rules and the starter decks.
// Run with:  npm test   (or: node --test tests/brand.test.js)
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { LEXICON, checkDeck, autoFixDeck, describeChanges, summarizeCheck, fillPromptTemplate } from '../shared/brand-check.js';
import { STARTERS, buildStarterSlides } from '../shared/starters.js';
import { loadSystemPrompt, LAYOUTS } from '../server/prompts.js';
import { S } from './helpers/fake-anthropic.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const SITUATIONS = [...html.match(/const SITUATIONS = \{([\s\S]*?)\n\};/)[1].matchAll(/^\s*"([^"]+)":/gm)].map(m => m[1]);

const deckOf = (...slides) => ({ slides });
const check = (slide, opts) => checkDeck(deckOf(S({ layout: 'closing', title: 'Practice greeting three Guests' }), slide, S({ layout: 'closing', title: 'Do it' })), opts);
const codesOf = r => r.issues.map(i => i.code);
const bullets = (...b) => S({ layout: 'bullets', title: 'Every Guest should feel welcome', bullets: b });

describe('what the brand check catches', () => {
  test('exclamation marks, emoji and shouting', () => {
    assert.ok(codesOf(check(bullets('Welcome everyone!'))).includes('exclamation'));
    assert.ok(codesOf(check(bullets('Great job 🎉'))).includes('emoji'));
    assert.ok(codesOf(check(bullets('NEVER skip the greeting'))).includes('shout'));
    assert.ok(!codesOf(check(bullets('Follow FIFO when you rotate stock'))).includes('shout'), 'known acronyms are fine');
    assert.ok(!codesOf(check(S({ layout: 'quote', quote: 'We did it!', attribution: '' }))).includes('exclamation'), "a supplied quote is left as it was said");
  });

  test('every word on every list is caught, with a message that names it', () => {
    for (const [kind, terms] of Object.entries(LEXICON)) {
      for (const term of terms) {
        const result = check(bullets(`We want to ${term} today`));
        const hit = result.issues.find(i => i.severity === 'fix' && i.text === term);
        assert.ok(hit, `"${term}" (${kind}) should be flagged`);
        assert.ok(hit.message.includes(term), `the message for "${term}" names it`);
      }
    }
  });

  test('jargon gets a plainer word to try', () => {
    const issue = check(bullets('We will utilize the new station')).issues.find(i => i.code === 'jargon');
    assert.match(issue.message, /Try "use"/);
  });

  test('everyday words that merely contain a flagged word are left alone', () => {
    for (const ok of ['When the Guests arrive, smile', 'A little help goes a long way', 'The epicenter of hospitality', 'Slaying is not our style, serving is', 'We are literally ready',
      'Dumbbells are not on the menu', 'Fowler Street', 'Leveraged by nobody', 'A foul-weather plan']) {
      assert.deepEqual(codesOf(check(bullets(ok))).filter(c => ['hype', 'jargon', 'pressure', 'pun', 'slang', 'insults'].includes(c)), [], ok);
    }
  });

  test('headlines that only name a topic', () => {
    for (const bad of ['Overview', 'Summary', 'Results', 'Introduction', 'Next steps', 'Questions?', 'Thank you']) {
      assert.ok(codesOf(check(S({ layout: 'bullets', title: bad, bullets: ['One'] }))).includes('generic-headline'), bad);
    }
    assert.ok(!codesOf(check(S({ layout: 'section', title: 'Introduction' }))).includes('generic-headline'), 'section dividers can be labels');
    assert.ok(!codesOf(check(bullets('Fine'))).includes('generic-headline'));
  });

  test('a closing that only says thanks', () => {
    for (const bad of ['Thank you', 'Thank you!', 'Questions?', 'The end']) {
      assert.ok(codesOf(checkDeck(deckOf(S({ layout: 'closing', title: bad })))).includes('weak-closing'), bad);
    }
    assert.ok(!codesOf(checkDeck(deckOf(S({ layout: 'closing', title: 'Shadow a trainer on your next shift' })))).includes('weak-closing'));
    assert.ok(codesOf(checkDeck(deckOf(S({ layout: 'bullets', title: 'Hello', bullets: ['x'] })))).includes('no-closing'));
  });

  test('numbers that were not in the request are flagged; supplied ones are not', () => {
    const slide = S({ layout: 'bullets', title: 'Waits dropped', bullets: ['92% of Guests are happy', 'We serve 1,200 Guests a day', 'Open until 9:30 pm', 'Since 2019', 'Up to $12.50 a tray'] });
    const issues = check(slide, { request: 'A 10-minute talk about our drive-thru wait' }).issues.filter(i => i.code === 'number').map(i => i.text);
    assert.deepEqual(issues.sort(), ['$12.50', '1,200', '2019', '9:30 pm', '92%'].sort());
    assert.deepEqual(check(slide, { request: 'We hit 92%, serve 1200 Guests, close at 9:30 pm, since 2019, trays are $12.50' }).issues.filter(i => i.code === 'number'), []);
    assert.deepEqual(check(S({ layout: 'stat', title: 'Our goal', stat: '[#] min', statLabel: 'Goal: [#]%' }), { request: '' }).issues.filter(i => i.code === 'number'), [], 'brackets are placeholders, not claims');
    assert.deepEqual(check(slide).issues.filter(i => i.code === 'number'), [], 'without a request there is nothing to compare with');
  });

  test('something a person has reviewed is not raised again, and only fix and check items can be dismissed', () => {
    const slide = S({ layout: 'bullets', title: 'Waits dropped', bullets: ['92% of Guests are happy', 'An amazing result', 'Catering on Sundays', 'Fill in [name] here'] });
    const first = check(slide, { request: 'wait times' });
    const byCode = code => first.issues.find(i => i.code === code);
    assert.ok(byCode('number') && byCode('hype') && byCode('sunday') && byCode('placeholder'));
    assert.ok(first.issues.every(i => typeof i.key === 'string' && i.key.startsWith(i.code + '|')), 'every issue carries a key');
    const reviewed = [byCode('number').key, byCode('hype').key, byCode('sunday').key, byCode('placeholder').key];
    const again = check(slide, { request: 'wait times', reviewed });
    assert.ok(!codesOf(again).includes('number') && !codesOf(again).includes('hype') && !codesOf(again).includes('sunday'), 'reviewed fixes and checks stay quiet');
    assert.ok(codesOf(again).includes('placeholder'), 'brackets still need filling in, whatever was reviewed');
    assert.equal(again.counts.check, 0);
    assert.equal(again.counts.fix, first.counts.fix - 1);
    // the key follows the text, not the position: moving the slide does not bring the warning back
    const moved = checkDeck(deckOf(S({ layout: 'bullets', title: 'Another slide', bullets: ['Fine'] }), slide, S({ layout: 'closing', title: 'Do it' })), { request: 'wait times', reviewed });
    assert.ok(!codesOf(moved).includes('number') && !codesOf(moved).includes('hype'));
    // a different number is a different thing to check
    const other = check(S({ layout: 'bullets', title: 'Waits dropped', bullets: ['87% of Guests are happy'] }), { request: 'wait times', reviewed });
    assert.ok(codesOf(other).includes('number'));
    assert.deepEqual(check(slide, { request: 'wait times', reviewed: 'not a list' }).issues.map(i => i.code), first.issues.map(i => i.code), 'a bad reviewed value is ignored');
  });

  test('a quote from a named person needs a second look; team and value statements do not', () => {
    const quote = who => check(S({ layout: 'quote', quote: 'It was a great shift.', attribution: who }), { request: 'Recognition for Maria' });
    assert.ok(codesOf(quote('Jordan Smith')).includes('quote'));
    for (const fine of ['Our team', 'Team', 'One of our core values', 'Our core values', 'We', '']) assert.ok(!codesOf(quote(fine)).includes('quote'), fine);
    assert.ok(!codesOf(check(S({ layout: 'quote', quote: 'x', attribution: 'Maria' }), { request: 'Recognition for Maria' })).includes('quote'), 'a name the request gave is fine');
  });

  test('Sundays', () => {
    assert.ok(codesOf(check(bullets('Catering is available Sundays'))).includes('sunday'));
    assert.ok(codesOf(check(S({ layout: 'bullets', title: 'Join us Sunday after church', bullets: ['x'] }))).includes('sunday'));
    assert.ok(!codesOf(check(bullets("We are closed on Sundays, so we'll plan around another day"))).includes('sunday'));
    assert.ok(codesOf(check(S({ layout: 'bullets', title: 'Plan', bullets: ['x'], notes: 'Offer Sunday pickup' }))).includes('sunday'), 'notes count too');
  });

  test('claims that something is official or approved', () => {
    for (const bad of ['Official Chick-fil-A training', 'Approved by corporate', 'This is endorsed by Chick-fil-A', 'Chick-fil-A authorized procedure']) {
      assert.ok(codesOf(check(bullets(bad))).includes('endorsement'), bad);
    }
    for (const fine of ['Our restaurant team', 'A Chick-fil-A restaurant in [city]', 'The official menu is in the app']) {
      assert.ok(!codesOf(check(bullets(fine))).includes('endorsement'), fine);
    }
  });

  test('role names and capitalization', () => {
    assert.ok(codesOf(check(bullets('Thank our employees'))).includes('terms'));
    assert.ok(codesOf(check(bullets('Ask your franchise owner'))).includes('terms'));
    assert.ok(codesOf(check(bullets('Thank our team members'))).includes('capital'));
    assert.deepEqual(codesOf(check(bullets('Thank our Team Members and Guests'))).filter(c => ['terms', 'capital'].includes(c)), []);
    assert.deepEqual(codesOf(check(bullets('Our customers love the app'))).filter(c => c === 'terms'), [], '"customers" is fine: Chick-fil-A uses it too');
  });

  test('"my pleasure" is welcome once, not as a catchphrase', () => {
    const deck = deckOf(bullets('Say "my pleasure" at the window'), bullets('Say my pleasure again'), S({ layout: 'closing', title: 'Go' }));
    assert.ok(codesOf(checkDeck(deck)).includes('my-pleasure'));
    assert.ok(!codesOf(checkDeck(deckOf(bullets('Say "my pleasure" at the window'), S({ layout: 'closing', title: 'Go' })))).includes('my-pleasure'));
  });

  test('length and style tips', () => {
    assert.ok(codesOf(check(S({ layout: 'bullets', title: 'This headline goes on and on for far too many words to read from the back of the room', bullets: ['x'] }))).includes('long-headline'));
    assert.ok(codesOf(check(bullets('a', 'b', 'c', 'd', 'e', 'f'))).includes('many-bullets'));
    assert.ok(codesOf(check(bullets('This single bullet keeps going well past the point where anyone could take it in at a glance'))).includes('long-line'));
    assert.ok(codesOf(check(S({ layout: 'bullets', title: 'Greet Every Guest In Three Simple Steps', bullets: ['x'] }))).includes('title-case'));
    assert.ok(!codesOf(check(S({ layout: 'bullets', title: 'Greet every Guest in three simple steps', bullets: ['x'] }))).includes('title-case'));
    assert.ok(!codesOf(check(S({ layout: 'bullets', title: 'Guests and Team Members Come First', bullets: ['x'] }))).includes('title-case'), 'brand words keep their capitals');
    assert.ok(codesOf(check(S({ layout: 'steps', title: 'Steps', bullets: ['One', 'Two'], details: ['Do this.', ''] }))).includes('missing-detail'));
  });

  test('brackets still to fill in', () => {
    const r = check(S({ layout: 'steps', title: 'Do [the thing]', bullets: ['[First]', '[Second]'], details: ['[Say how.]', 'Fine.'] }));
    const fill = r.issues.find(i => i.code === 'placeholder');
    assert.equal(fill.count, 4);
    assert.equal(r.fillCount, 4);
    assert.deepEqual(r.fillSlides, [1]);
    assert.equal(r.counts.fill >= 1, true);
  });

  test('a clean deck is reported as sounding like us', () => {
    const r = checkDeck(deckOf(S({ layout: 'title', title: 'Welcome to the team' }), bullets('Look up and smile', 'Say hello'), S({ layout: 'closing', title: 'Shadow a trainer on your next shift' })));
    assert.equal(r.ok, true);
    assert.equal(summarizeCheck(r), 'Sounds like us.');
    const bad = checkDeck(deckOf(bullets('Amazing!'), S({ layout: 'closing', title: 'Thank you' })));
    assert.match(summarizeCheck(bad), /to fix/);
  });

  test('every message is plain and kind', () => {
    const deck = deckOf(
      bullets('Welcome!', 'NEVER skip', 'utilize it', 'hurry up', 'lazy people', 'cluck cluck', 'Open Sundays', 'Official Chick-fil-A tip'),
      S({ layout: 'closing', title: 'Thank you' }));
    for (const issue of checkDeck(deck, { request: 'x' }).issues) {
      assert.ok(issue.message.length > 15 && issue.message.length < 170, issue.message);
      assert.doesNotMatch(issue.message, /error|invalid|violation|failed|undefined/i, issue.message);
    }
  });
});

describe('the quiet tidy-up', () => {
  const messy = {
    title: 'Welcome!!  ', situation: 'x',
    slides: [
      S({ layout: 'bullets', title: 'Greet every Guest.', bullets: ['Look up and smile.', 'Say "my pleasure" when it fits', "Don't rush; it's fine"], notes: "Great job! Don't skip this" }),
      S({ layout: 'steps', title: 'Three steps', bullets: ['Hello!', 'Ask'], details: ['Make eye contact.', 'Offer help!'] }),
      S({ layout: 'closing', title: 'Go 🎉', subtitle: 'See you there!' }),
    ],
  };
  const { deck: fixed, changes } = autoFixDeck(messy);

  test('exclamation marks, emoji, stray periods and quotes are tidied', () => {
    assert.equal(fixed.slides[0].title, 'Greet every Guest');
    assert.deepEqual(fixed.slides[0].bullets, ['Look up and smile', 'Say \u201Cmy pleasure\u201D when it fits', 'Don\u2019t rush; it\u2019s fine']);
    assert.equal(fixed.slides[0].notes, 'Great job. Don\u2019t skip this');
    assert.deepEqual(fixed.slides[1].bullets, ['Hello', 'Ask']);
    assert.equal(fixed.slides[1].details[0], 'Make eye contact.', 'a full sentence keeps its period');
    assert.equal(fixed.slides[1].details[1], 'Offer help.');
    assert.equal(fixed.slides[2].title, 'Go');
    assert.equal(fixed.slides[2].subtitle, 'See you there.');
  });

  test('it never touches the original, and running it again changes nothing', () => {
    assert.equal(messy.slides[0].title, 'Greet every Guest.');
    const again = autoFixDeck(fixed);
    assert.deepEqual(again.changes, []);
    assert.deepEqual(again.deck, fixed);
  });

  test('it explains what it did in plain words', () => {
    const text = describeChanges(changes);
    assert.match(text, /removed emoji and exclamation marks/);
    assert.match(text, /tidied the punctuation/);
    assert.equal(describeChanges([]), '');
    assert.equal(describeChanges([{ kind: 'emoji', slide: 0, field: 'title' }]), 'removed emoji');
    assert.equal(describeChanges([{ kind: 'exclamation', slide: 0, field: 'title' }, { kind: 'periods', slide: 0, field: 'title' }]), 'removed exclamation marks', 'a period that went away with the exclamation mark is not a separate change');
    assert.equal(describeChanges([{ kind: 'periods', slide: 0, field: 'bullets.1' }]), 'tidied the punctuation');
    assert.equal(describeChanges([{ kind: 'exclamation', slide: 0, field: 'title' }, { kind: 'quotes', slide: 1, field: 'title' }]), 'removed exclamation marks and tidied the punctuation');
    assert.equal(describeChanges([{ kind: 'spaces' }]), '', 'spacing alone is not worth mentioning');
  });

  test('what is left after tidying is only what needs a person', () => {
    const left = checkDeck(fixed).issues.filter(i => i.severity === 'fix').map(i => i.code);
    assert.ok(!left.includes('exclamation') && !left.includes('emoji'));
  });
});

describe("the AI's writing rules", () => {
  const text = loadSystemPrompt();

  test('the word lists in the rules are the ones the check uses', () => {
    assert.doesNotMatch(text, /\{\{/, 'every placeholder is filled in');
    for (const terms of Object.values(LEXICON)) for (const term of terms) assert.ok(text.includes(`"${term}"`), `the rules tell the AI to avoid "${term}"`);
    assert.throws(() => fillPromptTemplate('{{AVOID:nonsense}}'), /Unknown word list/);
  });

  test('there is a playbook for every situation the app offers', () => {
    assert.equal(SITUATIONS.length, 10);
    for (const name of SITUATIONS) assert.ok(text.includes(`- ${name}:`), `a playbook for "${name}"`);
  });

  test('every layout is explained', () => {
    for (const layout of LAYOUTS) assert.ok(text.includes(`"${layout}"`), `the "${layout}" layout is described`);
    assert.match(text, /details is \[\] on every layout except steps and cards/);
  });

  test('the rules that matter most are all in there', () => {
    for (const must of ['closed on Sundays', 'Never invent', 'Guests, Team Members and Owner-Operators', 'my pleasure', 'Never say or imply that a deck is official',
      'bracketed placeholder', 'allergen', 'Corporate Purpose', 'We\'re here to serve', 'exactly N slides', 'Do not pad', 'check-for-understanding'.replace('check-for-understanding', 'checks understanding')]) {
      assert.ok(text.includes(must), `mentions "${must}"`);
    }
    assert.ok(text.length > 6000 && text.length < 16000, `a sensible length (${text.length} characters)`);
  });

  test('the starter decks and the rules agree on what a deck looks like', () => {
    for (const [name, slides] of Object.entries(STARTERS)) {
      for (const s of slides) assert.ok(LAYOUTS.includes(s.layout), `${name}: "${s.layout}" is a real layout`);
    }
  });
});

describe('starter decks (template mode)', () => {
  test('there is one for every situation, and nothing extra', () => {
    assert.deepEqual(Object.keys(STARTERS).sort(), [...SITUATIONS].sort());
  });

  for (const name of SITUATIONS) {
    test(`${name}: passes the brand check with nothing to fix`, () => {
      const deck = { slides: STARTERS[name].map(({ p, topic, agenda, ...s }) => s) };
      const r = checkDeck(deck, { request: '' });
      const bad = r.issues.filter(i => ['fix', 'check', 'tip'].includes(i.severity));
      assert.deepEqual(bad.map(i => `slide ${i.slide + 1}: ${i.message}`), []);
      assert.ok(r.fillCount > 0, 'it has [brackets] for the facts a restaurant must supply');
    });

    test(`${name}: complete, varied and every slide has speaker notes`, () => {
      const slides = STARTERS[name];
      assert.equal(slides[0].layout, 'title');
      assert.equal(slides.at(-1).layout, 'closing');
      assert.ok(slides.every(s => s.notes && s.notes.length > 20), 'notes on every slide');
      assert.ok(new Set(slides.map(s => s.layout)).size >= (slides.length >= 7 ? 5 : 3), 'a good mix of layouts');
      for (const s of slides.filter(x => x.layout === 'steps' || x.layout === 'cards')) assert.equal(s.details.length, s.bullets.length, 'each item has its sentence');
      assert.ok(slides.filter(s => !['title', 'closing'].includes(s.layout) && !s.agenda).every(s => s.p >= 1), 'every middle slide has a priority');
    });

    test(`${name}: any slide count gives a sensible deck`, () => {
      const available = STARTERS[name].filter(s => !s.agenda).length + (STARTERS[name].some(s => s.agenda) ? 1 : 0);
      for (const count of [4, 6, 8, 10, 12, 15]) {
        const slides = buildStarterSlides(name, count);
        assert.equal(slides[0].layout, 'title', `${count}: starts with the title`);
        assert.equal(slides.at(-1).layout, 'closing', `${count}: ends with the next step`);
        assert.ok(slides.length <= Math.max(count, 2), `${count}: never more than asked (${slides.length})`);
        assert.ok(slides.length >= Math.min(count, available) - 1, `${count}: uses what it has (${slides.length})`);
        const agendas = slides.filter(s => s.layout === 'agenda');
        assert.ok(agendas.length <= 1 && (count >= 8 || agendas.length === 0), `${count}: an agenda only in bigger decks`);
        for (const a of agendas) {
          const topics = STARTERS[name].filter(s => s.topic && slides.some(k => k.title === s.title)).map(s => s.topic);
          assert.ok(a.bullets.length >= 3 && a.bullets.every(b => b.startsWith('[') || topics.includes(b)), `${count}: the agenda lists slides that are really in the deck`);
        }
        assert.ok(slides.every(s => !('p' in s) && !('topic' in s) && !('agenda' in s)), 'internal fields are removed');
      }
    });
  }

  test("the person's own words replace the title and audience", () => {
    const slides = buildStarterSlides('Catering pitch', 6, { title: 'Pitch for the First Baptist picnic', audience: 'Church staff' });
    assert.equal(slides[0].title, 'Pitch for the First Baptist picnic');
    assert.equal(slides[0].subtitle, 'Church staff');
    assert.equal(STARTERS['Catering pitch'][0].title, '[Organization], let us take care of the food', 'the originals are untouched');
  });

  test('an unknown situation falls back to a general deck', () => {
    assert.equal(buildStarterSlides('Something else', 6)[0].layout, 'title');
  });
});

describe('the copy inside index.html behaves like the source files', () => {
  const run = name => {
    const block = html.match(new RegExp(`// ${name}:BEGIN[^\\n]*\\n([\\s\\S]*?)\\n// ${name}:END`));
    assert.ok(block, `${name} markers present`);
    const sandbox = { structuredClone };
    vm.runInNewContext(`${block[1]}\n;globalThis.out = { ${name === 'BRAND-CHECK' ? 'checkDeck, autoFixDeck, summarizeCheck, describeChanges' : 'STARTERS, buildStarterSlides'} };`, sandbox);
    return sandbox.out;
  };

  test('brand check', () => {
    const embedded = run('BRAND-CHECK');
    const deck = deckOf(bullets('Amazing!', 'Open Sundays', 'It is 92% done'), S({ layout: 'closing', title: 'Thank you' }));
    assert.deepEqual(JSON.parse(JSON.stringify(embedded.checkDeck(deck, { request: 'hi' }))), JSON.parse(JSON.stringify(checkDeck(deck, { request: 'hi' }))));
    assert.deepEqual(JSON.parse(JSON.stringify(embedded.autoFixDeck(deck))), JSON.parse(JSON.stringify(autoFixDeck(deck))));
  });

  test('starters', () => {
    const embedded = run('STARTERS');
    for (const name of SITUATIONS) {
      assert.deepEqual(JSON.parse(JSON.stringify(embedded.buildStarterSlides(name, 10, { title: 'T' }))), JSON.parse(JSON.stringify(buildStarterSlides(name, 10, { title: 'T' }))), name);
    }
  });
});

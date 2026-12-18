// Tests for how presentations look: the official colors, contrast, every layout's structure and spacing,
// the Steps and Cards layouts (including editing), and the contents of the downloaded PowerPoint file.
// Needs Node and Playwright. Run from the repo root:  node tests/look.test.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

let pass = 0, fail = 0;
const failures = [];
const ok = (cond, name, extra = '') => {
  if (cond) { pass++; console.log('  ok  ', name); } else { fail++; failures.push(name); console.log('  FAIL', name, extra); }
};
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'look-tests-'));

// WCAG contrast ratio between two #rrggbb colors
const lum = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const rgb = hex => `rgb(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

(async () => {
  const { S } = await import('./helpers/fake-anthropic.js');
  const deckOf = (slides, situation = 'New hire orientation') => ({ deck: { title: 'Look test', situation, slides } });
  const file = (name, data) => { const f = path.join(TMP, name); fs.writeFileSync(f, JSON.stringify(data)); return f; };

  const FULL = deckOf([
    S({ layout: 'title', title: 'Every Guest feels welcome from the first hello', subtitle: 'New Team Member orientation · Week one' }),
    S({ layout: 'agenda', title: "Here's what we'll cover today", bullets: ['Why we serve', 'What a warm welcome looks like', 'Your first week', 'Who to ask for help', 'What comes next'] }),
    S({ layout: 'section', title: 'What a warm welcome looks like', subtitle: 'Three habits every Guest notices' }),
    S({ layout: 'steps', title: 'Greet every Guest in three simple steps', bullets: ['Look up and smile', 'Say hello', 'Offer to help'], details: ['Make eye contact as soon as a Guest walks in.', "Use a warm, natural greeting.", 'Ask how you can serve.'], notes: 'Practice each step out loud with a partner.' }),
    S({ layout: 'cards', title: 'Three things that make our service feel personal', bullets: ['Warmth', 'Care', 'Pride'], details: ['We greet each Guest warmly.', 'We notice the small things.', 'We take pride in every order.'] }),
    S({ layout: 'bullets', title: 'Our service is built on small, steady habits', bullets: ['Stay present with every Guest', 'Say "my pleasure" when it fits', 'Ask a teammate before guessing', 'Reset your station before you leave it'] }),
    S({ layout: 'twoColumn', title: 'What great looks like, and what to avoid', leftHeading: 'Do', leftBullets: ['Make eye contact', 'Thank every Guest'], rightHeading: "Don't", rightBullets: ['Rush a Guest', 'Talk over a teammate'] }),
    S({ layout: 'stat', title: 'Our goal for every Guest visit', stat: '[#] min', statLabel: 'Goal: the average time from order to hand-off' }),
    S({ layout: 'quote', quote: "We're here to serve, and we do our best work together.", attribution: 'Our team' }),
    S({ layout: 'section', title: 'Your first week', subtitle: 'What to expect' }),
    S({ layout: 'closing', title: 'Shadow a trainer on your next shift', subtitle: '[Name] will meet you at the front counter at [time].' }),
  ]);

  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true })).newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text()); });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);

  /* ---------- 1. official tokens and contrast ---------- */
  console.log('1. Official colors and contrast');
  const tokens = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return Object.fromEntries(['--brand-red', '--heading', '--text-primary', '--text-secondary', '--text-muted', '--surface-subtle', '--surface-cream'].map(k => [k, cs.getPropertyValue(k).trim().toUpperCase()]));
  });
  const OFFICIAL = { '--brand-red': '#DD0031', '--heading': '#004F71', '--text-primary': '#485259', '--text-secondary': '#5B6770', '--text-muted': '#67737C', '--surface-subtle': '#F4F8F9', '--surface-cream': '#FCF9F4' };
  for (const [k, v] of Object.entries(OFFICIAL)) ok(tokens[k] === v, `${k} is the official ${v}`, tokens[k]);
  const WHITE = '#FFFFFF', RED = tokens['--brand-red'], NAVY = tokens['--heading'], BODY = tokens['--text-primary'], SEC = tokens['--text-secondary'], MUTED = tokens['--text-muted'], COOL = tokens['--surface-subtle'], CREAM = tokens['--surface-cream'];
  // [foreground, background, minimum ratio, where it is used]
  const pairs = [
    [NAVY, WHITE, 4.5, 'headlines on white'], [NAVY, CREAM, 4.5, 'headlines on cream'], [NAVY, COOL, 4.5, 'card headings on cool white'],
    [BODY, WHITE, 4.5, 'body text on white'], [BODY, COOL, 4.5, 'body text on cards'], [BODY, CREAM, 4.5, 'body text on cream'],
    [SEC, WHITE, 4.5, 'subtitles on white'], [SEC, CREAM, 4.5, 'subtitles and attributions on cream'],
    [MUTED, WHITE, 4.5, 'footers on white'],
    [RED, WHITE, 4.5, 'red accents on white'], [RED, CREAM, 3, 'big red numerals on cream (large text)'], [RED, COOL, 3, 'red accents on cards (large or decorative)'],
    [WHITE, RED, 4.5, 'white on the red band and number circles'],
  ];
  for (const [fg, bg, min, where] of pairs) ok(contrast(fg, bg) >= min, `contrast ${contrast(fg, bg).toFixed(2)}:1 for ${where}`);

  /* ---------- 2. every layout ---------- */
  console.log('2. Layout structure and spacing');
  await page.locator('#openFile').setInputFiles(file('full.json', FULL));
  await page.waitForTimeout(900);
  const n = await page.locator('#slides .slide').count();
  ok(n === 11, 'all eleven slides render', String(n));
  ok(await page.locator('#slides .slide .logo').count() === 11, 'the logo is on every slide');
  ok(await page.locator('#slides .slide .overflow').count() === 0, 'nothing overflows');
  const geo = await page.evaluate(() => [...document.querySelectorAll('#slides .slide')].map(sl => {
    const sr = sl.getBoundingClientRect(), k = sr.width / 1280;
    const r = el => { const b = el.getBoundingClientRect(); return { x: (b.left - sr.left) / k, y: (b.top - sr.top) / k, w: b.width / k, h: b.height / k }; };
    const text = [...sl.querySelectorAll('[contenteditable]')].map(e => ({ ...r(e), tag: e.tagName, path: e.dataset.path }));
    const logo = r(sl.querySelector('.logo'));
    const cs = e => getComputedStyle(e);
    return {
      layout: sl.className.replace('slide L-', ''), logo, text,
      bg: cs(sl).backgroundColor, band: sl.querySelector('.band') ? cs(sl.querySelector('.band')).backgroundColor : null,
      bandRect: sl.querySelector('.band') ? r(sl.querySelector('.band')) : null,
      eyebrow: sl.querySelector('.eyebrow')?.textContent ?? null, eyebrowTransform: sl.querySelector('.eyebrow') ? cs(sl.querySelector('.eyebrow')).textTransform : null,
      cards: [...sl.querySelectorAll('.card')].map(c => ({ bg: cs(c).backgroundColor, radius: cs(c).borderTopLeftRadius, n: c.querySelector('.step-n')?.textContent ?? null, tick: !!c.querySelector('.tick') })),
      cols: sl.querySelectorAll('.col').length, num: sl.querySelector('.num')?.textContent ?? null,
      h2: sl.querySelector('h2') ? { ...r(sl.querySelector('h2')), size: parseFloat(cs(sl.querySelector('h2')).fontSize), color: cs(sl.querySelector('h2')).color } : null,
      gridN: sl.querySelector('.grid')?.style.getPropertyValue('--n') ?? null,
      role: sl.getAttribute('role'),
    };
  }));
  const by = layout => geo.filter(g => g.layout === layout);
  const [title] = by('title'), [closing] = by('closing');
  ok(title.band === rgb(RED) && title.bandRect.y === 632 && title.bandRect.h === 88 && title.bandRect.w === 1280, 'the title slide ends in the official red band');
  ok(closing.band === rgb(RED) && closing.bg === rgb(CREAM), 'the closing slide has the band on cream');
  ok(title.eyebrow === 'New hire orientation' && title.eyebrowTransform === 'uppercase', 'the title slide shows the situation as an uppercase "eyebrow"');
  ok(closing.eyebrow === 'Next step', 'the closing slide is labelled "Next step"');
  const h1 = title.text.find(t => t.path === 'title'), sub = title.text.find(t => t.path === 'subtitle');
  ok(sub.y >= h1.y + h1.h - 1 && sub.y - (h1.y + h1.h) < 50, 'the subtitle sits right under the title (no floating gap)', JSON.stringify([h1, sub]));
  ok(by('section').map(g => g.num).join() === '01,02', 'section slides are numbered in order');
  ok(by('section').every(g => g.bg === rgb(CREAM)) && by('stat').every(g => g.bg === rgb(CREAM)) && by('quote').every(g => g.bg === rgb(CREAM)), 'section, big-number and quote slides use official cream');
  ok(geo.filter(g => ['agenda', 'bullets', 'steps', 'cards', 'twoColumn'].includes(g.layout)).every(g => g.bg === 'rgb(255, 255, 255)'), 'content slides are white');
  const [steps] = by('steps'), [cards] = by('cards'), [two] = by('twoColumn');
  ok(steps.cards.length === 3 && steps.cards.map(c => c.n).join() === '1,2,3', 'steps are numbered 1, 2, 3');
  ok(steps.cards.every(c => c.bg === rgb(COOL) && c.radius === '24px'), 'step cards are official cool white with 24px corners (the site\'s radius)');
  ok(cards.cards.length === 3 && cards.cards.every(c => c.tick && c.n === null), 'cards carry a red tick instead of a number');
  ok(steps.gridN === '3' && two.cols === 2, 'the grid sizes itself to the number of items');
  ok(geo.every(g => g.role === 'group'), 'slides are exposed to assistive technology as groups (not a flat image)');
  ok(geo.filter(g => g.h2).every(g => g.h2.color === rgb(NAVY) && g.h2.size >= 40), 'headlines are brand blue and at least 40px');
  // clear space: headlines never run into the logo, and no editable text goes below the safe area
  ok(geo.every(g => g.text.every(t => !(t.y < g.logo.y + g.logo.h && t.x + t.w > g.logo.x - 24 && t.x < g.logo.x + g.logo.w && t.tag !== 'LI'))), 'no text touches the logo\'s clear space');
  ok(geo.every(g => g.text.every(t => t.y + t.h <= 668)), 'all text stays above the footer line');

  /* ---------- 3. steps and cards: editing ---------- */
  console.log('3. Steps and cards');
  const stepsSlide = page.locator('#slides .slide-wrap').nth(3);
  await stepsSlide.locator('[data-path="bullets.0"]').click();
  await page.keyboard.press('Control+A'); await page.keyboard.type('Look up and welcome');
  await page.keyboard.press('Enter');
  ok(await page.evaluate(() => document.activeElement?.dataset?.path) === 'details.0', 'Enter in a step title moves to its sentence');
  await page.keyboard.press('Control+A'); await page.keyboard.type('Eye contact first.');
  await page.keyboard.press('Enter');
  ok(await stepsSlide.locator('.card').count() === 4, 'Enter in a sentence adds a new step');
  ok(await page.evaluate(() => document.activeElement?.dataset?.path) === 'bullets.1', 'and moves to the new step\'s title');
  ok((await stepsSlide.locator('.grid').evaluate(g => g.style.getPropertyValue('--n'))) === '4', 'the grid now has four columns');
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(150);
  ok(await stepsSlide.locator('.card').count() === 3, 'Backspace in an empty new step removes it');
  ok(await stepsSlide.locator('[data-path="bullets.0"]').innerText() === 'Look up and welcome' && await stepsSlide.locator('[data-path="details.0"]').innerText() === 'Eye contact first.', 'the edited text is kept');
  await page.locator('#slides .slide-wrap').nth(3).locator('[data-act=additem]').click();
  ok(await page.locator('#slides .slide-wrap').nth(3).locator('.card').count() === 4, '"+ Step" adds a step');
  await page.locator('#slides .slide-wrap').nth(3).locator('[data-act=removeitem]').click();
  ok(await page.locator('#slides .slide-wrap').nth(3).locator('.card').count() === 3, '"− Last one" removes it');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('deck.current')).slides[3]);
  ok(saved.bullets.length === saved.details.length && saved.bullets[0] === 'Look up and welcome', 'saved decks keep each step title paired with its sentence', JSON.stringify(saved.bullets) + JSON.stringify(saved.details));
  // never fewer than two
  const lastBtn = page.locator('#slides .slide-wrap').nth(3).locator('[data-act=removeitem]');
  await lastBtn.click(); await page.waitForTimeout(100);
  ok(await lastBtn.isDisabled() && await page.locator('#slides .slide-wrap').nth(3).locator('.card').count() === 2, 'a steps slide never drops below two items');

  // switching layouts keeps the content
  await page.locator('#slides .slide-wrap').nth(5).locator('select[data-act=layout]').selectOption('cards');
  await page.waitForTimeout(200);
  ok(await page.locator('#slides .slide-wrap').nth(5).locator('.card').count() === 4, 'a bullet list becomes four cards');
  ok(await page.locator('#slides .slide-wrap').nth(5).locator('[data-path="bullets.1"]').innerText() === 'Say "my pleasure" when it fits', 'with the bullets as card headings');
  await page.locator('#slides .slide-wrap').nth(5).locator('select[data-act=layout]').selectOption('bullets');
  ok(await page.locator('#slides .slide-wrap').nth(5).locator('li').count() === 4, 'and back to a bullet list');
  await page.click('#undoBtn'); await page.click('#undoBtn');

  // mismatched data from an old or hand-edited file is repaired
  await page.locator('#openFile').setInputFiles(file('odd.json', deckOf([
    S({ layout: 'steps', title: 'More titles than sentences', bullets: ['One', 'Two', 'Three'], details: ['Only one sentence'] }),
    S({ layout: 'cards', title: 'More sentences than titles', bullets: ['A'], details: ['first', 'second', 'third'] }),
    S({ layout: 'steps', title: 'Empty', bullets: [], details: [] }),
  ])));
  await page.waitForTimeout(500);
  const counts = await page.$$eval('#slides .slide', ss => ss.map(s => s.querySelectorAll('.card').length));
  ok(counts.join() === '0,3,3,2,0', 'odd files still produce sensible cards (3, 3 and 2 items; title and closing are added)', counts.join());
  ok(errs.length === 0, 'no page errors in sections 1 to 3', JSON.stringify(errs));

  /* ---------- 4. long text and many items ---------- */
  console.log('4. Long text and many items');
  const long = 'Every Team Member can make a Guest feel welcome with a warm greeting, a smile and a moment of genuine attention';
  await page.locator('#openFile').setInputFiles(file('long.json', deckOf([
    S({ layout: 'title', title: 'A very long presentation title that keeps going to see what happens to the big type on the title slide', subtitle: long + '. ' + long }),
    S({ layout: 'steps', title: 'Five steps with long text', bullets: ['First thing to do', 'Second thing to do', 'Third thing to do', 'Fourth thing to do', 'Fifth thing to do'], details: [long, long, long, long, long] }),
    S({ layout: 'cards', title: 'Two big cards', bullets: ['One', 'Two'], details: [long, long] }),
    S({ layout: 'agenda', title: 'Six agenda items', bullets: ['One', 'Two', 'Three', 'Four', 'Five', 'Six'] }),
  ])));
  await page.waitForTimeout(700);
  const fit = await page.evaluate(() => [...document.querySelectorAll('#slides .slide')].map(sl => {
    const sr = sl.getBoundingClientRect(), k = sr.width / 1280;
    const bottoms = [...sl.querySelectorAll('[contenteditable], .card, ol li')].map(e => (e.getBoundingClientRect().bottom - sr.top) / k);
    return { layout: sl.className.replace('slide L-', ''), lowest: Math.max(...bottoms), warn: !document.getElementById('warn' + sl.dataset.idx).hidden };
  }));
  ok(fit.every(f => f.lowest <= 700), 'long text and many items stay inside the slide', JSON.stringify(fit));
  ok(fit[1].lowest <= 650 && !fit[1].warn, 'five long cards shrink to fit without a warning');
  ok(fit[3].lowest <= 672 && !fit[3].warn, 'six agenda rows shrink to fit');

  /* ---------- 5. the PowerPoint file ---------- */
  console.log('5. PowerPoint file');
  await page.locator('#openFile').setInputFiles(file('full2.json', FULL));
  await page.waitForTimeout(800);
  // the page asks first when [brackets] remain; this deck has some, so click through
  await page.click('#pptxBtn');
  ok(await page.locator('#exportDlg[open]').count() === 1, 'a deck with [brackets] asks before the PowerPoint file is made');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportGo')]);
  const pptx = path.join(TMP, 'look.pptx');
  await dl.saveAs(pptx);
  const entry = name => execFileSync('unzip', ['-p', pptx, name], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const list = execFileSync('unzip', ['-Z1', pptx], { encoding: 'utf8' }).split('\n');
  const slideXml = Array.from({ length: 11 }, (_, i) => entry(`ppt/slides/slide${i + 1}.xml`));
  ok(slideXml.length === 11 && list.filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f)).length === 11, 'one PowerPoint slide per slide');
  ok(slideXml.every(x => (x.match(/<p:pic>/g) || []).length === 1), 'the logo is on every PowerPoint slide');
  ok(slideXml[0].includes('DD0031') && /<a:off x="0" y="6\d{6}"\/>/.test(slideXml[0]), 'the title slide has the red band');
  ok(slideXml[3].includes('Look up and smile') && slideXml[3].includes('Make eye contact as soon as a Guest walks in.'), 'step titles and sentences are in the file');
  ok((slideXml[3].match(/Look up and smile/g) || []).length === 1, 'and appear exactly once');
  ok(slideXml[5].includes('<a:buClr><a:srgbClr val="DD0031"/></a:buClr>'), 'bullets are brand red');
  ok(slideXml.every(x => !/undefined|NaN|\[object/.test(x)), 'no broken values in any slide');
  ok(slideXml[0].includes('NEW HIRE ORIENTATION') && slideXml[10].includes('NEXT STEP'), 'eyebrow labels are in the file');
  ok(entry('ppt/notesSlides/notesSlide4.xml').includes('Practice each step out loud with a partner.'), 'speaker notes are in the file, on the right slide');
  ok(slideXml.every(x => x.includes('typeface="Nunito"') || !/<a:t>/.test(x)), 'text uses Nunito');

  /* ---------- 6. every starter deck fits on its slides ---------- */
  console.log('6. Starter decks fit');
  const { STARTERS } = await import('../shared/starters.js');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const crowded = [];
  for (const name of Object.keys(STARTERS)) {
    await page.click(`#situations .chip:text-is("${name}")`);
    await page.selectOption('#count', '15');
    await page.click('#genBtn');
    await page.waitForTimeout(500);
    const report = await page.evaluate(() => {
      const bad = [];
      document.querySelectorAll('#slides .slide').forEach((sl, i) => {
        const sr = sl.getBoundingClientRect(), k = sr.width / 1280;
        if (sl.querySelector('.overflow')) bad.push(`slide ${i + 1} overflows its area`);
        if (!document.getElementById('warn' + i).hidden) bad.push(`slide ${i + 1} shows the too-much-text warning`);
        sl.querySelectorAll('h1,h2,h3,p,li,blockquote,.stat,.statLabel,.attr,.ct,.cd').forEach(e => {
          if (!e.textContent.trim()) return;
          const r = e.getBoundingClientRect();
          if ((r.bottom - sr.top) / k > 700 || (r.right - sr.left) / k > 1240) bad.push(`slide ${i + 1}: "${e.textContent.trim().slice(0, 30)}" runs past the slide edge`);
        });
      });
      return bad;
    });
    if (report.length) crowded.push(`${name}: ${report.join('; ')}`);
  }
  ok(!crowded.length, 'all ten starter decks fit, with no overflow and no warnings', crowded.join(' | '));
  ok(errs.length === 0, 'no page errors during the whole run', JSON.stringify(errs));

  await browser.close();
  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  if (failures.length) console.log('FAILED:', failures);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', e); process.exit(1); });

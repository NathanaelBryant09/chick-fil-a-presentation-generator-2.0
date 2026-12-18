// Tests for the app's OWN interface (the builder around the slides): that it is made from Chick-fil-A's website
// components (red gradient pill buttons, tags, cream cards, rounded footer, soft dialog), that every piece of text
// is readable, that it works from the keyboard and on a phone, and that it prints cleanly.
// Needs Node and Playwright. Run from the repo root:  node tests/interface.test.cjs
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
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'interface-tests-'));

// A deliberately rough deck from the fake Claude, so the brand check has things to say.
const sse = objs => objs.map(o => `event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`).join('');
const stream = text => {
  const chunks = []; for (let i = 0; i < text.length; i += 40) chunks.push(text.slice(i, i + 40));
  return sse([
    { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    ...chunks.map(c => ({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: c } })),
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 50 } },
    { type: 'message_stop' }]);
};
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

// Runs inside the page: every piece of visible interface text, against the color directly behind it.
function contrastAudit() {
  const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r, g, b, a }; };
  const lum = ({ r, g, b }) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (x, y) => { const [hi, lo] = [lum(x), lum(y)].sort((p, q) => q - p); return (hi + 0.05) / (lo + 0.05); };
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const behind = el => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.backgroundImage !== 'none' && !/data:image/.test(cs.backgroundImage)) return null;   // a gradient or photo: audited separately
      const c = parse(cs.backgroundColor);
      if (c && c.a > 0) { layers.push(c); if (c.a === 1) break; }
    }
    return layers.reverse().reduce((under, top) => over(top, under), { r: 255, g: 255, b: 255, a: 1 });
  };
  const bad = []; let checked = 0;
  document.querySelectorAll('body *').forEach(el => {
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return;
    if (el.closest('.slide, [hidden], :disabled, .sr-only, script, style, option, svg, #present:not(.on), dialog:not([open])')) return;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') return;
    const bg = behind(el); if (!bg) return;
    let fg = parse(cs.color); if (fg.a < 1) fg = over(fg, bg);
    const size = parseFloat(cs.fontSize), large = size >= 24 || (size >= 18.66 && parseInt(cs.fontWeight) >= 700);
    const need = large ? 3 : 4.5, got = ratio(fg, bg); checked++;
    if (got < need) bad.push(`${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''} "${el.textContent.trim().slice(0, 28)}" ${got.toFixed(2)}:1 (needs ${need})`);
  });
  // typed text and placeholders
  document.querySelectorAll('input:not([type=checkbox]):not([type=file]):not([type=color]):not(.sr-only), textarea, select').forEach(el => {
    if (!el.getBoundingClientRect().width || el.closest('[hidden], dialog:not([open])')) return;
    const bg = behind(el) || { r: 255, g: 255, b: 255 }, own = getComputedStyle(el), c = parse(own.color);
    checked++; if (ratio(c, parse(own.backgroundColor) && parse(own.backgroundColor).a ? parse(own.backgroundColor) : bg) < 4.5) bad.push(`${el.id || el.tagName} typed text`);
    if (el.placeholder) { const ph = parse(getComputedStyle(el, '::placeholder').color); checked++; if (ratio(ph, parse(own.backgroundColor)) < 4.5) bad.push(`${el.id} placeholder`); }
  });
  return { bad, checked };
}

(async () => {
  const { S } = await import('./helpers/fake-anthropic.js');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text()); });
  const style = (sel, props, pseudo) => page.evaluate(([s, ps, pe]) => { const cs = getComputedStyle(document.querySelector(s), pe || null); return Object.fromEntries(ps.map(p => [p, cs.getPropertyValue(p)])); }, [sel, props, pseudo]);
  const rgb = hex => `rgb(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);

  /* ---------- 1. the site's components ---------- */
  console.log('1. Built from the site\'s own components');
  await page.click('#genBtn');                                   // a template deck so every button is live
  await page.mouse.move(5, 5);
  await page.waitForTimeout(700);
  const gen = await style('#genBtn', ['background-image', 'border-radius', 'font-weight', 'color', 'min-height', 'font-size']);
  ok(gen['background-image'] === 'linear-gradient(rgb(250, 3, 58), rgb(202, 15, 26))', 'the main button is the site\'s red gradient', gen['background-image']);
  ok(parseFloat(gen['border-radius']) >= 999 && parseFloat(gen['min-height']) >= 48 && gen['font-weight'] === '700' && gen.color === 'rgb(255, 255, 255)', 'a 48px-tall pill with bold white text', JSON.stringify(gen));
  await page.hover('#genBtn'); await page.waitForTimeout(350);
  ok((await style('#genBtn', ['background-image']))['background-image'] === 'linear-gradient(rgb(191, 3, 45), rgb(152, 11, 20))', 'it darkens on hover to the site\'s pressed gradient');
  await page.mouse.move(5, 5);
  const pp = await style('#pptxBtn', ['background-image', 'height', 'border-radius']);
  ok(pp['background-image'].includes('rgb(250, 3, 58)') && pp.height === '40px' && parseFloat(pp['border-radius']) >= 999, 'Download PowerPoint is the one red button in the toolbar', JSON.stringify(pp));
  const ghost = await style('#openBtn', ['background-color', 'border-top-color', 'border-top-width', 'color', 'border-radius']);
  ok(ghost['background-color'] === rgb('#FFFFFF') && ghost['border-top-color'] === rgb('#CCCCCC') && ghost['border-top-width'] === '1px' && ghost.color === rgb('#DD0031') && parseFloat(ghost['border-radius']) >= 999, 'the other buttons are white pills with a light grey edge and red text', JSON.stringify(ghost));
  await page.hover('#openBtn'); await page.waitForTimeout(350);
  ok((await style('#openBtn', ['border-top-color']))['border-top-color'] === rgb('#DD0031'), 'and the edge turns red on hover, like the site\'s');
  await page.mouse.move(5, 5);
  const panel = await style('.panel.controls', ['background-color', 'border-top-left-radius']);
  ok(panel['background-color'] === rgb('#FCF9F4') && panel['border-top-left-radius'] === '24px', 'the form sits on a cream card with 24px corners', JSON.stringify(panel));
  ok((await style('h2', ['color']))['color'] === rgb('#004F71') && (await style('.panel.controls .eyebrow', ['color', 'font-weight']))['color'] === rgb('#DD0031'), 'headings are brand blue and the "Step" kickers are red');
  const field = await style('#audience', ['border-top-left-radius', 'border-top-color', 'min-height', 'background-color']);
  ok(field['border-top-left-radius'] === '12px' && field['border-top-color'] === rgb('#8E969C') && parseFloat(field['min-height']) >= 48, 'fields are 48px tall with soft 12px corners and a visible edge', JSON.stringify(field));
  await page.focus('#audience'); await page.waitForTimeout(350);
  const focused = await style('#audience', ['border-top-color', 'box-shadow']);
  ok(focused['border-top-color'] === rgb('#DD0031') && focused['box-shadow'] !== 'none', 'a focused field gets a red edge', JSON.stringify(focused));
  const chip = await style('#situations .chip.on', ['border-top-color', 'border-top-width', 'background-color']);
  ok(chip['border-top-color'] === rgb('#DD0031') && chip['border-top-width'] === '2px', 'the chosen situation has a red edge', JSON.stringify(chip));
  ok((await style('#situations .chip.on', ['content'], '::before'))['content'] !== 'none', 'and a check mark, so it isn\'t shown by color alone');
  const head = await style('header', ['background-color', 'border-bottom-width', 'border-bottom-color']);
  ok(head['background-color'] === rgb('#FFFFFF') && head['border-bottom-color'] === rgb('#DBE0E2'), 'a white header with a thin rule, like the site\'s', JSON.stringify(head));
  ok((await page.locator('#hdrLogo').evaluate(i => i.getBoundingClientRect().height)) === 56, 'the logo is 56px tall in the header, untouched and unstretched');
  ok(await page.locator('#hdrLogo').evaluate(i => Math.abs(i.getBoundingClientRect().width / i.getBoundingClientRect().height - i.naturalWidth / i.naturalHeight) < 0.02), 'with its own proportions');
  const foot = await style('footer', ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'background-color']);
  ok(foot['border-top-left-radius'] === '24px' && foot['border-top-right-radius'] === '24px' && foot['border-bottom-left-radius'] === '0px' && foot['background-color'] === rgb('#F4F8F9'), 'the footer is a sheet with rounded top corners', JSON.stringify(foot));
  ok(/Not an official Chick-fil-A, Inc\. product/.test(await page.innerText('footer')), 'and says plainly that this is not an official Chick-fil-A product');
  const body = await style('body', ['font-family', 'font-size', 'color']);
  ok(/^"?Nunito/.test(body['font-family']) && body['font-size'] === '16px' && body.color === rgb('#485259'), 'text is Nunito at 16px in the site\'s body gray', JSON.stringify(body));
  ok(await page.evaluate(() => [...document.querySelectorAll('select')].every(s => /data:image\/svg/.test(getComputedStyle(s).backgroundImage) && getComputedStyle(s).appearance === 'none')), 'menus use the same arrow everywhere');
  await page.locator('#bc > summary').click();
  const tags = await page.evaluate(() => Object.fromEntries(['fill'].map(k => { const e = document.querySelector('.pill.' + k); const cs = getComputedStyle(e); return [k, { r: cs.borderTopLeftRadius, bg: cs.backgroundColor, c: cs.color }]; })));
  ok(tags.fill.r === '4px' && tags.fill.bg === rgb('#FEEEEB') && tags.fill.c === rgb('#AF272F'), 'the check\'s labels are the site\'s tags (4px corners)', JSON.stringify(tags));

  // the heads-up before exporting with [brackets]: the site's dialog
  await page.click('#pptxBtn'); await page.waitForTimeout(400);
  ok(await page.evaluate(() => document.activeElement.id) === 'exportBack', 'the heads-up opens with focus on "Show me where"');
  const dlg = await style('#exportDlg', ['border-top-left-radius', 'width']);
  const veil = await page.evaluate(() => { const cs = getComputedStyle(document.getElementById('exportDlg'), '::backdrop'); return { bg: cs.backgroundColor, blur: cs.backdropFilter || cs.webkitBackdropFilter || '' }; });
  ok(dlg['border-top-left-radius'] === '24px' && parseFloat(dlg.width) <= 540 && veil.bg === 'rgba(0, 0, 0, 0.5)' && /blur/.test(veil.blur), 'it is a 24px card on the site\'s dark, softly blurred veil', JSON.stringify({ dlg, veil }));
  let sawDownload = false; page.once('download', () => { sawDownload = true; });
  await page.click('#exportClose'); await page.waitForTimeout(300);
  ok(await page.locator('#exportDlg[open]').count() === 0 && !sawDownload, 'the red X closes it without exporting anything');
  ok(await page.evaluate(() => document.activeElement === document.getElementById('pptxBtn') || document.activeElement === document.body), 'and focus comes back to the page');

  /* ---------- 2. the interface keeps the official look even when slide colors change ---------- */
  console.log('2. Slide settings do not restyle the interface');
  await page.evaluate(() => { document.getElementById('settings').open = true; const c = document.getElementById('cRed'); c.value = '#0000ff'; c.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(300);
  ok((await style('#genBtn', ['background-image']))['background-image'].includes('rgb(250, 3, 58)'), 'a custom slide accent color leaves the buttons red');
  ok((await page.locator('#slides .slide .band').first().evaluate(e => getComputedStyle(e).backgroundColor)) === 'rgb(0, 0, 255)', 'while the slides do take the new color');
  await page.evaluate(() => { const c = document.getElementById('cRed'); c.value = '#dd0031'; c.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('settings').open = false; });

  /* ---------- 3. every word is readable ---------- */
  console.log('3. Readable in every state');
  const audits = {};
  audits['welcome'] = await (async () => { await page.click('#newBtn'); await page.waitForTimeout(300); return page.evaluate(contrastAudit); })();
  await page.click('#genBtn'); await page.waitForTimeout(500);
  audits['outline with the check open'] = await page.evaluate(contrastAudit);
  await page.evaluate(() => { document.getElementById('settings').open = true; });
  audits['settings open'] = await page.evaluate(contrastAudit);
  await page.evaluate(() => { document.getElementById('settings').open = false; });
  await page.locator('.slide-wrap').nth(2).locator('[data-act=rewrite]').click().catch(() => {});
  await page.click('#pptxBtn'); await page.waitForTimeout(400);
  audits['export heads-up'] = await page.evaluate(contrastAudit);
  await page.click('#exportBack'); await page.waitForTimeout(300);
  await page.evaluate(() => { const l = document.getElementById('login'); l.hidden = false; document.getElementById('loginMsg').textContent = "Couldn't sign in. Try again."; });
  audits['sign-in'] = await page.evaluate(contrastAudit);
  await page.evaluate(() => { document.getElementById('login').hidden = true; });
  for (const [state, r] of Object.entries(audits)) ok(r.bad.length === 0 && r.checked > 8, `${state}: all ${r.checked} pieces of text pass WCAG AA`, r.bad.join(' | '));

  // the white text on the red gradient, across the band where letters sit
  const grad = await page.evaluate(() => {
    const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const stops = bg => bg.match(/rgb\(([^)]+)\)/g).map(s => s.match(/\d+/g).map(Number));
    const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const out = {};
    const probe = document.getElementById('genBtn');
    for (const [name, bg] of [['rest', getComputedStyle(probe).backgroundImage], ['pressed', 'linear-gradient(rgb(191, 3, 45), rgb(152, 11, 20))']]) {
      const [a, b] = stops(bg);
      out[name] = [0.3, 0.5, 0.7].map(t => 1.05 / (lum(mix(a, b, t)) + 0.05));
    }
    return out;
  });
  ok(grad.rest.every(r => r >= 4.5) && grad.pressed.every(r => r >= 4.5), 'white text on the red gradient is at least 4.5:1 where the letters sit', JSON.stringify(grad));

  /* ---------- 4. keyboard ---------- */
  console.log('4. Keyboard');
  await page.goto(URL, { waitUntil: 'networkidle' }); await page.waitForTimeout(700);
  await page.keyboard.press('Tab');
  const skip = await page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return { text: e.textContent, w: r.width, h: r.height }; });
  ok(/Skip to the slides/.test(skip.text) && skip.w > 100 && skip.h > 30, 'the first Tab shows a "Skip to the slides" link', JSON.stringify(skip));
  await page.evaluate(() => document.getElementById('genBtn').click());   // a deck, so the slide controls are on the page too
  await page.waitForTimeout(500);
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Tab');
  const unseen = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(260);    // the ring fades in over 200ms
    const f = await page.evaluate(() => {
      const e = document.activeElement; if (!e || e === document.body) return null;
      const cs = getComputedStyle(e), r = e.getBoundingClientRect();
      return { id: e.id || e.getAttribute('data-act') || e.tagName, kind: e.type || e.tagName, outline: cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineColor, ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2, shadow: cs.boxShadow !== 'none', edge: cs.borderTopColor, w: r.width };
    });
    if (f && !(f.ring || (f.shadow && f.edge === 'rgb(221, 0, 49)'))) unseen.push(`${f.id} (${f.kind}: ${f.outline}; edge ${f.edge})`);
  }
  ok(unseen.length === 0, 'every control reached by Tab shows a clear red focus ring', unseen.join(', '));
  await page.focus('#genBtn');
  ok((await style('#genBtn', ['outline-color', 'outline-width', 'outline-offset']))['outline-color'] === rgb('#DD0031'), 'the ring is the site\'s red, offset from the button');

  /* ---------- 5. messages ---------- */
  console.log('5. Messages');
  await page.click('#genBtn'); await page.waitForTimeout(300);
  const msg = async () => ({ cls: await page.getAttribute('#status', 'class'), ...(await style('#status', ['background-color', 'color'])), icon: await page.evaluate(() => getComputedStyle(document.getElementById('status'), '::before').maskImage || getComputedStyle(document.getElementById('status'), '::before').webkitMaskImage) });
  const good = await msg();
  ok(good.cls === 'ok' && good['background-color'] === rgb('#C5EFDE') && good.color === rgb('#00635B') && /svg/.test(good.icon), 'good news is the site\'s green with a check icon', JSON.stringify(good));
  // a slow reply shows the waiting state; a dropped connection shows the problem state
  const ai = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const q = await ai.newPage();
  const rough = { title: 'Lunch rush plan', slides: [S({ layout: 'title', title: 'Our amazing lunch plan!', subtitle: 'Team Members' }), S({ layout: 'bullets', title: 'Overview', bullets: ['Greet every Guest!!', 'Leverage the second lane', 'Wait times drop 40% by 2027'], notes: 'Say it plainly.' }), S({ layout: 'closing', title: 'Practice greeting every Guest', subtitle: 'Your trainer will check in today' })] };
  await q.route('https://api.anthropic.com/**', async r => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    await new Promise(res => setTimeout(res, 1500));
    r.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body: stream(JSON.stringify(rough)) });
  });
  await q.goto(URL, { waitUntil: 'networkidle' });
  await q.evaluate(() => { document.getElementById('settings').open = true; });
  await q.fill('#apiKey', 'sk-ant-test'); await q.fill('#prompt', 'Plan for the lunch rush'); await q.selectOption('#count', '6');
  await q.click('#genBtn'); await q.waitForTimeout(500);
  const busy = await q.evaluate(() => { const s = document.getElementById('status'), p = getComputedStyle(s, '::before'); return { cls: s.className, bg: getComputedStyle(s).backgroundColor, anim: p.animationName }; });
  ok(busy.cls === 'busy' && busy.bg === rgb('#E6F5F9') && busy.anim === 'spin', 'while waiting it shows the site\'s blue information box with a turning ring', JSON.stringify(busy));
  await q.emulateMedia({ reducedMotion: 'reduce' });
  ok(await q.evaluate(() => getComputedStyle(document.getElementById('status'), '::before').animationName) === 'none', 'and the ring stands still for people who ask for less motion');
  await q.waitForFunction(() => /is ready:/.test(document.getElementById('status').textContent), null, { timeout: 15000 });
  await q.unroute('https://api.anthropic.com/**'); await q.route('https://api.anthropic.com/**', r => r.abort());
  await q.click('#genBtn'); await q.waitForFunction(() => /Couldn't reach Claude/.test(document.getElementById('status').textContent), null, { timeout: 30000 });
  const bad = await q.evaluate(() => { const s = document.getElementById('status'); return { cls: s.className, bg: getComputedStyle(s).backgroundColor, c: getComputedStyle(s).color }; });
  ok(bad.cls === 'err' && bad.bg === rgb('#FBE0DB') && bad.c === rgb('#AF272F'), 'a problem is the site\'s soft red box, not a loud one', JSON.stringify(bad));
  const brandBox = await q.evaluate(() => ({ attention: document.getElementById('bc').classList.contains('attention'), warn: !!document.querySelector('.pill.fix'), checkBlue: getComputedStyle(document.querySelector('.pill.check')).backgroundColor }));
  ok(brandBox.attention && brandBox.warn && brandBox.checkBlue === rgb('#004F71'), 'the Brand check shows Fix in red and Check in blue');
  await ai.close();

  /* ---------- 6. nothing but real words and line icons ---------- */
  console.log('6. No emoji, no arrow characters');
  await page.goto(URL, { waitUntil: 'networkidle' }); await page.waitForTimeout(600);
  await page.click('#genBtn'); await page.waitForTimeout(400); await page.locator('#bc > summary').click();
  const glyphs = await page.evaluate(() => {
    const re = /[\p{Extended_Pictographic}\u2190-\u21FF\u25A0-\u25FF\u2700-\u27BF]/u, found = [];
    document.querySelectorAll('header, .panel.controls, .toolbar, footer, .bc, dialog, .login, .slide-ctrl, .notes-label, .add-row').forEach(root => {
      for (const t of [root.textContent, ...[...root.querySelectorAll('[title],[aria-label],[placeholder]')].flatMap(e => [e.title, e.getAttribute('aria-label'), e.placeholder])]) if (t && re.test(t)) found.push(t.slice(0, 40));
    });
    return { found, icons: document.querySelectorAll('svg.ic use').length };
  });
  ok(glyphs.found.length === 0, 'no emoji or arrow characters anywhere in the interface', glyphs.found.join(' | '));
  ok(glyphs.icons >= 20, 'icons are drawn lines from the page\'s own set', String(glyphs.icons));
  const unresolved = await page.evaluate(() => [...document.querySelectorAll('svg.ic use')].filter(u => !document.querySelector(u.getAttribute('href'))).map(u => u.getAttribute('href')));
  ok(unresolved.length === 0, 'every icon points to a drawing that exists', unresolved.join(', '));
  ok(await page.evaluate(() => [...document.querySelectorAll('svg.ic')].every(s => s.getAttribute('aria-hidden') === 'true')), 'and icons are hidden from screen readers (the words beside them say it)');
  ok(await page.evaluate(() => [...document.querySelectorAll('button')].every(b => b.textContent.trim() || b.getAttribute('aria-label'))), 'every button has a name');

  // text sizes come from the site's own scale (11, 12, 14, 16, 18, 20), then headings from 24px up
  const sizes = await page.evaluate(() => {
    const seen = {};
    document.querySelectorAll('body *').forEach(el => {
      if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return;
      if (el.closest('.slide, [hidden], .sr-only, script, style, svg, #present')) return;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
      const px = parseFloat(getComputedStyle(el).fontSize); (seen[px] ??= []).push(el.textContent.trim().slice(0, 20));
    });
    return seen;
  });
  const offScale = Object.keys(sizes).map(Number).filter(px => px < 24 && ![11, 12, 14, 16, 18, 20].includes(px));
  ok(offScale.length === 0, 'every size of interface text below 24px is on the site\'s scale (12, 14, 16, 18, 20)', offScale.map(px => `${px}px: ${sizes[px].slice(0, 3).join(' / ')}`).join(' | '));

  /* ---------- 7. layouts at every size ---------- */
  console.log('7. Sizes');
  const widths = [1440, 1280, 1100, 1024, 768, 390];
  for (const w of widths) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(250);
    const m = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, header: document.querySelector('header').getBoundingClientRect().height }));
    ok(m.over <= 1, `${w}px wide: no sideways scrolling`, JSON.stringify(m));
  }
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(250);
  const tops = await page.evaluate(() => ['undoBtn', 'redoBtn', 'newBtn', 'openBtn', 'saveBtn', 'presentBtn', 'pdfBtn', 'pptxBtn'].map(id => Math.round(document.getElementById(id).getBoundingClientRect().top)));
  ok(new Set(tops).size === 1, 'on a laptop the whole toolbar is one tidy row', tops.join(','));
  ok(await page.evaluate(() => document.querySelector('header').getBoundingClientRect().height <= 84), 'and the header is one row');

  /* ---------- 8. a phone: thumb-sized targets ---------- */
  console.log('8. Phone');
  const touch = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const t = await touch.newPage();
  await t.goto(URL, { waitUntil: 'networkidle' }); await t.waitForTimeout(700);
  ok(await t.evaluate(() => matchMedia('(pointer: coarse)').matches), 'the phone is recognised as a touch screen');
  await t.click('#genBtn'); await t.waitForTimeout(900);
  await t.evaluate(() => document.getElementById('bc').open = true);
  await t.evaluate(() => { document.getElementById('settings').open = true; });
  const small = await t.evaluate(() => {
    const out = [];
    document.querySelectorAll('button, select, textarea, input:not([type=hidden]):not(.sr-only), summary, footer a, [role=textbox]').forEach(e => {
      if (e.closest('.slide, [hidden], dialog:not([open]), #present:not(.on), .login[hidden]')) return;
      const target = e.matches('input[type=checkbox]') ? (e.closest('label') || e) : e;
      const r = target.getBoundingClientRect(); if (!r.width || !r.height) return;
      if (e.matches('input[type=file]')) return;
      if (e.closest('.note') && e.tagName === 'A') return;
      if (Math.min(r.height, r.width) < 44 - 0.5) out.push(`${e.id || e.getAttribute('data-act') || e.getAttribute('data-bc') || e.className || e.tagName} ${Math.round(r.width)}x${Math.round(r.height)}`);
    });
    return out;
  });
  ok(small.length === 0, 'on a phone every button, menu and field is at least 44px', small.slice(0, 8).join(' | '));
  ok((await t.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, 'and the page doesn\'t scroll sideways');
  const scrolled = await t.evaluate(() => scrollY);
  ok(scrolled > 300, 'after generating, the phone scrolls down to the new presentation', String(scrolled));
  await touch.close();

  /* ---------- 9. print ---------- */
  console.log('9. PDF');
  const deck = { deck: { title: 'Print test', situation: 'Shift huddle', slides: [
    S({ layout: 'title', title: 'Every Guest feels welcome', subtitle: 'Shift huddle' }),
    S({ layout: 'bullets', title: 'Small habits make the difference', bullets: ['Look up and smile', 'Say hello', 'Offer to help'] }),
    S({ layout: 'stat', title: 'Our goal for every visit', stat: '4 min', statLabel: 'Goal: average time to hand-off' }),
    S({ layout: 'closing', title: 'Greet three Guests on your next shift', subtitle: 'Your trainer checks in today' })] } };
  const deckFile = path.join(TMP, 'print.json'); fs.writeFileSync(deckFile, JSON.stringify(deck));
  await page.goto(URL, { waitUntil: 'networkidle' }); await page.waitForTimeout(600);
  await page.locator('#openFile').setInputFiles(deckFile); await page.waitForTimeout(800);
  await page.locator('#bc > summary').click().catch(() => {});
  const pdfPath = path.join(TMP, 'print.pdf');
  fs.writeFileSync(pdfPath, await page.pdf({ preferCSSPageSize: true, printBackground: true }));
  const info = execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' });
  ok(/Pages:\s+4\b/.test(info), 'the PDF has exactly one page per slide (no header, cards, notes or footer)', info.match(/Pages:.*/)?.[0]);
  ok(/Page size:\s+960 x 540 pts/.test(info), 'each page is 16:9', info.match(/Page size:.*/)?.[0]);
  const text = execFileSync('pdftotext', [pdfPath, '-'], { encoding: 'utf8' });
  ok(!/Presentation builder|Brand check|Speaker notes|Not an official|Undo|Download PowerPoint/.test(text), 'and none of the app\'s own interface leaks into it');

  /* ---------- 10. sign-in screen ---------- */
  console.log('10. Sign-in screen');
  await page.evaluate(() => { document.body.classList.remove('booting'); document.getElementById('login').hidden = false; });
  await page.waitForTimeout(200);
  const lg = await page.evaluate(() => {
    const l = document.getElementById('login'), c = document.querySelector('.login-card'), band = getComputedStyle(l, '::after');
    return { bg: getComputedStyle(l).backgroundColor, card: getComputedStyle(c).borderTopLeftRadius, band: band.backgroundColor, bandH: band.height, logoH: document.getElementById('loginLogo').getBoundingClientRect().height, eyebrow: document.querySelector('.login-card .eyebrow').textContent, h2: getComputedStyle(document.getElementById('loginTitle')).color };
  });
  ok(lg.bg === rgb('#FCF9F4') && lg.card === '24px' && lg.band === rgb('#DD0031') && lg.bandH === '72px', 'cream page, white card, and a red band like the title slide', JSON.stringify(lg));
  ok(lg.logoH === 64 && lg.h2 === rgb('#004F71') && lg.eyebrow === 'Team sign-in', 'with the logo, a blue "Welcome" and a red kicker');

  ok(errs.length === 0, 'no page errors during the whole run', JSON.stringify(errs));
  await browser.close();
  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  if (failures.length) console.log('FAILED:', failures);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', e); process.exit(1); });

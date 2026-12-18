// Tests for running the page inside Claude (as a Claude artifact): asking Claude with no key or server, saving files,
// installing it as an app, and keeping the person's place. Claude's side is replaced by a small fake `window.claude`
// that records every call, so no account or network is needed. Run from the repo root:  node tests/claude.test.cjs
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

let pass = 0, fail = 0;
const failures = [];
const ok = (cond, name, extra = '') => {
  if (cond) { pass++; console.log('  ok  ', name); } else { fail++; failures.push(name); console.log('  FAIL', name, extra); }
};
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');

// The fake Claude. `cfg` says how it behaves; everything it is asked is kept on window.__mock.
function installFakeClaude(cfg) {
  const m = window.__mock = { calls: [], saved: [], installRequests: 0, opened: 0, icon: null, snapshot: null, ...cfg.state };
  const parse = text => { try { return JSON.parse(text); } catch { return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } };
  const answerFor = input => (/Rewrite slide/.test(input) ? cfg.slide : cfg.deck);
  const sample = async (input, opts = {}) => {
    m.calls.push({ input: String(input), modelTier: opts.modelTier, effort: opts.effort, cache: opts.cache, hasSignal: !!opts.signal, hasOnText: typeof opts.onText === 'function' });
    if (m.sampleMode.startsWith('error:')) throw { code: m.sampleMode.slice(6), message: 'fake', reason: m.reason };
    if (m.sampleMode === 'slow') {
      await new Promise((resolve, reject) => {
        const t = setTimeout(resolve, 4000);
        opts.signal?.addEventListener('abort', () => { clearTimeout(t); m.aborted = true; reject({ code: 'cancelled', message: 'stopped' }); });
      });
    }
    let text = JSON.stringify(answerFor(String(input)));
    if (m.sampleMode === 'fenced') text = 'Here is the deck:\n```json\n' + text + '\n```';
    for (const cut of [Math.floor(text.length / 3), Math.floor(text.length * 2 / 3), text.length]) {
      await new Promise(r => setTimeout(r, 120));
      opts.onText?.({ text: text.slice(0, cut), delta: text.slice(0, cut) });
    }
    return { text, truncated: m.sampleMode === 'truncated', modelTierApplied: 'default' };
  };
  if (m.hasJson) sample.json = async (input, opts) => {
    if (m.jsonMode === 'removed') throw { code: 'capability_removed', message: 'this Claude app has no JSON reader' };
    const r = await sample(input, opts);
    if (r.truncated) throw { code: 'invalid_json', message: 'cut short', text: r.text };
    return parse(r.text);
  };
  const downloads = { async save({ filename, data }) {
    if (m.downloadMode === 'declined') throw { code: 'declined', message: 'no' };
    m.saved.push({ filename, isBlob: data instanceof Blob, size: data.size });
    return { status: 'saved' };
  } };
  const install = {
    state: async () => m.installState,
    request: async () => { m.installRequests++; m.installState = 'installed'; return 'installed'; },
    open: async () => { m.opened++; return 'opened'; },
  };
  const desktop = { install };
  if (m.insideApp) Object.assign(desktop, { fs: {}, window: {}, app: { dock: { setIcon: async url => { m.icon = url; return { written: true }; } } } });
  const parts = { sample: m.noSample ? null : sample, downloads: m.noDownloads ? null : downloads, desktop: m.noDesktop ? null : desktop };
  window.claude = {
    use: async name => (name in parts ? parts[name] : null),
    hot: { snapshot: fn => { m.snapshot = fn; }, ready: cb => { m.ready = cb; if (m.hotData) cb(m.hotData); } },
  };
}

(async () => {
  const { S } = await import('./helpers/fake-anthropic.js');
  const deck4 = { title: 'Lunch rush plan', slides: [
    S({ layout: 'title', title: 'A warm welcome at every window', subtitle: 'Drive-thru Team Members' }),
    S({ layout: 'bullets', title: 'Every Guest should feel welcome', bullets: ['Look up and smile', 'Say hello', 'Offer to help'], notes: 'Say it plainly.' }),
    S({ layout: 'steps', title: 'Greet in three steps', bullets: ['Look up', 'Say hello', 'Offer help'], details: ['Make eye contact.', 'Use a warm greeting.', 'Ask how you can serve.'], notes: 'Practice it out loud.' }),
    S({ layout: 'closing', title: 'Greet three Guests on your next shift', subtitle: 'Your trainer checks in today', notes: 'Say the next step plainly.' }),
  ] };
  const slide = S({ layout: 'bullets', title: 'Every Guest hears a warm hello', bullets: ['Look up and smile', 'Say hello first'], notes: 'Short and kind.' });

  const browser = await chromium.launch();
  const open = async (state = {}, { initial = true } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
    const page = await ctx.newPage();
    page.errs = [];
    page.on('pageerror', e => page.errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) page.errs.push(m.text()); });
    await ctx.addInitScript(installFakeClaude, { deck: deck4, slide, state: { sampleMode: 'ok', hasJson: true, installState: 'available', ...state } });
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForTimeout(initial ? 900 : 100);
    return { ctx, page };
  };
  const mock = page => page.evaluate(() => JSON.parse(JSON.stringify({ ...window.__mock, snapshot: undefined, ready: undefined })));
  const status = page => page.innerText('#status');
  const generate = async (page, text = 'Plan for the lunch rush') => {
    await page.fill('#prompt', text); await page.selectOption('#count', '6'); await page.click('#genBtn');
  };
  const done = page => page.waitForFunction(() => /is ready:|Couldn't|Stopped|chose not|usage limit|a lot of requests|had a problem|declined|sign-in|read|cut off|too long|nothing|can't write slides/i.test(document.getElementById('status').textContent) && document.getElementById('genBtn').textContent === 'Generate presentation', null, { timeout: 20000 });

  /* ---------- 1. the page notices it is inside Claude ---------- */
  console.log('1. Opening inside Claude');
  let { ctx, page } = await open();
  ok(await page.evaluate(() => document.body.classList.contains('claude')), 'the page knows it is inside Claude');
  ok(await page.locator('#login').isHidden(), 'there is no team sign-in screen');
  await page.evaluate(() => { document.getElementById('settings').open = true; });
  ok(await page.locator('#apiKey').isHidden() && await page.locator('.claude-only').first().isVisible(), 'in settings: no API key box, and a note says Claude uses your own account');
  await page.evaluate(() => { document.getElementById('settings').open = false; });
  ok(/your own Claude account/.test(await page.innerText('#modeNote')), 'the note under Generate says the same');
  ok(await page.locator('#pdfBtn').isHidden(), 'the PDF button is hidden, because a page inside Claude can\'t open the print window');
  ok(await page.locator('#installBtn').isVisible() && /Install as an app/.test(await page.innerText('#installBtn')), 'an "Install as an app" button is offered');
  ok(page.errs.length === 0, 'no page errors', JSON.stringify(page.errs));

  /* ---------- 2. Claude writes the deck ---------- */
  console.log('2. Claude writes a presentation');
  await generate(page);
  await page.waitForTimeout(250);
  ok(await page.locator('#status.busy').count() === 1, 'while it works the page shows the waiting message');
  await done(page);
  ok(await page.locator('.slide-wrap').count() === 4, 'the deck it wrote appears', String(await page.locator('.slide-wrap').count()));
  ok(/is ready: 4 slides/.test(await status(page)) && await page.locator('#status.ok').count() === 1, 'and the page says it is ready');
  let m = await mock(page);
  const asked = m.calls[0];
  ok(m.calls.length === 1 && asked.hasSignal && asked.hasOnText && asked.cache === false && asked.modelTier === 'default' && asked.effort === 'medium', 'it asked once, streaming, with a Stop signal, fresh each time, on the everyday model', JSON.stringify({ ...asked, input: '' }));
  ok(/VOICE: HOSPITALITY FIRST/.test(asked.input) && /REPLY FORMAT/.test(asked.input) && /"leftBullets"/.test(asked.input) && /Plan for the lunch rush/.test(asked.input), 'the message carries the restaurant\'s writing rules, the answer format and the request');
  ok(!/Closed on Sundays/i.test('') && /closed on Sundays/.test(asked.input), 'including how Chick-fil-A restaurants work');
  ok(await page.locator('#bc').isVisible(), 'the Brand check runs on what Claude wrote');

  // rewriting one slide goes the same way
  await page.locator('.slide-wrap').nth(1).locator('[data-act=rewrite]').click();
  await page.fill('#rw1', 'shorter'); await page.click('[data-act=rewrite-go]');
  await page.waitForFunction(() => /is rewritten/.test(document.getElementById('status').textContent), null, { timeout: 15000 });
  ok((await page.locator('.slide-wrap').nth(1).locator('h2').innerText()) === 'Every Guest hears a warm hello', 'rewriting one slide replaces just that slide');
  m = await mock(page);
  ok(m.calls.length === 2 && /Rewrite slide 2/.test(m.calls[1].input) && /shorter/.test(m.calls[1].input), 'and sends the instruction');
  ok(page.errs.length === 0, 'no page errors while generating', JSON.stringify(page.errs));
  await ctx.close();

  /* ---------- 3. other ways Claude can answer ---------- */
  console.log('3. Odd answers and problems');
  ({ ctx, page } = await open({ hasJson: false, sampleMode: 'fenced' }));
  await generate(page); await done(page);
  ok(await page.locator('.slide-wrap').count() === 4, 'if the answer comes in a code fence with a sentence before it, it is still read');
  await ctx.close();
  ({ ctx, page } = await open({ jsonMode: 'removed' }));
  await generate(page); await done(page);
  m = await mock(page);
  ok(await page.locator('.slide-wrap').count() === 4 && m.calls.length === 1, 'an older Claude app with no JSON reader falls back to the plain answer, and still gets a deck', String(await page.locator('.slide-wrap').count()));
  await ctx.close();
  ({ ctx, page } = await open({ hasJson: false, sampleMode: 'truncated' }));
  await generate(page); await done(page);
  ok(/cut off/.test(await status(page)) && await page.locator('#status.err').count() === 1 && await page.locator('.slide-wrap').count() === 0, 'an answer that was cut short is explained, and no broken deck appears');
  await ctx.close();
  for (const [mode, reason, expect] of [['error:not_granted', '', /chose not to let this page ask Claude/], ['error:rate_limited', 'usage_limit', /usage limit/], ['error:rate_limited', '', /lot of requests/], ['error:upstream_error', '', /had a problem/], ['error:refused', '', /declined/], ['error:session_expired', '', /sign-in ended/], ['error:invalid_json', '', /couldn't be read/], ['error:not_declared', '', /can't write slides in this view/], ['error:capability_disabled', '', /can't write slides in this view/], ['error:capability_removed', '', /can't write slides in this view/]]) {
    ({ ctx, page } = await open({ sampleMode: mode, reason }));
    await generate(page); await done(page);
    ok(expect.test(await status(page)) && await page.locator('#status.err').count() === 1 && await page.locator('.slide-wrap').count() === 0, `${mode}${reason ? ' (' + reason + ')' : ''} is explained in plain words`, await status(page));
    await ctx.close();
  }
  ({ ctx, page } = await open({ sampleMode: 'slow' }));
  await generate(page); await page.waitForTimeout(600);
  ok((await page.innerText('#genBtn')) === 'Stop', 'the button becomes Stop while Claude works');
  await page.click('#genBtn'); await page.waitForTimeout(500);
  m = await mock(page);
  ok(/Stopped/.test(await status(page)) && m.aborted === true && (await page.innerText('#genBtn')) === 'Generate presentation', 'Stop tells Claude to stop and puts the button back');
  await ctx.close();

  /* ---------- 4. Claude can't write slides in this view ---------- */
  console.log('4. Claude not available');
  ({ ctx, page } = await open({ noSample: true }));
  ok(/can't write slides in this view/.test(await page.innerText('#modeNote')), 'the page says so up front');
  await page.click('#genBtn'); await page.waitForTimeout(600);
  ok(await page.locator('.slide-wrap').count() === 8 && /Your outline is ready/.test(await status(page)), 'and still gives the ready-made outline');
  ok(await page.locator('.slide-wrap').first().locator('[data-act=rewrite]').getAttribute('title') === "Claude can't write slides in this view", 'Rewrite with AI explains why it is off');
  await page.locator('.slide-wrap').first().locator('[data-act=rewrite]').click();
  ok(/Open the presentation builder in the Claude app/.test(await status(page)), 'and tells you what to do');
  await ctx.close();

  /* ---------- 5. saving files ---------- */
  console.log('5. Saving files');
  ({ ctx, page } = await open());
  await generate(page); await done(page);
  await page.click('#saveBtn'); await page.waitForTimeout(300);
  m = await mock(page);
  ok(m.saved.length === 1 && /\.deck\.json$/.test(m.saved[0].filename) && m.saved[0].isBlob && m.saved[0].size > 200, 'Save file goes through Claude\'s "downloads" ability', JSON.stringify(m.saved));
  ok(/Saved a deck file/.test(await status(page)), 'and says it saved');
  await page.click('#pptxBtn'); await page.waitForTimeout(200);
  if (await page.locator('#exportDlg[open]').count()) await page.click('#exportGo');
  await page.waitForFunction(() => /PowerPoint saved/.test(document.getElementById('status').textContent), null, { timeout: 20000 });
  m = await mock(page);
  ok(m.saved.length === 2 && /\.pptx$/.test(m.saved[1].filename) && m.saved[1].size > 20000, 'the PowerPoint file is handed to Claude to save', JSON.stringify(m.saved[1]));
  await ctx.close();
  ({ ctx, page } = await open({ downloadMode: 'declined' }));
  await generate(page); await done(page);
  await page.click('#saveBtn'); await page.waitForTimeout(300);
  ok(/Nothing was saved/.test(await status(page)) && await page.locator('#status.err').count() === 0, 'if the person says no to the save, the page just says nothing was saved');
  await ctx.close();
  ({ ctx, page } = await open({ noDownloads: true }));
  await generate(page); await done(page);
  await page.click('#saveBtn'); await page.waitForTimeout(300);
  ok(/can't save files/.test(await status(page)) && await page.locator('#status.err').count() === 1, 'if this view can\'t save files, the page explains how to get one');
  await ctx.close();

  /* ---------- 6. installing as an app ---------- */
  console.log('6. Installing as an app');
  ({ ctx, page } = await open());
  await page.click('#installBtn'); await page.waitForTimeout(400);
  m = await mock(page);
  ok(m.installRequests === 1 && /Claude is installing the app/.test(await status(page)), 'the button asks Claude to install the page');
  ok(/Open the app/.test(await page.innerText('#installBtn')), 'afterwards it offers to open the app instead');
  await page.click('#installBtn'); await page.waitForTimeout(300);
  m = await mock(page);
  ok(m.opened === 1 && m.installRequests === 1, 'and that opens it, without installing twice');
  await ctx.close();
  ({ ctx, page } = await open({ installState: 'unavailable' }));
  ok(await page.locator('#installBtn').isHidden(), 'where Claude can\'t install it, the button is hidden');
  await ctx.close();
  ({ ctx, page } = await open({ insideApp: true, installState: 'installed' }));
  await page.waitForFunction(() => window.__mock.icon, null, { timeout: 8000 }).catch(() => {});
  m = await mock(page);
  ok(typeof m.icon === 'string' && m.icon.startsWith('data:image/png;base64,') && m.icon.length * 0.75 < 256 * 1024, 'inside the installed app the page gives it its own icon, a PNG under 256 KB');
  const dims = await page.evaluate(src => new Promise(res => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = i.naturalWidth; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const px = (x, y) => [...g.getImageData(x, y, 1, 1).data]; const n = i.naturalWidth; res({ w: i.naturalWidth, h: i.naturalHeight, corner: px(2, 2), tile: px(Math.round(n * 0.2), Math.round(n * 0.5)), logoRed: (() => { let red = 0; const d = g.getImageData(0, 0, n, n).data; for (let k = 0; k < d.length; k += 4) if (d[k] > 190 && d[k + 1] < 90 && d[k + 2] < 90 && d[k + 3] > 200) red++; return red; })() }); }; i.src = src; }), m.icon);
  ok(dims.w === dims.h && dims.w >= 256 && dims.corner[3] === 0 && dims.tile[0] > 240 && dims.logoRed > 500, 'a square tile with clear corners, a white face and the logo\'s red on it', JSON.stringify(dims));
  await ctx.close();

  /* ---------- 7. keeping your place when a new version is published ---------- */
  console.log('7. Keeping your place');
  ({ ctx, page } = await open({ hotData: { deck: deck4, situation: 'Catering pitch', form: { prompt: 'Pitch for the picnic', audience: 'Church staff', count: '10', tone: 'Professional' } } }));
  await page.waitForTimeout(300);
  ok(await page.locator('.slide-wrap').count() === 4 && await page.inputValue('#prompt') === 'Pitch for the picnic' && await page.inputValue('#audience') === 'Church staff', 'a reloaded page gets back the deck and the form');
  ok(await page.locator('#situations .chip.on').innerText() === 'Catering pitch', 'and the situation');
  const snap = await page.evaluate(() => JSON.parse(JSON.stringify(window.__mock.snapshot())));
  ok(snap.deck?.slides?.length === 4 && snap.form.prompt === 'Pitch for the picnic' && snap.situation === 'Catering pitch' && !('apiKey' in snap.form), 'what it hands to Claude to remember is plain data, with no key in it');
  await ctx.close();

  /* ---------- 8. anywhere else nothing changes ---------- */
  console.log('8. Outside Claude');
  const plain = await (await browser.newContext({ viewport: { width: 1440, height: 950 } })).newPage();
  await plain.goto(URL, { waitUntil: 'networkidle' }); await plain.waitForTimeout(700);
  ok(!(await plain.evaluate(() => document.body.classList.contains('claude'))) && await plain.locator('#installBtn').isHidden() && await plain.locator('.claude-only').first().isHidden() && await plain.locator('#pdfBtn').isVisible(), 'a normal browser shows no Claude-only parts and still has the PDF button');
  ok(await plain.locator('#apiKey').count() === 1, 'and still has the API key box');

  await browser.close();
  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  if (failures.length) console.log('FAILED:', failures);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', e); process.exit(1); });

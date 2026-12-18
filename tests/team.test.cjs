// Browser tests for team mode: the page served by the real server, with a fake Anthropic behind it.
// Needs Node and Playwright (npm i -D playwright, then npx playwright install chromium).
// Run from the repo root:  node tests/team.test.cjs
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');

let pass = 0, fail = 0;
const failures = [];
const ok = (cond, name, extra = '') => {
  if (cond) { pass++; console.log('  ok  ', name); } else { fail++; failures.push(name); console.log('  FAIL', name, extra); }
};

const MARIA = 'tulip-river-4821';
const JORDAN = 'cedar-lake-9034';
const KEY = 'sk-ant-test-FAKEKEY-123';
const INDEX = path.resolve(__dirname, '..', 'index.html');
// Exports ask first when [brackets] are still on the slides; click through if that happens.
async function exportPptx(page) {
  const [dl] = await Promise.all([page.waitForEvent('download'), (async () => { await page.click('#pptxBtn'); if (await page.locator('#exportDlg[open]').count()) await page.click('#exportGo'); })()]);
  return dl;
}
const DONE = () => /is ready:|Couldn't|Please sign|sign in|Stopped|used all|budget|declined|account|busy|cut off|wrong|server/i.test(document.getElementById('status').textContent)
  && document.getElementById('genBtn').textContent === 'Generate presentation';

(async () => {
  const { loadConfig } = await import('../server/config.js');
  const { createApp } = await import('../server/app.js');
  const { deckSchema, slideSchema, loadSystemPrompt } = await import('../server/prompts.js');
  const { startFakeAnthropic, GOOD_DECK } = await import('./helpers/fake-anthropic.js');

  const fake = await startFakeAnthropic();
  const servers = [];
  async function startServer(env = {}) {
    const config = loadConfig({
      ANTHROPIC_API_KEY: KEY,
      ACCESS_CODES: `Maria:${MARIA},Jordan:${JORDAN}`,
      ANTHROPIC_BASE_URL: fake.url,
      ANTHROPIC_MAX_RETRIES: '0',
      DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'pb-team-')),
      LIMIT_DECKS_PER_HOUR: '100',
      LIMIT_REWRITES_PER_HOUR: '100',
      DAILY_BUDGET_USD: '100',
      ...env,
    }, { heartbeatMs: 1000, failDelayMs: 0, logRequests: false });
    const app = createApp(config, { log: () => {} });
    const { url } = await app.listen(0, '127.0.0.1');
    const s = { url, app, stop: () => app.close({ graceMs: 100 }) };
    servers.push(s);
    return s;
  }

  const browser = await chromium.launch();
  const contexts = [];
  async function newPage(opts = {}) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true, ...opts });
    contexts.push(ctx);
    const page = await ctx.newPage();
    page.errs = [];
    page.requests = [];
    page.on('pageerror', e => page.errs.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) page.errs.push('console: ' + m.text()); });
    page.on('request', r => page.requests.push(r.url()));
    await page.addInitScript(() => {
      window.__csp = [];
      document.addEventListener('securitypolicyviolation', e => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    });
    return page;
  }
  const signIn = async (page, code) => {
    await page.fill('#loginCode', code);
    await page.press('#loginCode', 'Enter');
    await page.waitForSelector('#login', { state: 'hidden', timeout: 8000 });
  };
  const status = page => page.innerText('#status');
  const slideCount = page => page.locator('.slide-wrap').count();
  const csp = page => page.evaluate(() => window.__csp);
  const generateDeck = async (page, prompt = 'A pitch to a local church for Sunday lunch catering') => {
    await page.fill('#prompt', prompt);
    await page.click('#genBtn');
    await page.waitForFunction(DONE, null, { timeout: 20000 });
  };

  const main = await startServer();
  fake.reset();

  /* ---------- 1. the sign-in screen ---------- */
  console.log('1. Sign-in screen');
  let page = await newPage();
  await page.goto(main.url, { waitUntil: 'networkidle' });
  ok(await page.locator('#login').isVisible(), 'asks for a team code before showing the app');
  ok(await page.evaluate(() => document.querySelector('main').inert && document.querySelector('header').inert), 'the app behind it is inert (no keyboard or screen-reader access)');
  ok(await page.evaluate(() => document.activeElement?.id === 'loginCode'), 'the code box has focus');
  ok(!(await page.evaluate(() => document.body.classList.contains('booting'))), 'no blank page while signed out');
  ok(await page.locator('#whoamiBox').isHidden(), 'no "signed in as" while signed out');
  ok((await page.evaluate(() => document.getElementById('loginLogo').naturalWidth)) > 0, 'the logo shows on the sign-in screen');
  ok((await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)), 'no sideways scrolling');
  await page.fill('#loginCode', 'definitely-wrong-code');
  await page.click('#loginBtn');
  await page.waitForFunction(() => document.getElementById('loginMsg').textContent.length > 0);
  ok(/didn't work/.test(await page.innerText('#loginMsg')), 'a wrong code gets a plain message');
  ok(await page.locator('#login').isVisible(), 'and stays on the sign-in screen');
  await page.fill('#loginCode', '');
  await page.click('#loginBtn');
  ok(/Enter your team access code/.test(await page.innerText('#loginMsg')), 'an empty code is caught in the page');
  await signIn(page, 'TULIP RIVER 4821');
  ok(await page.locator('#whoamiBox').isVisible() && (await page.innerText('#whoami')) === 'Maria', 'signed in as Maria (code typed with capitals and spaces)');
  ok(await page.evaluate(() => !document.querySelector('main').inert), 'the app is usable again');
  ok(await page.locator('#apiKey').isHidden(), 'no API key box in team mode');
  await page.click('#settingsBtn');
  ok(await page.locator('.team-only').first().isVisible(), 'settings explain that the team account is used');
  ok(/team's shared account/.test(await page.innerText('#modeNote')), 'the mode note mentions the team account');
  ok(!(await page.evaluate(() => document.cookie.includes('pb_session'))), 'the session cookie is not readable by page scripts');
  const cookies = await page.context().cookies();
  const c = cookies.find(x => x.name === 'pb_session');
  ok(c && c.httpOnly && c.sameSite === 'Lax', 'the cookie is HttpOnly and SameSite=Lax');
  ok(!page.requests.some(u => /esm\.sh|api\.anthropic\.com/.test(u)), 'the page loaded no Anthropic library and never contacted Anthropic');
  ok((await csp(page)).length === 0, 'no security-policy violations', JSON.stringify(await csp(page)));
  ok(page.errs.length === 0, 'no page errors', JSON.stringify(page.errs));

  /* ---------- 2. generate through the server ---------- */
  console.log('2. Generating through the server');
  await generateDeck(page);
  ok(/is ready: 8 slides/.test(await status(page)), 'finishes with a done message', await status(page));
  ok(await slideCount(page) === 8, 'eight slides');
  ok(fake.state.requests.length === 1, 'exactly one request reached Claude');
  const up = fake.state.requests[0];
  ok(up.headers.authorization === `Bearer ${KEY}`, 'it used the server-held key');
  ok(up.body.system === loadSystemPrompt(), 'with the shared writing rules');
  ok(JSON.stringify(up.body.output_config.format.schema) === JSON.stringify(deckSchema), 'and the same deck schema');
  ok(/Request: A pitch to a local church/.test(up.body.messages[0].content) && /exactly 8/.test(up.body.messages[0].content), 'with this person\'s request');
  ok(!page.requests.some(u => /api\.anthropic\.com|esm\.sh/.test(u)), 'the browser still never contacted Anthropic');
  const stored = await page.evaluate(() => Object.keys(localStorage));
  ok(stored.includes('deck.u.maria.current') && !stored.includes('deck.current'), 'the deck is saved under Maria\'s own key');
  ok(!stored.some(k => /key$/.test(k)) && !(await page.evaluate(() => JSON.stringify(localStorage)).then(t => t.includes('sk-ant'))), 'no API key anywhere in the browser');
  ok((await page.locator('.slide-wrap').nth(2).locator('.notes').innerText()).includes('Say it plainly'), 'speaker notes arrive');
  ok((await csp(page)).length === 0 && page.errs.length === 0, 'still no policy violations or errors', JSON.stringify([await csp(page), page.errs]));

  /* ---------- 3. rewrite one slide ---------- */
  console.log('3. Rewriting a slide');
  fake.reset();
  await page.locator('.slide-wrap').nth(2).locator('[data-act=rewrite]').click();
  await page.fill('#rw2', 'make it shorter');
  await page.click('[data-act=rewrite-go]');
  await page.waitForFunction(() => /rewritten/.test(document.getElementById('status').textContent), null, { timeout: 15000 });
  ok((await page.locator('.slide-wrap').nth(2).locator('h2').innerText()) === 'Waits cost us Guests every lunch', 'only that slide changed');
  ok(await slideCount(page) === 8, 'still eight slides');
  ok(/make it shorter/.test(fake.state.requests[0].body.messages[0].content), 'the instruction was sent');
  ok(JSON.stringify(fake.state.requests[0].body.output_config.format.schema) === JSON.stringify(slideSchema), 'using the one-slide schema');
  await page.click('#undoBtn');
  ok((await page.locator('.slide-wrap').nth(2).locator('h2').innerText()) === 'Cars back up at 12:15 every day', 'undo brings the old slide back');

  /* ---------- 4. exports under the strict policy ---------- */
  console.log('4. Exports, present mode and reload');
  const dl = await exportPptx(page);
  const pptxPath = path.join(os.tmpdir(), 'team-test.pptx');
  await dl.saveAs(pptxPath);
  ok(fs.statSync(pptxPath).size > 20000 && /\.pptx$/.test(dl.suggestedFilename()), 'PowerPoint downloads');
  await page.waitForFunction(() => /PowerPoint downloaded/.test(document.getElementById('status').textContent), null, { timeout: 8000 });
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  ok(pdf.length > 5000, 'PDF prints');
  await page.click('#presentBtn');
  ok(await page.locator('#present.on').count() === 1, 'present mode opens');
  await page.keyboard.press('Escape');
  ok((await csp(page)).length === 0, 'no policy violations from exports or present mode', JSON.stringify(await csp(page)));
  await page.reload({ waitUntil: 'networkidle' });
  ok(await page.locator('#login').isHidden() && (await page.innerText('#whoami')) === 'Maria', 'a reload keeps the session');
  ok(await slideCount(page) === 8, 'and the deck');
  ok(page.errs.length === 0, 'no errors after exports and reload', JSON.stringify(page.errs));

  /* ---------- 5. Stop ---------- */
  console.log('5. Stop');
  fake.reset();
  fake.state.mode = 'hang';
  const before = await slideCount(page);
  await page.fill('#prompt', 'This will be stopped');
  await page.click('#genBtn');
  await page.waitForFunction(() => document.getElementById('genBtn').textContent === 'Stop');
  ok(true, 'the button becomes Stop');
  await page.waitForFunction(() => /Planning|Writing/.test(document.getElementById('status').textContent));
  await page.click('#genBtn');
  await page.waitForFunction(DONE, null, { timeout: 8000 });
  ok(/Stopped/.test(await status(page)), 'Stop says so', await status(page));
  ok(await slideCount(page) === before, 'the deck is unchanged');
  await page.waitForFunction(() => true);
  let waited = 0; while (fake.state.aborted < 1 && waited < 3000) { await new Promise(r => setTimeout(r, 50)); waited += 50; }
  ok(fake.state.aborted === 1, 'the server told Claude to stop (so nothing more is billed)');
  fake.reset();

  /* ---------- 6. problems are explained in plain words ---------- */
  console.log('6. Error messages');
  const problems = [['http401', /AI account isn't accepting requests/], ['http500', /busy or having a problem/], ['refusal', /declined/], ['max_tokens', /cut off/], ['text', /couldn't be read/], ['drop', /reach Claude/]];
  for (const [mode, expected] of problems) {
    fake.reset(); fake.state.mode = mode;
    await generateDeck(page, 'Error case ' + mode);
    const text = await status(page);
    ok(expected.test(text), `${mode}: "${text.slice(0, 70)}"`);
    ok(!text.includes('sk-ant') && !text.includes('secret upstream detail'), `${mode}: no key or upstream detail shown`);
    ok(await slideCount(page) === before, `${mode}: the deck is unchanged`);
  }
  fake.reset();

  /* ---------- 7. the session ends mid-use ---------- */
  console.log('7. Session ends while working');
  await page.context().clearCookies();
  await page.fill('#prompt', 'After the session ended');
  await page.click('#genBtn');
  await page.waitForSelector('#login', { state: 'visible', timeout: 8000 });
  ok(/session ended/i.test(await page.innerText('#loginMsg')), 'a clear sign-in message appears');
  ok(await slideCount(page) === before, 'the deck is still there');
  ok(/sign in/i.test(await status(page)), 'the status explains', await status(page));
  await page.reload({ waitUntil: 'networkidle' });
  ok(await page.locator('#login').isVisible(), 'a reload now asks for the code');
  await signIn(page, MARIA);
  ok(await slideCount(page) === before, 'after signing in again the deck is restored');
  await generateDeck(page, 'After signing in again');
  ok(/is ready:/.test(await status(page)), 'generating works again');

  /* ---------- 8. sign out, and each person's own work ---------- */
  console.log('8. Sign out and separate saved work');
  await page.fill('#prompt', "Maria's own prompt");
  await page.waitForTimeout(150);
  await page.click('#signOutBtn');
  await page.waitForSelector('#login', { state: 'visible', timeout: 8000 });
  ok(await page.locator('#whoamiBox').isHidden(), 'signed out');
  await signIn(page, JORDAN);
  ok((await page.innerText('#whoami')) === 'Jordan', 'Jordan signs in on the same computer');
  ok(await slideCount(page) === 0, "Jordan doesn't see Maria's deck");
  ok((await page.inputValue('#prompt')) === '', "or Maria's prompt");
  await page.fill('#prompt', "Jordan's own prompt");
  await page.waitForTimeout(150);
  await page.click('#signOutBtn');
  await page.waitForSelector('#login', { state: 'visible' });
  await signIn(page, MARIA);
  ok(await slideCount(page) === 8 && (await page.inputValue('#prompt')) === "Maria's own prompt", "Maria gets her deck and prompt back");
  // The session ends and a different person signs in on the same page
  await page.context().clearCookies();
  await page.click('#genBtn');
  await page.waitForSelector('#login', { state: 'visible' });
  await page.fill('#loginCode', JORDAN);
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle' }), page.press('#loginCode', 'Enter')]);
  ok((await page.innerText('#whoami')) === 'Jordan' && await slideCount(page) === 0, "a different person signing in gets their own page, not Maria's unsaved work");
  ok(page.errs.length === 0, 'no errors during sign-out and switching', JSON.stringify(page.errs));

  /* ---------- 9. limits are explained ---------- */
  console.log('9. Limits');
  fake.reset();
  const limited = await startServer({ LIMIT_DECKS_PER_HOUR: '1' });
  const p2 = await newPage();
  await p2.goto(limited.url, { waitUntil: 'networkidle' });
  await signIn(p2, MARIA);
  await generateDeck(p2, 'first');
  ok(/is ready:/.test(await status(p2)), 'the first deck works');
  await generateDeck(p2, 'second');
  const lim = await status(p2);
  ok(/used all 1 presentations for this hour/.test(lim) && /try again in/.test(lim), 'the hourly limit is explained with a time', lim);
  ok(await slideCount(p2) === 8, 'the deck is unchanged');
  const budget = await startServer({ DAILY_BUDGET_USD: '0.01' });
  const p3 = await newPage();
  await p3.goto(budget.url, { waitUntil: 'networkidle' });
  await signIn(p3, MARIA);
  await generateDeck(p3, 'over budget');
  ok(/budget for the last 24 hours/.test(await status(p3)), 'the budget limit is explained', await status(p3));

  /* ---------- 10. unreachable server, static hosting, phone ---------- */
  console.log('10. Offline, plain hosting and phones');
  const p4 = await newPage();
  await p4.route('**/api/session', r => r.abort());
  await p4.goto(main.url, { waitUntil: 'networkidle' });
  ok(await p4.locator('#login').isVisible() && /Can't reach the server/.test(await p4.innerText('#loginMsg')), 'if the server can\'t be reached the page says so');
  await p4.unroute('**/api/session');
  await signIn(p4, MARIA);
  ok((await p4.innerText('#whoami')) === 'Maria', 'and signing in works once it can');

  const staticServer = http.createServer((req, res) => {
    if (req.url === '/' ) { res.writeHead(200, { 'content-type': 'text/html' }); res.end(fs.readFileSync(INDEX)); }
    else { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found'); }
  });
  await new Promise(r => staticServer.listen(0, '127.0.0.1', r));
  const p5 = await newPage();
  await p5.goto(`http://127.0.0.1:${staticServer.address().port}/`, { waitUntil: 'networkidle' });
  ok(await p5.locator('#login').isHidden(), 'on a plain web host (no team server) there is no sign-in');
  ok(await p5.locator('#apiKey').isVisible() === false && (await p5.evaluate(() => document.body.classList.contains('team'))) === false, 'the personal-key mode is used');
  await p5.click('#settingsBtn');
  ok(await p5.locator('#apiKey').isVisible(), 'the API key box is available there');
  ok(p5.errs.length === 0, 'no errors in personal-key mode', JSON.stringify(p5.errs));
  staticServer.close();

  const phone = await newPage({ viewport: { width: 390, height: 844 } });
  await phone.goto(main.url.replace('http://127.0.0.1', 'http://localhost'), { waitUntil: 'networkidle' });
  ok(await phone.locator('#login').isVisible(), 'the sign-in screen appears on a phone (also via the localhost name)');
  ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'and fits without sideways scrolling');
  const box = await phone.locator('.login-card').boundingBox();
  ok(box && box.x >= 0 && box.x + box.width <= 390, 'the card fits the screen');

  /* ---------- done ---------- */
  for (const c of contexts) await c.close();
  await browser.close();
  for (const s of servers) await s.stop();
  await fake.close();
  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  if (failures.length) console.log('FAILED:', failures);
  process.exit(fail ? 1 : 0);
})().catch(err => { console.error('TEST CRASH', err); process.exit(1); });

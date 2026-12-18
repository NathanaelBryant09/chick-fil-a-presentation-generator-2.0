// A stand-in for api.anthropic.com used by the tests, so no real key or network is needed.
// Set `fake.state.mode` to choose what the next requests do.
import http from 'node:http';

export const S = overrides => ({
  layout: 'bullets', title: '', subtitle: '', bullets: [], details: [], leftHeading: '', leftBullets: [],
  rightHeading: '', rightBullets: [], stat: '', statLabel: '', quote: '', attribution: '', notes: '',
  ...overrides,
});

export const GOOD_DECK = {
  title: 'Second lane proposal',
  slides: [
    S({ layout: 'title', title: 'A second lane cuts lunch waits', subtitle: 'Leadership team, January' }),
    S({ layout: 'agenda', title: 'Here is what we cover in 15 minutes', bullets: ['The problem', 'The idea', 'The evidence', 'The ask'] }),
    S({ layout: 'bullets', title: 'Cars back up at 12:15 every day', bullets: ['Line reaches the street', 'Guests wait 7+ minutes', 'Team Members rush'], notes: 'Say it plainly.' }),
    S({ layout: 'twoColumn', title: 'One lane today, two lanes proposed', leftHeading: 'Now', leftBullets: ['One order point', 'Single file'], rightHeading: 'Proposed', rightBullets: ['Two order points', 'Merge at the window'] }),
    S({ layout: 'stat', title: 'Waits drop at peak', stat: '[#] min', statLabel: 'Goal: average peak wait' }),
    S({ layout: 'quote', quote: 'We are better together.', attribution: '' }),
    S({ layout: 'section', title: 'The ask', subtitle: 'What we need' }),
    S({ layout: 'closing', title: 'Approve a two-week trial', subtitle: 'Owner-Operator decides by Friday' }),
  ],
};
export const GOOD_SLIDE = S({ layout: 'bullets', title: 'Waits cost us Guests every lunch', bullets: ['Short and clear'], notes: 'new' });

const sse = events => events.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function startFakeAnthropic() {
  const state = {
    mode: 'ok',                  // ok | text | refusal | max_tokens | hang | http401 | http429 | http500 | http400 | http404 | drop
    rawText: 'this is not json', // used by mode "text"
    usage: { input_tokens: 1200, output_tokens: 4000 },
    chunkDelayMs: 0,
    requests: [],
    active: 0,
    aborted: 0,
  };

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', async () => {
      let body = null;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* not JSON */ }
      state.requests.push({ method: req.method, url: req.url, headers: req.headers, body });
      state.active++;
      res.on('close', () => { state.active--; if (!res.writableEnded) state.aborted++; });

      const mode = state.mode;
      if (mode === 'drop') return req.socket.destroy();
      const errors = { http401: [401, 'authentication_error', 'invalid x-api-key'], http429: [429, 'rate_limit_error', 'rate limited'],
        http500: [500, 'api_error', 'upstream exploded'], http400: [400, 'invalid_request_error', 'bad param'], http404: [404, 'not_found_error', 'model missing'] };
      if (errors[mode]) {
        const [status, type, message] = errors[mode];
        res.writeHead(status, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ type: 'error', error: { type, message: `${message} (secret upstream detail)` } }));
      }

      const isDeck = Boolean(body?.output_config?.format?.schema?.properties?.slides);
      const text = mode === 'text' ? state.rawText : JSON.stringify(isDeck ? state.deck ?? GOOD_DECK : state.slide ?? GOOD_SLIDE);
      const stopReason = mode === 'refusal' ? 'refusal' : mode === 'max_tokens' ? 'max_tokens' : 'end_turn';

      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      res.write(sse([
        { type: 'message_start', message: { id: 'msg_fake', type: 'message', role: 'assistant', model: body?.model ?? 'fake', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: state.usage.input_tokens, output_tokens: 1 } } },
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      ]));
      if (mode === 'hang') { res.write(sse([{ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '{"title":"x","slides":[{"layout":"title"' } }])); return; }

      for (let i = 0; i < text.length; i += 40) {
        if (state.chunkDelayMs) await wait(state.chunkDelayMs);
        if (res.destroyed) return;
        res.write(sse([{ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(i, i + 40) } }]));
      }
      res.write(sse([
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: state.usage.output_tokens } },
        { type: 'message_stop' },
      ]));
      res.end();
    });
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    state,
    reset() { Object.assign(state, { mode: 'ok', chunkDelayMs: 0, usage: { input_tokens: 1200, output_tokens: 4000 }, requests: [], aborted: 0 }); },
    close() { return new Promise(resolve => { server.close(() => resolve()); server.closeAllConnections?.(); }); },
  };
}

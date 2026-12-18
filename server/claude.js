// Calls Claude on behalf of signed-in people. The model, token limits, thinking mode and system
// prompt are fixed here, so nobody can use the shared key for anything but writing slides.
import Anthropic from '@anthropic-ai/sdk';
import { deckSchema, slideSchema } from './prompts.js';

export class AiError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.name = 'AiError';
    this.code = code;
    Object.assign(this, extra);   // detail (for logs only), usage, outChars, refundable
  }
}

const KINDS = {
  deck: {
    schema: deckSchema,
    maxTokens: 32000,
    typicalOutputTokens: 12000,
    valid: data => Array.isArray(data?.slides) && data.slides.length > 0,
  },
  slide: {
    schema: slideSchema,
    maxTokens: 16000,
    typicalOutputTokens: 3000,
    valid: data => typeof data?.layout === 'string',
  },
};
export const kindSpec = kind => KINDS[kind];

const INTERNAL = 'Something went wrong on the server. Try again, and if it keeps happening tell whoever set this up.';

function translate(err, signal, text, getUsage) {
  const common = { detail: err?.message, usage: getUsage(), outChars: text.length };
  if (signal?.aborted || err instanceof Anthropic.APIUserAbortError) {
    return new AiError('aborted', 'Stopped.', common);
  }
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new AiError('ai_unavailable', "The team's AI account isn't accepting requests. Tell whoever set this up to check the API key.",
      { ...common, refundable: true, upstreamStatus: err.status });
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new AiError('ai_unavailable', "The team's AI account is busy or out of credit. Wait a minute and try again, or tell whoever set this up.",
      { ...common, refundable: true, upstreamStatus: err.status });
  }
  if (err instanceof Anthropic.NotFoundError) {
    return new AiError('ai_unavailable', "The AI model this app uses isn't available to the team's account. Tell whoever set this up.",
      { ...common, refundable: true, upstreamStatus: err.status });
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new AiError('ai_unavailable', "Couldn't reach Claude. Try again in a minute.", { ...common, refundable: true });
  }
  if (err instanceof Anthropic.APIError && err.status >= 500) {
    return new AiError('ai_unavailable', 'Claude is busy or having a problem right now. Try again in a minute.',
      { ...common, refundable: true, upstreamStatus: err.status });
  }
  return new AiError('internal', INTERNAL, { ...common, refundable: true });
}

export function createClaude(config, { system }) {
  const client = new Anthropic({
    apiKey: config.apiKey,
    ...(config.baseURL ? { baseURL: config.baseURL } : {}),
    maxRetries: config.maxRetries,
    timeout: 10 * 60 * 1000,
  });

  async function run({ kind, message, effort, signal, onProgress }) {
    const spec = KINDS[kind];
    let text = '';
    let slides = 0;

    const stream = client.beta.messages.stream({
      model: config.model,
      max_tokens: spec.maxTokens,
      thinking: { type: 'adaptive' },
      output_config: { effort, format: { type: 'json_schema', schema: spec.schema } },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: message }],
    }, { signal });

    const getUsage = () => { try { return stream.currentMessage?.usage ?? null; } catch { return null; } };

    stream.on('text', delta => {
      text += delta;
      if (kind === 'deck') {
        const n = (text.match(/"layout"\s*:/g) || []).length;
        if (n !== slides) { slides = n; onProgress?.(n); }
      }
    });

    let final;
    try {
      final = await stream.finalMessage();
    } catch (err) {
      throw translate(err, signal, text, getUsage);
    }

    const base = { usage: final.usage, outChars: text.length };
    if (final.stop_reason === 'refusal') {
      throw new AiError('refused', 'Claude declined this request. Try describing the presentation differently.', base);
    }
    if (final.stop_reason === 'max_tokens') {
      throw new AiError('too_long', "Claude's answer was cut off before it finished. Try fewer slides or a shorter description.", base);
    }
    const out = final.content.filter(b => b.type === 'text').map(b => b.text).join('');
    let data;
    try { data = JSON.parse(out); } catch { data = null; }
    if (!spec.valid(data)) {
      throw new AiError('bad_output', "Claude's answer couldn't be read. Please try again.", { ...base, refundable: true });
    }
    return { data, usage: final.usage, outChars: out.length };
  }

  return { run };
}

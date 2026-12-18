// What the server tells Claude. The writing rules live in prompts/system.txt (shared with the
// personal-key mode in index.html through `npm run sync`). The schemas below must stay
// identical to the ones in index.html; the browser tests compare them.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import { fillPromptTemplate } from '../shared/brand-check.js';

export const LAYOUTS = ['title', 'agenda', 'section', 'bullets', 'steps', 'cards', 'twoColumn', 'stat', 'quote', 'closing'];

// The writing rules, with the brand check's word lists filled in (so the AI is told exactly what is checked).
export function loadSystemPrompt(file = path.join(ROOT, 'prompts', 'system.txt')) {
  return fillPromptTemplate(fs.readFileSync(file, 'utf8').replace(/\n$/, ''));
}

export const slideSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['layout', 'title', 'subtitle', 'bullets', 'details', 'leftHeading', 'leftBullets', 'rightHeading', 'rightBullets', 'stat', 'statLabel', 'quote', 'attribution', 'notes'],
  properties: {
    layout: { type: 'string', enum: LAYOUTS },
    title: { type: 'string' },
    subtitle: { type: 'string' },
    bullets: { type: 'array', items: { type: 'string' } },
    details: { type: 'array', items: { type: 'string' } },
    leftHeading: { type: 'string' },
    leftBullets: { type: 'array', items: { type: 'string' } },
    rightHeading: { type: 'string' },
    rightBullets: { type: 'array', items: { type: 'string' } },
    stat: { type: 'string' },
    statLabel: { type: 'string' },
    quote: { type: 'string' },
    attribution: { type: 'string' },
    notes: { type: 'string' },
  },
};

export const deckSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'slides'],
  properties: {
    title: { type: 'string' },
    slides: { type: 'array', items: slideSchema },
  },
};

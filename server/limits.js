// Protections that keep one shared API key from being overused:
// per-person rate windows, a rolling 24-hour spending cap and a cap on simultaneous requests.
import fs from 'node:fs';
import path from 'node:path';

// Counts events per key inside a sliding time window (for example "10 decks in the last hour").
export class SlidingWindows {
  #hits = new Map();

  #live(key, windowMs, now) {
    const kept = (this.#hits.get(key) ?? []).filter(t => now - t < windowMs);
    if (kept.length) this.#hits.set(key, kept); else this.#hits.delete(key);
    return kept;
  }

  count(key, windowMs, now = Date.now()) {
    return this.#live(key, windowMs, now).length;
  }

  // Seconds until the oldest hit leaves the window (when the next one will be allowed).
  retryAfterSec(key, windowMs, now = Date.now()) {
    const live = this.#live(key, windowMs, now);
    return live.length ? Math.max(1, Math.ceil((live[0] + windowMs - now) / 1000)) : 1;
  }

  // Records a hit unless the limit is already reached.
  take(key, limit, windowMs, now = Date.now()) {
    const live = this.#live(key, windowMs, now);
    if (live.length >= limit) return { ok: false, retryAfterSec: this.retryAfterSec(key, windowMs, now) };
    live.push(now);
    this.#hits.set(key, live);
    return { ok: true, retryAfterSec: 0 };
  }

  add(key, now = Date.now()) {
    const hits = this.#hits.get(key) ?? [];
    hits.push(now);
    this.#hits.set(key, hits);
  }

  // Gives back the most recent hit (used when a request failed through no fault of the person).
  refund(key) {
    const hits = this.#hits.get(key);
    if (!hits?.length) return;
    hits.pop();
    if (!hits.length) this.#hits.delete(key);
  }

  sweep(windowMs, now = Date.now()) {
    for (const key of [...this.#hits.keys()]) this.#live(key, windowMs, now);
  }
}

// Rolling spending cap. Spending is estimated from token counts; Anthropic's billing is the truth.
// A request first "reserves" an estimate, then settles with what it really cost.
export class Budget {
  constructor({ limitUsd, windowMs = 24 * 3600 * 1000, file = null, log = () => {} }) {
    this.limitUsd = limitUsd;
    this.windowMs = windowMs;
    this.file = file;
    this.log = log;
    this.entries = [];            // [{ ts, usd }], oldest first
    this.reserved = new Map();    // ticket -> usd
    this.nextTicket = 1;
    this.warned = false;
    this.#load();
  }

  #prune(now) {
    const cutoff = now - this.windowMs;
    if (this.entries.length && this.entries[0].ts < cutoff) {
      this.entries = this.entries.filter(e => e.ts >= cutoff);
    }
  }

  spentUsd(now = Date.now()) {
    this.#prune(now);
    return this.entries.reduce((sum, e) => sum + e.usd, 0);
  }

  reservedUsd() {
    let sum = 0;
    for (const v of this.reserved.values()) sum += v;
    return sum;
  }

  reserve(estimateUsd, now = Date.now()) {
    if (this.spentUsd(now) + this.reservedUsd() + estimateUsd > this.limitUsd) return null;
    const ticket = this.nextTicket++;
    this.reserved.set(ticket, estimateUsd);
    return ticket;
  }

  settle(ticket, actualUsd, now = Date.now()) {
    this.reserved.delete(ticket);
    if (actualUsd > 0) {
      this.entries.push({ ts: now, usd: actualUsd });
      this.#save();
    }
  }

  // Seconds until enough old spending ages out of the window to fit `estimateUsd`.
  retryAfterSec(estimateUsd, now = Date.now()) {
    this.#prune(now);
    let total = this.spentUsd(now) + this.reservedUsd();
    for (const e of this.entries) {
      total -= e.usd;
      if (total + estimateUsd <= this.limitUsd) return Math.max(1, Math.ceil((e.ts + this.windowMs - now) / 1000));
    }
    return 60;
  }

  #load() {
    if (!this.file) return;
    try {
      const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (Array.isArray(data?.entries)) {
        this.entries = data.entries
          .filter(e => Array.isArray(e) && Number.isFinite(e[0]) && Number.isFinite(e[1]) && e[1] > 0)
          .map(([ts, usd]) => ({ ts, usd }))
          .sort((a, b) => a.ts - b.ts);
      }
    } catch { /* first run, or unreadable: start empty */ }
  }

  #save() {
    if (!this.file) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ v: 1, entries: this.entries.map(e => [e.ts, e.usd]) }));
      fs.renameSync(tmp, this.file);
    } catch (err) {
      if (!this.warned) {
        this.warned = true;
        this.log('warning', { message: 'Could not save the spending record; it will reset if the server restarts.', detail: err.message });
      }
    }
  }
}

// Limits how many AI requests run at once, per person and overall.
export class Gate {
  constructor({ perUser, total }) {
    this.perUser = perUser;
    this.total = total;
    this.byUser = new Map();
    this.active = 0;
  }

  enter(user) {
    const mine = this.byUser.get(user) ?? 0;
    if (mine >= this.perUser) return { ok: false, reason: 'user' };
    if (this.active >= this.total) return { ok: false, reason: 'total' };
    this.byUser.set(user, mine + 1);
    this.active++;
    let released = false;
    return {
      ok: true,
      release: () => {
        if (released) return;
        released = true;
        this.active--;
        const left = (this.byUser.get(user) ?? 1) - 1;
        if (left > 0) this.byUser.set(user, left); else this.byUser.delete(user);
      },
    };
  }
}

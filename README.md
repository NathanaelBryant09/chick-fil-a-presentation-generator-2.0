# chick-fil-a-presentation-generator

A web app that turns a prompt into a branded slide deck, with an optional **team server** so everyone
shares one AI account safely.

> **Unofficial.** This is a tool one restaurant team made for itself. It is not made, sponsored or endorsed by
> Chick-fil-A, Inc. The Chick-fil-A name and logo belong to their owners. The logo file in `assets/` is the
> restaurant's own and is included only so the app works for that restaurant; no license for it comes with this code.

## Ways to run it

| | Team server (best for a team) | Single file |
|---|---|---|
| Who pays for AI | One shared Anthropic account. The key stays on the server. | Each person's own API key |
| Setup | Deploy once ([docs/deploy.md](docs/deploy.md)), then give each person an access code | Open `index.html` in Chrome or Edge |
| Protections | Sign-in, per-person hourly limits, a 24-hour spending cap, Stop that stops billing | None needed |

**Team server in short:** put `ANTHROPIC_API_KEY` and `ACCESS_CODES` (made with `npm run make-code -- Maria Jordan`)
in the host's settings, run `npm start`, and share the address. The page detects the server on its own: people
see a sign-in screen instead of an API-key box. Full, plain-language steps (including a one-click Render
blueprint) are in **[docs/deploy.md](docs/deploy.md)**.

**A free web address, no server:** this repository can publish the single-file app with GitHub Pages. On GitHub open
**Settings → Pages**, under **Build and deployment** choose **Deploy from a branch**, pick `main` and the `/ (root)`
folder, and click **Save**. A minute or two later the app is at `https://<github-name>.github.io/<repository-name>/`
(the empty `.nojekyll` file tells GitHub to publish the files exactly as they are). Anyone with that address can open it
and use the ready-made outlines, or paste their own Claude API key to have Claude write the slides. There is no shared
account and no sign-in, so it costs the restaurant nothing. For a shared account with sign-in codes and spending
limits, use the team server above.

**Inside Claude, no key and no server:** the same page also runs as a Claude artifact (a page you open in Claude, and
can install from the Claude desktop app as a Mac app). It notices that by itself: it looks for `window.claude`.
Claude then writes the slides on the viewer's own Claude account, and the first request shows Claude's own
"Give this artifact access?" question. Saving a deck file or a PowerPoint goes through Claude's save step, which asks
to confirm. In the desktop app an **Install as an app** button appears in the header; the installed app uses the
restaurant's logo, scaled evenly on a white tile, as its icon. A page inside Claude can't open the print window, so the
PDF button is hidden there; use PowerPoint. An artifact starts private to the person who made it. The page carries
the restaurant's logo and wording, so share it only with people on the team, never publicly. Each person who opens it
uses their own Claude account.

## Using the app
On the team server, sign in first. As a single file, open `index.html` in Chrome or Edge; nothing to install. Inside
Claude, just open it.

1. Pick a situation (training, shift huddle, catering pitch, ...).
2. Tell it about the presentation, then choose slide count, tone and audience.
3. Press **Generate presentation**. Press **Stop** to cancel while it runs.
4. Click any slide text to edit it. Press Enter in a bullet list for a new
   bullet. Change a slide's layout, move, duplicate, delete or add slides, hide
   the logo on a slide, rename the deck (click its title) and write speaker notes.
   There are ten layouts: title, agenda, section divider, bullet points, steps, cards, two columns,
   big number, quote and a closing "Next step".
5. **Rewrite with AI** rewrites one slide from an instruction ("shorter", "add an example").
6. Read the **Brand check** above the slides (see below).
7. **Download PowerPoint**, **PDF** (Print > Save as PDF) or **Present**
   (full screen; arrow keys, Esc to exit). If `[brackets]` are still on the slides, the page asks first.

Everything is **autosaved** in the browser, and **Undo / Redo** (Ctrl+Z,
Ctrl+Shift+Z) cover every change, including a delete or starting a new deck.
**Save file / Open file** keep a deck as a `.deck.json` file you can email or
move to another computer (the file includes the description you typed, so the check can tell which numbers were yours).

**On the team server** Claude writes the slides with the team's account, and each person's deck and form are
kept apart in the browser even on a shared computer. **Inside Claude** it writes them with your own Claude account,
so there is no key to enter and each deck counts toward your own Claude usage. **As a single file**, add your own Claude API key in
Brand & AI settings (then **Check key**); it is stored only in that browser and sent only to Anthropic, so don't
enter it on a shared computer. With no key at all you still get a complete starter deck for the situation, with
`[brackets]` where the restaurant's own details go. Text that is too long shrinks to fit, and a warning appears
if it still doesn't fit.

## How it sounds like the restaurant
The goal is a deck that reads as if the restaurant's own leaders wrote it: hospitality first, warm and plain,
one idea per slide, and nothing made up. Four things work together:

- **Writing rules for the AI** (`prompts/system.txt`): the voice (serve first, "Guests", "Team Members",
  "Owner-Operator", "my pleasure" at most once), what to avoid, how Chick-fil-A restaurants work (closed on
  Sundays), a story and tone for each of the ten situations, and what each layout is for. Facts the request doesn't
  give become `[brackets]`; the AI is told never to invent numbers, quotes, prices, hours, menu or allergen details.
- **Quiet tidy-up**: after Claude writes or rewrites, the page removes emoji, swaps exclamation marks for
  periods, tidies quote marks and stray periods, and tells you what it did.
- **Brand check** (a panel above the slides): lists what is left, in plain words. **Fix** is a voice or structure
  rule (hype words, business-speak, puns, a headline that only names a topic, a closing that only says thanks).
  **Check** is a fact worth a second look: a number or quote that wasn't in your description, a Sunday, a claim
  that something is official. **Fill in** is a `[bracket]` still on a slide. **Tip** is optional polish. With an AI
  connection, **Fix with AI** repairs one slide using the check's own reasons. "Keep as is" and "Looks right"
  dismiss an item you disagree with; the check is a set of suggestions, and you decide.
- **Starter decks**: with no API key, each situation gives a finished outline already written in this voice,
  between 6 and 10 slides. Every starter passes the check with nothing to fix.

The same word lists are given to the AI and used by the check (`shared/brand-check.js`), so they can't drift apart.

## Look and brand
Every deck follows `docs/brand-brief.md` (the owner's brand brief); the decisions taken from it are in
`CLAUDE.md`. In short: the supplied logo (`assets/logo.png`) top right on every slide and never recolored, red
only for accents, a headline that states each slide's takeaway, and a closing "Next step".

**The builder itself looks like Chick-fil-A's own website, not like a generic tool.** The buttons are the site's red
gradient pills, the labels are its tags, the form sits on a cream card, the welcome has a big red headline and three
white tiles with line icons, messages use the site's soft success, information and problem colors, the dialog has
the same dark blurred veil, and the footer is a rounded sheet. Text is Nunito on the site's own size scale. It also
follows the accessibility rules: every word passes the contrast test, every control shows a red focus ring and is at
least 44px on a phone, nothing relies on color alone, and the PDF contains only slides. The footer says plainly that
this is not an official Chick-fil-A product. The measured details are in `docs/official-site-tokens.md`.

Colors, corner radii and type style come from Chick-fil-A's own public website stylesheet
(`docs/official-site-tokens.md`): red `#DD0031`, brand blue `#004F71` for headings, text `#485259`, cool white
and cream backgrounds, rounded cards, a red band on the title and closing slides, and small uppercase "eyebrow"
labels. Those are values from the public site, not an official brand guide; if you get approved values, change
them in the `:root` block of `index.html` (or with the color settings in the app).

The font is **Nunito**, a free stand-in for Chick-fil-A's licensed Apercu (which this repo never bundles). It
loads from Google Fonts, so the app needs internet the first time. Downloaded PowerPoint files name Nunito;
install it (free) on the presenting computer or PowerPoint will substitute its default font.

This tool does not make anything official: decks must not say or imply that Chick-fil-A, Inc. approved them.

## Tests
Six suites, about 570 checks in all. None needs an API key or a Claude account: a fake Anthropic server and a fake
`window.claude` stand in for the real ones.

| Command | What it covers |
|---|---|
| `npm test` | Server and voice (136 checks): settings validation, sign-in and cookies, forged cookies, cross-site requests, limits, spending cap, Stop, every kind of Claude failure, security headers, real-process start/stop, log safety; plus the brand check, tidy-up, writing rules and starter decks. Also fails if the copies embedded in `index.html` are stale. Needs only Node. |
| `node tests/app.test.cjs` | Single-file mode in a browser (153 checks): editing, undo, save/open, exports and the bracket warning, present mode, a browser that blocks storage, AI success/failure/stop/rewrite, tidy-up, Brand check and Fix with AI, starter decks for every situation, overflow, phone width. |
| `node tests/team.test.cjs` | Team mode in a browser (92 checks): sign-in screen, generating through the server, Stop, error messages, limits, expired sessions, sign-out, separate saved work, exports under the strict security policy. |
| `node tests/look.test.cjs` | The slides in a browser (70 checks): official colors, contrast ratios, every layout's structure and spacing, Steps and Cards editing, long text, every starter deck fits, and the contents of the downloaded PowerPoint file. |
| `node tests/interface.test.cjs` | The builder's own interface in a browser (64 checks): the site's button, tag, field, card, footer and dialog styles, contrast of every word in every state, keyboard focus, message colors, no emoji, sizes from phone to desktop, 44px touch targets, the PDF, and the sign-in screen. |
| `node tests/claude.test.cjs` | The page inside Claude, against a fake `window.claude` (52 checks): Claude writing and rewriting a deck, odd answers and every error in plain words, Stop, no Claude available, saving through Claude's save step, install as an app and its icon, keeping your place when the page reloads, and a normal browser unchanged. |

The browser suites need Playwright (`npm i -D playwright`, `npx playwright install chromium`).

## Project layout
```
index.html            the whole front end (single file)
server/               the team server (Node, one dependency: the Anthropic SDK)
prompts/system.txt    the AI writing rules: one source of truth for both modes
shared/               brand-check.js (word lists, tidy-up, the check) and starters.js (starter decks)
scripts/              make-code, sync-embeds, usage-report
tests/                server, voice and browser tests, fake Anthropic
docs/                 deploy guide, brand brief, official site tokens, design notes
render.yaml           one-click deploy to Render
```

## Notes for developers
- The server holds the key, fixes the model (`claude-opus-5-5`), token limits, adaptive thinking, structured output
  and refusal fallback, and streams one JSON message per line to the browser. Browsers only ever send a message
  and a quality setting.
- Personal-key mode calls Anthropic straight from the browser (`dangerouslyAllowBrowser`) with the SDK pinned to
  1.22.0 from esm.sh, loaded only when it is needed. pptxgenjs 3.12.0 comes from jsDelivr and Nunito from Google
  Fonts; the server's security policy allows exactly those.
- Inside Claude the page uses Claude's page abilities, each found with `await window.claude.use(name)` and never
  assumed (any of them can be `null`): `sample` (ask the viewer's own Claude; there is no system prompt there, so the
  writing rules, the answer format and the request travel in one message), `downloads` (save a file, with a
  confirmation) and `desktop` (install as an app, and set the installed app's icon). A normal browser, GitHub Pages
  and the team server have none of them and behave exactly as before. Inside Claude the page can't use esm.sh or
  `fetch` to other hosts, so the Anthropic SDK isn't loaded there; scripts and fonts stay on hosts its sandbox allows
  (jsDelivr and Google Fonts are). The abilities are declared on the artifact, not in the file.
- After editing `prompts/system.txt`, `shared/brand-check.js` or `shared/starters.js`, run `npm run sync`. It copies
  them into marked blocks in `index.html` (a test fails if they are stale). Never edit those blocks by hand. The
  JSON schemas exist in `index.html` and `server/prompts.js`; a test compares them.
- The PowerPoint file is built from what is on screen (positions, sizes and fitted font sizes are measured), so
  most visual changes carry over; a new layout needs its own case in the export. See `CLAUDE.md`.

## Good to know
- The AI is guided by the rules above and its output is tidied and checked, but nobody can promise every
  sentence it writes. Read the deck before you present it; the Brand check helps, it doesn't replace you.
- The check looks at words and numbers. It can't know whether a statement about your restaurant is true.

# Project rules

This repo is a prompt-to-presentation web app for a restaurant team: a single-file
front end (`index.html`) plus an optional team server (`server/`) that holds one shared
Anthropic API key. See `README.md` and `docs/deploy.md`.

## This repository is public
Anyone on the internet can read it, so never commit anything private: no API keys, access codes or PINs; no names,
records or personal details of Team Members or Guests; no notes taken from the restaurant's internal systems (the old
notes on the restaurant's training tracker stay in the original private repository only); and no personal email
addresses. Commits should carry a no-reply address. The README says at the top that the tool is unofficial; keep that.

## Brand rules apply to every presentation and every change
- Follow `docs/brand-brief.md` for all slide design, AI writing rules and app UI.
  The owner may add more guideline files to `docs/`; read all of them. Where
  they conflict, the newest file the owner supplied wins, and any authorized
  official asset or token beats the brief's approximations.
- Logo: `assets/logo.png` (supplied by the owner; also embedded in
  `index.html` as `DEFAULT_LOGO`). It goes in the top right of every slide
  unless that slide's "logo" box is unticked. Never recolor, redraw, crop,
  stretch or animate it, so keep slide backgrounds light enough for the red
  logo to stay legible.
- Look and feel uses Chick-fil-A's own public website tokens (`docs/official-site-tokens.md`),
  adopted on 2026-12-17 at the owner's request that decks look as if Chick-fil-A made them:
  red `#DD0031`, brand blue `#004F71` for headings, text `#485259`, "cool white" `#F4F8F9`
  for cards, cream `#FCF9F4` for section, big-number, quote and closing slides, 24px card
  corners, a red band on the title and closing slides, small uppercase "eyebrow" labels, and
  **Nunito** (free stand-in for the licensed Apercu; never bundle Apercu). This replaced the
  earlier `#E51636`, which came from the training tracker and third-party palettes. If the
  owner supplies a real brand guide, it wins.
- Contrast is checked by `tests/look.test.cjs` (slides) and `tests/interface.test.cjs` (the app itself, every
  piece of text in every state). Red on cream or cool white is only about 4.8:1, so use it there for large or
  bold text and decoration, never small body text.
- Use red for accents only (bars, bullets, numbers, key actions), not as a
  full-slide background or for every heading.
- Decks: 16:9, a story, one takeaway per slide with a headline that states
  it, detail in speaker notes, and a closing "Next step" slide.
- Never invent numbers, quotes, menu, prices, hours, allergen or rewards facts;
  use bracketed placeholders. Don't imply official corporate endorsement.

## The builder's own interface (everything around the slides)
It is built from the website's own components (`docs/official-site-tokens.md`, "Components"), not from generic
UI defaults, so the tool looks like it belongs to the same family as the slides.
- Tokens: the interface uses its own fixed `--ui-*` variables. Slides use `--brand-red` and `--surface-subtle`,
  which the owner can change in settings; changing them must never restyle the interface (a test checks).
- Buttons are pills. The main action (and only one per area) is the red gradient `.btn`; everything else is the
  white `.btn.ghost` or the smaller `.icon-btn`. Labels are tags (`.pill`, 4px corners). Messages under the
  Generate button use `setStatus(text, kind)` with kind `true` (problem), `"ok"` or `"busy"`; plain text is information.
- Text sizes come from the site's scale only: 12, 14, 16, 18, 24px and up. No 13px or 15px.
- Icons are the line drawings in the `<symbol>` list at the top of the page, used through `icon("name")`. No emoji and no
  arrow or check characters in the interface (a test scans for them). Slides may contain whatever the person types.
- Every control must be at least 44px on a touch screen, show a red focus ring from the keyboard, and keep
  working at 390px wide. `tests/interface.test.cjs` checks all of that and prints the PDF to confirm that none of
  the interface leaks into it.
- Don't claim the tool is official. The footer says it is not an official Chick-fil-A, Inc. product; keep that line.

## Keeping the two renderers in sync
Each layout is drawn twice: in HTML/CSS (`slideHTML` and the slide styles) and in the PowerPoint
export (`pptxBtn` handler). The export measures the on-screen elements (position, size, font size
after auto-fit) and rebuilds them, so most visual changes carry over by themselves. A new element
type or layout still needs its own case there, and `tests/look.test.cjs` checks the result.
Text that flows together (title and subtitle, a card's title and sentence) must stay in ONE
PowerPoint text box so a substitute font cannot make boxes overlap.

## Voice: how decks should sound, and the brand check
The goal is that a deck reads as if the restaurant wrote it: hospitality first, plain and warm, one idea per slide,
nothing invented. Four pieces work together, and they must stay in step:
- `prompts/system.txt` is what the AI is told (voice, how Chick-fil-A restaurants work, a playbook for each
  situation, layouts, speaker notes, tone examples). The lines `{{AVOID:puns|hype|jargon|pressure|slang|insults}}`
  are filled in from `LEXICON` in `shared/brand-check.js`, so the AI is told exactly what the check looks for.
- `shared/brand-check.js` is the check: `autoFixDeck` quietly tidies mechanical things (emoji, exclamation marks,
  quote marks, stray periods), `checkDeck` lists what is left as **Fix** (voice or structure), **Check** (a number
  or quote that was not in the person's description, Sundays, claims of being official), **Fill in** (`[brackets]`)
  and **Tip**. Only Fix and Check items can be dismissed ("Keep as is" / "Looks right"; stored in `deck.reviewed`).
  Numbers and quotes are only questioned when the deck has a `request` (what the person typed); template outlines
  and older saved decks have none, so those checks stay quiet.
- `shared/starters.js` holds the starter deck for each situation, used by template mode (no API key). Every starter
  must pass the check with nothing to Fix, Check or Tip; a test enforces it. Facts a restaurant must supply stay
  in `[brackets]`.
- `index.html` uses them: it tidies AI output after generating and rewriting, shows the Brand check panel with
  "Fix with AI" per slide, and asks before a PowerPoint or PDF leaves with `[brackets]` still on the slides.
- Embedded copies: run `npm run sync` after editing `prompts/system.txt`, `shared/brand-check.js` or
  `shared/starters.js`. It rewrites the blocks between the `SYSTEM-PROMPT`, `BRAND-CHECK` and `STARTERS` markers in
  `index.html`; never edit those blocks by hand. `npm test` fails if they are stale.
- Keep new wording rules in `LEXICON` (one place) rather than in the prompt alone, and add a test in
  `tests/brand.test.js`. Never put the restaurant's facts (hours, prices, menu, allergens, rewards) in starters.
- The app's own interface uses no emoji; the check removes them from slides.

## The team server (`server/`)
- Secrets: the API key and access codes live only in environment variables. Never write
  them, a prompt, or a person's text to logs, files, responses or error messages. Tests
  check the logs for this. Use fake keys in tests.
- The browser may send only a message and a quality setting. The model, token limits,
  thinking mode, system prompt and schemas are fixed on the server (`server/claude.js`).
- AI writing rules: see "Voice" above. Edit `prompts/system.txt`, then run `npm run sync`; the server
  fills in the word lists with `loadSystemPrompt()` (`server/prompts.js`). Never edit the embedded blocks in
  `index.html` by hand.
- The deck/slide JSON schemas exist in both `index.html` and `server/prompts.js`; keep them
  identical (a browser test compares them).
- The page is served with a strict Content-Security-Policy (`server/app.js`): inline scripts
  are allowed by hash, and only jsDelivr (pptxgenjs), Google Fonts and the page's own origin
  are allowed. If you add a script, font, image host or inline event handler, update the policy
  and run `node tests/team.test.cjs`, which fails on any policy violation.
- Limits and the spending cap are counted per server instance, so keep it at one instance.
- Run all tests before pushing: `npm test`, `node tests/app.test.cjs`, `node tests/team.test.cjs`,
  `node tests/look.test.cjs`, `node tests/interface.test.cjs`, `node tests/claude.test.cjs`.
  (Playwright is preinstalled in cloud sessions; do not install another copy.)

## Running inside Claude (the page as a Claude artifact)
The same `index.html` also runs as a Claude artifact (opened in Claude, or installed as a Mac app from the Claude
desktop app). Nothing about the other modes changes, so keep these rules:
- Feature-detect, never assume. The page is "inside Claude" only if `typeof window.claude?.use === "function"`. Each
  ability is `await window.claude.use(name)` and may be `null`: `sample` (ask the viewer's own Claude), `downloads`
  (save a file) and `desktop` (install as an app, set the installed app's icon). Where an ability is missing, say so
  in plain words and fall back (no `sample` still gives the ready-made starter outline).
- Inside Claude there is no esm.sh and no `fetch` to other hosts, so the Anthropic SDK is not loaded and no API key
  is asked for. AI goes through `sample`, which has no system prompt: the writing rules, the answer format and the
  request travel in one message (`runSample`). Use `sample.json` when it exists and fall back to `sample` and our own
  tolerant parsing; never retry from a loop, always `cache: false`, always give Stop an `AbortController`.
- A page inside Claude can't start a download or open the print window. Files leave through `downloads.save`
  (`saveFile`), and the PDF button is hidden there; PowerPoint is the way to print.
- The abilities (`sample`, `downloads`, `desktop`) are declared on the artifact in Claude, not in the file. Declare an
  ability before publishing code that uses it. The page also needs a `<meta name="claude:search">` tag right after
  `<title>`; keep it.
- The installed app's icon is the restaurant's logo, scaled evenly (never stretched or cropped) on a white tile, under
  256 KB. That follows the logo rule above.
- The page carries the restaurant's logo and wording. An artifact starts private to its owner; leave it that way unless
  the owner asks otherwise (sharing is their choice, in Claude, and is for the team, never public). When you tell people
  about it say it was "created" or "updated", never "published". Don't put the artifact's link in this public repository.
- `tests/claude.test.cjs` replaces `window.claude` with a small fake that records every call. A change to what the
  page asks Claude or how it saves must keep it passing. A fake can't show real Claude's wording, the consent
  question or the install flow, so look at the real thing after a change that touches them.

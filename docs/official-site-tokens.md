# What Chick-fil-A's own public website says about its look and voice

Read from the public pages and stylesheet of chick-fil-a.com on 2026-12-17 (design tokens and wording
only). This is public information, not a confidential brand manual. If the owner supplies an official brand
guide, it wins over everything here (see `CLAUDE.md`).

Sources: `https://www.chick-fil-a.com/about/company`,
`.../customer-support/who-we-are/our-culture-and-values/what-are-chick-fil-a-core-values`,
`.../careers/culture`, and the site's stylesheet `.../wp-content/themes/cfa/dist/frontend.css`.

## Colors (the site's own tokens)

| Role | Value | Site token |
|---|---|---|
| Brand red | `#DD0031` | `colors--base--red--600` (also `foreground--accent`, `foreground--link`) |
| Red, darker | `#AF272F` / `#940929` | red 700 / 800 |
| Brand blue (navy) | `#004F71` | `colors--base--blue--800`; blue 900 `#00415D` |
| Cool white | `#F4F8F9` | `brand--cool-white` (blue 050) |
| Cream | `#FCF9F4` | `brand--cream` (tan 050); tan 100 `#FAF2E7`, tan 300 `#F5E3CC` |
| Pink (soft red) | `#FBE0DB` | `brand--pink` (red 200) |
| Yellow | `#F5E1A4` | `brand--yellow` |
| Text | `#485259` | gray 800, the site's default text; gray 700 `#5B6770`, gray 600 `#67737C` |
| Borders and light fills | `#EBEBEB`, `#DBE0E2`, `#F0F1F2`, `#F7F7F7` | gray 200, 300, 100, 050 |

Corner radii used by the site: 8, 12, 16, 24, 32 px and fully round (pills).

Earlier versions of this app used `#E51636` for red. That value comes from third-party palette sites; the
official site uses `#DD0031`. (The red inside the supplied logo file measures about `#DB1E33`.)

## Type

Body: **Apercu** (licensed). Also on the site: Apercu Condensed Pro, Rooney Pro (a rounded serif), Gooper and
Gooper Condensed (display), and The Original Script (the logo lettering). None of these can be bundled here,
so slides use **Nunito**, a free rounded sans serif that carries a similar friendly feel.

Small "eyebrow" labels above headings are bold, uppercase with about 0.1em letter-spacing. Large text uses
slightly tight letter-spacing (about -0.01em).

## Voice, in their own words

- **We're here to serve.** "We keep the needs of our local Owner-Operators, their Team Members and Guests at the
  heart of our work, doing what is best for the business and best for them."
- **We're better together.** "It's through teamwork and collaboration that we do our best work."
- **We are purpose-driven.** "We model our Purpose every day..."
- **We pursue what's next.** "We find energy in adapting and re-inventing how we do things, from the way we work to
  how we care for others."
- "Known as much for our warm, personable service as our delicious food."
- A culture of care; everyone treated "with honor, dignity and respect."
- Pattern: a short, plain statement in the first person plural ("We're here to serve."), then one sentence
  explaining it. No exclamation marks, hype or jargon on the corporate pages.
- People are **Guests**, **Team Members** and **Owner-Operators** (capitalised). The site also says "customers"
  in places, so that word is fine.
- "My pleasure": a phrase Truett Cathy adopted after hearing it at a hotel, now part of everyday service.
- Restaurants are **closed on Sunday** so Team Members and Operators can rest, be with family and worship.
  Never schedule restaurant service, catering or events on a Sunday.
- Corporate Purpose (use sparingly, never as filler): "To glorify God by being a faithful steward of all that is
  entrusted to us. To have a positive influence on all who come in contact with Chick-fil-A."

"Second Mile Service" (going beyond what a Guest expects) is widely described in secondary sources but is not
defined on the pages above, so the writing rules use the idea lightly and never state it as official wording.

## Components: how the site builds its buttons, tags, cards and dialogs

Read from the site's stylesheet and measured on the live home page on 2026-12-18. The app's own interface
(everything around the slides) is built from these, so it looks like part of the same family. "App" shows what
this project does with each one, and where it differs on purpose.

| Piece | What the site does | App |
|---|---|---|
| Primary button | Bold 14px white text on a vertical red gradient `#FF033B` to `#CA0F1A` (pressed and hover `#BF032D` to `#980B14`). Fully rounded, 48px tall, at least 24px of side padding. Disabled: grey `#CCCCCC`. | Same. The top stop is `#FA033A`, a hair deeper, so white text still clears 4.5:1 on the 40px buttons in the toolbar (checked by a test). |
| Secondary button | White, 1px grey `#CCCCCC` edge, red text, medium weight. Hover and pressed: the edge turns red and doubles to 2px. | Same. |
| Tags | 4px corners, 14px, medium weight. "Bold" tags are a solid fill with white text; "subtle" tags are a soft fill with dark text. | The Brand check's Fix / Check / Fill in / Tip labels. |
| Text links | Red `#DD0031`, bold, underlined. Hover: `#AF272F`. | Same. |
| Keyboard focus | 1px red outline with a 2px gap. | 2px red outline with a 2px gap (a thicker ring is easier to see). Text fields get a red edge and a 1px ring. |
| Body text | 18px, line height about 1.39, tracking -0.01em, `#485259`. Smaller text steps: 16, 14, 12 and 11px. | 16px in the tool, 18px for intro text, 14px for labels and notes, 12px for captions. Nothing else. |
| Headings | Bold, brand blue `#004F71`, tight tracking (about -0.035em at 68px). | Same, in Nunito ExtraBold. |
| Eyebrow | Red, bold, sentence case ("Same classic. New kick."), or a small caps version: 14px uppercase, 0.1em tracking, body gray. | Red "Step 1" kickers; the small caps version for "Speaker notes". |
| Cards and tiles | Cream `#FCF9F4` cards with big rounded corners; white tiles with a soft all-round shadow `0 0 6px rgba(0,0,0,.2)`. | The form sits on a cream card (24px corners); the welcome shows three white tiles with red line icons. |
| Header | White, logo at the left, blue bold links, one red pill at the right, a thin rule below. | White, logo (56px tall, untouched), product name, settings pill. |
| Footer | A white sheet with 24px rounded top corners, red bold links, 12px grey legal text. | A cool-white sheet with the same rounded top, plus a plain line that this is not an official Chick-fil-A product. |
| Dialog | Black 50% veil with a 4px blur, fades in over 250ms, white card up to 540px wide, a red close button. | Same. |
| Messages | Success green-800 on green-100, warning yellow-950 on yellow-300, information blue-800 on teal-100, problem red-700 on red-200. | The status box under the Generate button and the "too much text" tag use these pairs, each with its own icon so color is never the only signal. |
| Motion | 200ms ease on color and border changes. | Same. Switched off for people who ask their device for less motion. |

Not copied on purpose: photography and illustration (the brand brief says not to dress operational software
with food photos), the licensed typefaces, and the logo artwork other than the file the owner supplied.

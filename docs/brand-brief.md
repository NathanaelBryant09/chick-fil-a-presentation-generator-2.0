# Brand brief (supplied by the project owner)

> Saved as given by the owner on 2026-12-17. The app and every presentation it
> makes follow this brief. Project decisions made from it are listed in
> `CLAUDE.md`.

Use this brief as a practical reference when designing a presentation, website, prototype, or software product inspired by Chick-fil-A’s public brand. It is a research-based summary, not Chick-fil-A’s confidential or official brand manual. Follow any current, authorized brand guide, design-system package, asset library, or instructions supplied by the project owner over the approximations below.

## 1. The brand experience to aim for

Chick-fil-A’s public materials consistently connect its food with warm, personable service, care, and community. Its published core values are **We’re here to serve; We’re better together; We are purpose-driven; We pursue what’s next.** Its corporate purpose is to be a faithful steward and have a positive influence on people who come in contact with the company. Treat that purpose as the company’s foundation; do not force corporate-purpose language into every customer-facing screen or slide.

Translate those ideas into design behaviors:

- Make the next useful action easy to find. Reduce friction and respect people’s time.
- Make the experience feel considerate, clear, and human. Warmth should come from useful details and thoughtful service, not from decorative clutter.
- Use technology to support good human interactions. Chick-fil-A has described its digital and restaurant concepts as ways to make experiences more seamless and leave more time to connect.
- Make quality, freshness, and hospitality feel tangible when the content is about food or restaurants.
- Keep the experience coherent across screens, devices, and channels. Reuse patterns and components so the product feels like one service.
- Be confident and polished, while remaining approachable. Avoid a cold enterprise look or a loud, gimmicky fast-food look.

These are design interpretations of public company statements, not a claim about Chick-fil-A’s private design approval process.

## 2. Visual direction

### Color

The recognizable public identity is red, white, and dark neutral. A third-party guide samples **`#DD0031`** from Chick-fil-A identity artwork, but Chick-fil-A does not publish its full current UI token set on the public pages reviewed for this brief. Treat that red as a **working screen approximation**, verify it against an authorized asset, and replace it with the project’s official token if one is available.

Suggested starting tokens for a concept or prototype:

```css
:root {
  /* Approximation sampled from public brand artwork; verify before production. */
  --brand-red: #DD0031;

  /* Supporting interface colors below are practical recommendations, not CFA tokens. */
  --text-primary: #202124;
  --text-secondary: #55585D;
  --text-muted: #62666C;
  --surface: #FFFFFF;
  --surface-subtle: #F7F6F4;
  --border: #E3E1DE;
  --success: #237A45;
  --warning: #825500;
  --error: #B42318;
}
```

Use white and quiet neutrals for most backgrounds. Reserve red for the brand signature, key actions, selected states, and a few important highlights. Keep red accents controlled so a primary button or message stands out. Use separate, clearly labeled semantic colors for success, warning, and error; do not make every alert red. Keep text and controls readable against every background. The suggested red and white provide a strong text contrast, but check all actual color pairings in the finished interface against WCAG 2.2 AA.

### Logo and brand marks

- Use only an authorized logo or brand asset supplied by the user or obtained through an approved company source. Preserve its shape, spacing, color, and proportions.
- Never redraw, approximate, stretch, recolor, typeset, crop, or animate the Chick-fil-A wordmark or chicken-head mark. Do not make a new mark that could be mistaken for an official Chick-fil-A asset.
- Keep clear space around official marks and place them on backgrounds where they remain legible.
- Do not imply that a concept, presentation, app, or codebase is officially endorsed by Chick-fil-A unless the owner has authorization to say so.

### Typography

A designer’s published case study about a Chick-fil-A digital design system reports **Apercu** as its commissioned system typeface. That is a useful clue, not a guarantee of the current corporate type specification. Use Apercu only if the project owner supplies a licensed font and says it is approved. Never bundle or redistribute a proprietary font without permission.

If the approved font is unavailable, use a clean, highly legible sans serif already available in the project. Use a small, consistent type scale with clear roles: display/title, section heading, body, label, caption. Prefer sentence case, comfortable line height, and short line lengths. Use weight and size to establish hierarchy; do not make every heading bold, uppercase, or red.

### Layout, shapes, and imagery

- Use generous whitespace, clear alignment, simple geometry, and an obvious visual hierarchy.
- Keep one dominant message or task in each screen or slide. Group related information and align repeated elements to a consistent grid.
- Prefer clean, polished compositions over decorative layers, heavy gradients, shadows, or novelty effects.
- For food content, make the food easy to see and recognize. Use appetizing, natural-looking photography with visible ingredients and realistic serving context.
- For people and service content, show candid, respectful, natural moments of hospitality and connection. Avoid staged-looking interactions or generic stock imagery that feels impersonal.
- Do not put food photography into operational software just to make the product look branded. Use imagery when it helps the user understand, choose, or feel the service.
- Use cow illustrations or other campaign motifs only when authorized assets are provided and the project calls for them. Do not assume every Chick-fil-A design needs a cow or a pun.

## 3. Voice and interface copy

Chick-fil-A’s public materials use warm, personal language and refer to customers as **Guests**, restaurant staff as **Team Members**, and local franchise owners as **Owner-Operators**. Use those role names when the product genuinely concerns those groups. In generic software, do not force brand terms where plain language would be clearer.

Write like a capable, considerate host:

- Lead with what the person needs to know or do.
- Use everyday words, short sentences, and specific button labels such as “Choose pickup time” or “View order.”
- Be positive, calm, and direct. Avoid jokes, corporate jargon, pressure, sarcasm, exaggerated promises, and overfamiliar language.
- Use small moments of warmth when they help. Do not repeat “My pleasure” or chicken puns as a gimmick.
- Tell the truth about availability, prices, wait times, rewards, and capabilities. If data is sample data, label it clearly.
- Make errors helpful: say what happened, what the person can do next, and whether their work was saved.

Example tone:

- “Choose how you’d like to pick up your order.”
- “Your order is being prepared.”
- “We couldn’t load nearby restaurants. Check your connection and try again.”
- “Need help? Contact the restaurant.”

These are newly written examples, not Chick-fil-A campaign copy.

## 4. Software product and engineering principles

Work like a careful senior product designer and software engineer. The brand should support the product’s job; it should not cover up unclear requirements or broken behavior.

### Before designing or coding

1. Inspect the existing project, framework, components, styles, and conventions before changing anything.
2. Identify the users, their main task, the context they use the product in, and the success measure.
3. Map the primary user journey and the important edge cases. Ask a concise question only when a missing decision blocks sound work; otherwise make a reasonable assumption and state it.
4. Separate verified product rules from assumptions. Never invent restaurant hours, location availability, menu data, prices, allergen information, reward eligibility, or integrations. Use clearly labeled mock data when no source is available.

### Product experience

- Prioritize the main task and make navigation, status, and next steps obvious.
- Design complete states: loading, success, empty, error, unavailable, offline where relevant, disabled, and confirmation. Keep user-entered data when recovery is possible.
- Explain why sensitive permissions such as location are useful, and provide an alternate route when practical.
- Make interactive elements keyboard accessible, clearly labeled, and large enough to use comfortably on touch devices.
- Follow semantic HTML and assistive-technology patterns. Aim for WCAG 2.2 AA, including at least 4.5:1 contrast for normal text and 3:1 for large text. Do not communicate meaning through color alone.
- Design mobile-first when the product is used on phones, then make wider layouts intentional. Keep layouts stable at common viewport widths and allow text to resize.
- Respect privacy: request only data needed for the task, explain why it is needed, and do not expose personal or payment details in logs or mockups.

### Implementation quality

- Match the existing stack and project style. Avoid unnecessary dependencies and broad rewrites.
- Create a small, reusable design system: color and spacing tokens, type roles, buttons, fields, cards, navigation, alerts, and common states. Components should remain consistent across the product.
- Keep data, presentation, and business rules understandable and appropriately separated. Use meaningful names and small, maintainable units.
- Handle validation and failures explicitly. Never represent a button as working if it is only a visual mock; label prototypes and stub behavior honestly.
- Protect secrets and user data. Do not hard-code credentials or make unsupported assumptions about APIs.
- When finishing a coding task, summarize the main changes, assumptions, and any checks performed. Run only the checks appropriate to the project and the user’s request.

## 5. Presentation rules

- Default to a 16:9 widescreen deck unless the brief specifies another format.
- Build a story: context, problem, insight, proposal, evidence, next step. Every slide should move that story forward.
- Give each slide one takeaway. Use a headline that states the point, not a generic label such as “Overview.”
- Keep the slide hierarchy simple: takeaway first, supporting evidence second, detail last. Use charts only when they make a comparison or trend easier to understand.
- Use the same grid, margins, type roles, and color roles throughout. Use red to guide attention, not as a full-slide default.
- Keep body copy short and readable from a distance. Put supporting detail in speaker notes or an appendix rather than shrinking everything to fit.
- Use authentic, authorized photography and marks. Do not invent endorsements, product facts, customer quotes, or performance numbers.
- Finish with a clear decision, recommendation, or next action.

## 6. Claude’s workflow and final quality check

For each request, first determine whether it is a **presentation**, a **software product**, or both. Then:

1. Restate the user’s goal, audience, and main task in one sentence.
2. List any essential assumptions and distinguish mock content from verified facts.
3. Propose the content structure or user flow before making a large artifact, unless the user has already supplied it.
4. Apply the visual direction consistently and build reusable pieces rather than styling each screen or slide independently.
5. Check the result for clarity, hierarchy, brand restraint, accurate content, accessibility, responsive behavior, complete states, and maintainable implementation.
6. Deliver the artifact or code, then give a short change summary and identify any decisions that still require the user’s input.

Before delivery, confirm:

- Is the next action obvious?
- Does the product feel welcoming, polished, and easy to use?
- Is red used with restraint and with readable contrast?
- Are typography and spacing consistent?
- Are all brand marks and images authorized and unaltered?
- Are all claims, numbers, and product rules verified or labeled as assumptions?
- Are errors, loading, empty, and success states covered where relevant?
- Does the output avoid implying official Chick-fil-A approval?

## 7. Copy-and-paste prompt for Claude

```text
Act as a senior product designer and software engineer creating a Chick-fil-A-inspired concept. Use the attached “Chick-fil-A-inspired design and engineering brief for Claude” as your working style reference.

Important: The brief is a research-based interpretation of public materials, not Chick-fil-A’s official or confidential brand manual. Follow any authorized brand files or project instructions I provide over approximations in the brief. Do not claim that the work is officially affiliated with or endorsed by Chick-fil-A. Use only brand marks, fonts, and imagery that I provide or am authorized to use. Do not recreate or alter the logo.

Start by understanding my goal, audience, key task, and deliverable. Inspect the existing project before changing code. Identify verified requirements versus assumptions; do not invent product, menu, pricing, restaurant, rewards, or integration facts. Use clearly marked mock data when source data is missing.

Design for clarity, warmth, hospitality, and ease. Use a restrained red-and-white palette, clean neutral surfaces, crisp readable sans-serif typography, consistent spacing, and obvious hierarchy. Treat #DD0031 only as an approximate red until I provide approved color tokens. Use Apercu only if I provide an approved licensed font. Make the main action clear, keep copy concise and considerate, and make every screen or slide feel like part of one coherent system.

For software, use the existing stack and conventions, make reusable components, support responsive layouts and keyboard/screen-reader access, aim for WCAG 2.2 AA, and design loading, success, empty, error, unavailable, and disabled states as applicable. Do not fake working integrations or hide failures. Protect user data.

For presentations, use a clear story, one takeaway per slide, readable type, consistent layout, accurate evidence, and an explicit next step. Use a 16:9 layout unless I specify otherwise.

Before delivery, review visual consistency, factual accuracy, accessibility, completeness, and implementation quality. Then provide the result and a concise summary of what you changed, assumptions you made, and any limitations.
```

## Research notes and sources

- [Chick-fil-A: Company and corporate purpose](https://www.chick-fil-a.com/about/company) — official source for its purpose, warm service, local ownership, and community focus.
- [Chick-fil-A: Core values](https://www.chick-fil-a.com/customer-support/who-we-are/our-culture-and-values/what-are-chick-fil-a-core-values) — official wording of the four core values.
- [Chick-fil-A: Reimagining hospitality in a digital-focused world](https://www.chick-fil-a.com/press-room/reimagining-hospitality-in-a-digital-world) — official explanation of using technology to make experiences seamless and elevate human touchpoints.
- [Chick-fil-A: Media resources](https://www.chick-fil-a.com/press-room/media-resources) — official downloadable restaurant, app, team, and food imagery.
- [Chick-fil-A Design System case study](https://akproductdesign.com/ux-ui-case-studies/chick-fil-a-design-system/) — a designer’s public account of cross-channel patterns, accessibility, color roles, and Apercu; treat as a case study, not the current official specification.
- [Scaling Chick-fil-A’s Design System from Tool to Service](https://medium.com/chick-fil-atech/scaling-chick-fil-as-design-system-from-tool-to-service-447eaab6cecc) — Chick-fil-A Tech article about design-system governance, support, and consistency.
- [Rainbrand Chick-fil-A brand summary](https://www.rainbrand.com/brand-guidelines/chick-fil-a/) — third-party compilation that identifies its guide as unofficial; used only as a public reference for a sampled red (`#DD0031`) and a summary of visible identity cues.
- [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/) — accessibility reference for text contrast and other requirements.

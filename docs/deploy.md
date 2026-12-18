# Putting the team server online

This lets your whole team use the presentation builder with **one shared AI account**, without anyone
handling an API key. It takes about 20 minutes and no coding.

**What it does**

- Keeps the Anthropic API key on the server. Browsers never see it.
- Lets each person sign in with their own access code, so you can cut one person off without affecting anyone else.
- Protects your bill: hourly limits per person, a 24-hour spending cap, and a Stop button that really stops the billing.

**What you need:** a [Claude Console](https://platform.claude.com) account with billing set up (this is Anthropic's
developer site, and it is billed separately from a Claude.ai subscription), a [Render](https://render.com) account
(or another host that runs Node), and this GitHub repository.

---

## Step 1. Create the AI key, with a spending limit

Do this in the [Claude Console](https://platform.claude.com).

1. Sign in and make sure billing is set up (a payment method or credits).
2. Create a **workspace** just for this app: open the [Workspaces page](https://platform.claude.com/settings/workspaces),
   click **Create workspace** and name it "Presentation builder".
3. Put a **monthly spend limit** on it: open the [Spend limits page](https://platform.claude.com/spending/spend-limits),
   choose your workspace under **Workspace limits**, and click **Set limit** next to **Monthly spend limit**. Pick an
   amount you'd be comfortable paying. This is your hard backstop: the server's own spending cap is an estimate, and
   it starts over if the server restarts. ([How workspaces and limits work](https://platform.claude.com/docs/en/manage-claude/workspaces))
4. Create the key on the [API keys page](https://platform.claude.com/keys/api-keys): click **Create key** (if it first
   offers other ways to connect, click **Somewhere else**), give it a name, and set **Scope** to your new workspace.
   Then choose **Linked account**:
   - **A service account** is Anthropic's advice for a shared server, because it keeps working if one person leaves. An
     organization admin creates it first on the [Service accounts page](https://platform.claude.com/keys/service-accounts)
     and adds it to the workspace.
   - **Yourself** (a personal key) is simpler and works the same, but it stops working if your login is ever removed
     from the organization.

   For **Expires**, choose **Never** if the Console offers it. Otherwise pick a date and set a calendar reminder: the
   app stops working the day the key expires.
5. Copy the key. The Console shows it only once. ([Key types and expiry](https://platform.claude.com/docs/en/manage-claude/api-keys))

Menu names in the Console change from time to time; its help pages have the current steps.

## Step 2. Make access codes

Give every person their own code.

- With Node installed: `npm run make-code -- Maria Jordan Sam` prints a code for each name and the line to paste.
- Without Node: ask your password manager for random 12-character codes (letters and digits).
  Avoid names, birthdays and common words.

Write them as `Name:code` pairs separated by commas:

```
Maria:k7m2-q9xd-r4tw,Jordan:a9zg-krdb-pdj5
```

Codes need at least 8 letters or digits. Capital letters, spaces and hyphens don't matter when people type them.

## Step 3. Deploy on Render

1. Create a Render account (**Sign up with GitHub** is the easiest). In the [Render dashboard](https://dashboard.render.com)
   choose **New → Blueprint**. The repository is private, so when Render asks which repositories it may see, choose
   **Only select repositories** and tick `chick-fil-a-presentation-generator`. Then click **Connect** next to it.
   (If the repository isn't listed, open [github.com/apps/render/installations/new](https://github.com/apps/render/installations/new)
   to give the Render app access to it.)
2. Give the Blueprint a name and leave the branch as `main`. Render reads `render.yaml` and asks for two values:
   - `ANTHROPIC_API_KEY`: the key from step 1.
   - `ACCESS_CODES`: the line from step 2.

   (`SESSION_SECRET` is generated for you.) Render only accepts these two when it first creates the service. To change
   them later, use the service's **Environment** tab.
3. Review the list and click **Deploy Blueprint**, then wait a few minutes for the first deploy.
4. Open the address Render shows (it looks like `https://presentation-builder-xxxx.onrender.com`), sign in
   with one of the codes, and make a test presentation.

**Plan and cost.** `render.yaml` uses the `starter` plan, which stays awake (Render lists paid web services
from about $7 a month; check [current pricing](https://render.com/pricing)). Free plans
[sleep after 15 minutes without traffic](https://render.com/docs/faq) and take about a minute to wake up, which
is annoying for a team. To try it out first, change `plan: starter` to `plan: free`.

**Without the blueprint**, create a **Web Service** from the repository with: runtime Node, build command
`npm ci --omit=dev`, start command `npm start`, health check path `/healthz`, and the environment variables
above. Keep it at one instance.

**Other hosts** (Railway, Fly.io, a small server, your own computer) work too: they need Node 20.12 or newer,
the same environment variables, and `npm start`. Set `TRUST_PROXY_HOPS` to the number of load balancers in front
of the server (usually 1), or the sign-in lockout can't tell visitors apart.

## Step 4. Share it

Send each person the address and **their own** code, privately. They sign in once; it lasts 14 days. A deck
they make is saved in their own browser (each person's work is kept separate, even on a shared computer), and
they can also save it as a file or download it as PowerPoint.

---

## Everyday tasks

| To do this | Do this |
|---|---|
| Add, remove or change a person | Edit `ACCESS_CODES` in Render (Environment tab) and save. The server restarts in about a minute. A removed or changed code stops working, and that person's sign-in ends. |
| Change limits | Edit the settings below in Render's Environment tab. |
| See who used it | Run `npm run usage`, or download Render's logs and run `npm run usage -- saved-logs.txt`. Costs shown there are estimates. The Anthropic Console has the exact bill. |
| Replace the API key | Create a new key in the Console, put it in `ANTHROPIC_API_KEY`, then delete the old key. |
| Update the app | Push to GitHub. Render redeploys automatically. |
| Change the AI writing rules | Edit `prompts/system.txt` (the word lists it tells the AI to avoid live in `shared/brand-check.js`), run `npm run sync`, and commit the changed files. |

## Settings

Set these as environment variables (see `.env.example`). Only the first two are required.

| Name | Default | What it does |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | The shared key. |
| `ACCESS_CODES` | — | Who can sign in, as `Name:code` pairs. |
| `SESSION_SECRET` | derived from the key | Signs the sign-in cookies (16+ characters). |
| `DAILY_BUDGET_USD` | 10 | Estimated spending allowed in any 24 hours. New requests pause when it's reached, and some room returns as old spending ages out. |
| `LIMIT_DECKS_PER_HOUR` | 10 | Presentations per person per hour. |
| `LIMIT_REWRITES_PER_HOUR` | 40 | Slide rewrites per person per hour. |
| `LIMIT_CONCURRENT_PER_USER` | 2 | Requests one person can run at once. |
| `LIMIT_CONCURRENT_TOTAL` | 6 | Requests running at once across everyone. |
| `LOGIN_MAX_FAILS` | 10 | Wrong codes per connection per 15 minutes before that connection is paused. |
| `LOGIN_MAX_FAILS_TOTAL` | 60 | Wrong codes from everyone combined per 15 minutes before new sign-ins pause. People already signed in aren't affected. |
| `SESSION_DAYS` | 14 | How long a sign-in lasts. |
| `MODEL` | `claude-opus-5-5` | Or `claude-sonnet-5-5`, which costs less. |
| `TRUST_PROXY_HOPS` | 0 (1 on Render) | Load balancers in front of the server. |
| `DATA_DIR` | `./data` | Where the spending record and usage log are kept. |

A presentation uses a few thousand to ten-thousand-plus output tokens. At the current prices that is very roughly
10 to 30 cents each (my estimate from token prices, not a measurement), so the default cap allows dozens a day.
Watch the first week in the Console and adjust.

## How it's protected, and what isn't

**Protected**

- The API key lives only in the server's settings. It is never sent to a browser, printed in logs or saved to a file.
- Codes are checked in constant time, wrong guesses are limited per connection and overall, and sign-ins are signed,
  HttpOnly cookies that expire. Render provides HTTPS.
- The page is served with a strict security policy, and only the page itself is served: not the source code, settings or data.
- Nobody can change the model, the instructions or the size of a request. The server fixes those, so the shared key
  can only be used to write slides.
- Logs record who, when and how much. They never record the code, the key or what was typed.

**Not protected**

- Anyone with a valid code can use the team's budget, up to the limits. Give each person their own code and remove
  people when they leave.
- What people type goes through your server to Anthropic. The app doesn't store it, but Anthropic's own data
  policies apply to it.
- The spending record resets if the server restarts without a disk. The Console spend limit from step 1 is the real
  safety net.

## When something goes wrong

| What you see | What to do |
|---|---|
| The deploy fails or the service keeps restarting | Open the **Logs**. The server prints exactly which settings are missing or wrong. |
| "The team's AI account isn't accepting requests" | The API key is wrong or revoked, or the account is out of credit or at its spend limit. Check the Console. |
| "The team's AI budget for the last 24 hours has been used up" | Wait, or raise `DAILY_BUDGET_USD`. |
| "Signing in is paused…" or "Too many wrong codes…" | Wait the time shown. See the next section if it affects everyone. |
| The first page load takes a minute | The free plan was asleep. Use the `starter` plan. |
| The page asks for an API key instead of a sign-in | It was opened as a file or from another host. Use the server's address. |
| Someone lost their code | Make a new one and replace theirs in `ACCESS_CODES`. |

## If sign-in lockouts hit everyone at once

Wrong-code lockouts are counted per visitor address. Hosts differ in how they report that address, and I couldn't
confirm how Render does. Open the logs and look at the `login_failed` lines:

- `ip` should be different for different people. If every line shows the same address, the server is seeing the
  host's load balancer instead of visitors. Raise `TRUST_PROXY_HOPS` by one (for example from 1 to 2) and compare again.
- `forwardedFor` shows the raw header the host sent, which tells you how many addresses are in the chain.

Even if this isn't tuned, the overall limit (`LOGIN_MAX_FAILS_TOTAL`) still stops anyone from guessing codes quickly.

## Running it on your own computer

```bash
npm install
cp .env.example .env    # then open .env and fill it in
npm start               # then open http://localhost:3000
```

---

Sources: [Render Blueprints](https://render.com/docs/infrastructure-as-code),
[Render and GitHub](https://render.com/docs/github),
[Render Blueprint reference](https://render.com/docs/blueprint-spec),
[Render default environment variables](https://render.com/docs/environment-variables),
[Render FAQ](https://render.com/docs/faq),
[Anthropic workspaces](https://platform.claude.com/docs/en/manage-claude/workspaces),
[Anthropic API keys](https://platform.claude.com/docs/en/manage-claude/api-keys).

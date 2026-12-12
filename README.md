# Go-live board

A small working tool with an AI agent, built for Voxel's team. Upload an export of camera onboarding steps (discovery, stream connection, calibration, first alert) and their results. It shows what got worse this week against the three weeks before, the reason that grew, a ticket and a note per customer, and it lets an agent investigate with tools and answer questions.

**Why this exists.** Voxel says a site can go live in 48 hours on the cameras it already has. This tool shows where that promise is slipping: which stage and site started failing this week, the blocker that grew, and which cameras are still not live after 48 hours.

**What it needs.** A CSV, TSV or pipe-delimited export with columns like: timestamp, customer, stage, site, camera id, result, reason. Column names are matched loosely. `samples/sample-onboarding.csv` is made-up data with planted problems, so you can see what a finding looks like. Nothing in it is real.

## Try it

```
npm test             # engine and agent tests
node build-pages.js  # builds docs/
node server.js       # http://localhost:3000
```

## Everything dynamic, on any host
The page does its checks in the browser on whatever file or live feed you give it. The agent, live data and digest need a small backend, because a model key must never sit in a web page. Pick one:

1. **One host does everything (simplest).** Render, Cloudflare or Docker serve the page and the API from one address.
2. **GitHub Pages for the page, a free Worker or Render service for the API.** Deploy the backend, then edit `docs/config.js` (`apiBase: "https://your-backend"`), or open the page once with `?api=https://your-backend`, or paste the address into the Connect box on the agent card. Set `ALLOWED_ORIGIN=https://yourname.github.io` on the backend.
3. **Live data.** Set `DATA_URL` and `ACCESS_CODE` on the backend. A "Load live data" button then pulls the latest export without an upload. The backend fetches only the address you configured.

## Deploy
- **Render:** New web service from this repo (`render.yaml` is included). Set `GROQ_API_KEY` and `ACCESS_CODE` as secrets.
- **Cloudflare:** `npx wrangler deploy`, then `npx wrangler secret put GROQ_API_KEY` and `ACCESS_CODE`.
- **Docker:** `docker build -t go-live-board . && docker run -p 3000:3000 -e GROQ_API_KEY=... -e ACCESS_CODE=... go-live-board`
- **Vercel:** works too (`api/` functions).

Model: Groq by default (`openai/gpt-oss-120b`). Any OpenAI-compatible endpoint works through `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL`, and so does Anthropic. See `.env.example`.

## How the agent is kept honest
- It only has read-only tools over the export. It cannot change anything.
- The server drops any customer, stage or site it did not find in the data, and recomputes every number itself.
- Tickets and customer notes are written from the data, not by the model.
- Without a key it falls back to a rule-based plan. The access code and a per-address limit protect a public deployment.
- Nothing is ever sent for you. The digest posts only to an internal Slack channel you configure.

## What is not proven
The tests use scripted stand-ins for model APIs. They prove the plumbing and the checks, not how a real model behaves on your data. Run it once with a real key and review what it says before relying on it. The sample data is invented; whether a real export would show these patterns is for you to find out.

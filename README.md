# NGP AI

An independent chat assistant from Nicholas Game Productions.

**[Open NGP AI](https://ai.nicholasgp.lol)** · [NGP](https://nicholasgp.lol)

NGP AI runs on Cloudflare Workers with GPT-OSS models. It is not the ChatGPT service. There is no server to leave running at home and no separate OpenAI API key to buy.

## Models

| Mode | What it does |
| --- | --- |
| Auto | Selects a model based on the question. Uses a smaller budget when free capacity is low. |
| GPT-OSS 20B | Everyday questions, writing and quick coding help. |
| GPT-OSS 120B | More demanding reasoning, technical work and longer answers. |

Chats support streaming, Markdown, equations, code copying, text attachments, editing, retrying, temporary mode and export. Appearance and accessibility settings are saved in the browser.

## Hosting and free usage

The website is served by Cloudflare's edge network, not a home PC. Requests start the Worker on demand; it does not need keep-alive pings, a background process or scheduled restarts.

Workers AI currently includes 10,000 neurons per account per UTC day on the Free plan. NGP AI reserves up to 8,500 estimated neurons per day, leaving room for estimation error and other usage. Public visitors receive up to 1,500 estimated neurons per IP per day. An authenticated private workspace shares the full app allowance.

- Auto uses a single model call per answer, rather than a separate model call to classify prompts.
- Output limits and retained context depend on the request. Basic standalone greetings and identity questions use a local response.
- When a preferred Auto plan does not fit, the budget service atomically checks a cheaper option before starting inference.
- The SQLite Durable Object retains daily counters across restarts and deployments. Counters roll over automatically at 00:00 UTC on the next request.
- Reservations are conservative estimates and are not refunded. They are not actual billing data. Cloudflare's own limits still apply, including usage from other Workers on the account.
- There is no automatic paid fallback. If neither plan fits, chat requests stop until the next daily reset. Existing chats, settings and the interface remain available subject to Cloudflare's hosting limits.

Free hosting is not a guarantee of unlimited inference or permanent availability. Provider policies, quotas and outages may change. Keep the account on Workers Free to prevent paid overages.

[Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)

## Deploy

For an existing Cloudflare Git integration, changes to `main` should deploy automatically. For a new deployment:

1. In [Cloudflare Dashboard](https://dash.cloudflare.com/), open **Workers & Pages** and create a Worker from GitHub.
2. Select this repository, the `main` branch and the repository root.
3. Use `npm test` as the build check and `npx wrangler deploy` as the deploy command. Wrangler runs the asset build defined in `wrangler.jsonc`.
4. Keep the Workers Free plan. The AI binding and SQLite Durable Object migration are included in the configuration.
5. Add `ai.nicholasgp.lol` under **Settings → Domains & Routes** if needed.
6. Optionally set a long random `ACCESS_TOKEN` runtime secret under **Settings → Variables and Secrets** for private access. Enter it in NGP AI Settings. Never commit the secret to GitHub.

To check deployment, open `/api/status`. A healthy configuration reports `ready: true`. This checks binding configuration, not whether inference is currently available.

## Development

```sh
npm install
npm test
npm run dev
```

`npm run build` bundles Markdown and KaTeX assets locally. No third-party CDN is needed to render replies.

```text
public/       Browser interface
src/          Worker, request routing, budget and formatting
scripts/      Asset build
test/         Backend, routing, storage and renderer tests
```

## Data

Chat history and preferences are stored locally. Temporary chats are not saved by the app. All inference messages are sent to Cloudflare for processing. The budget object stores reservation totals and daily hashed visitor identifiers, not prompt text. The access key is kept in session storage when entered. This release does not provide account sync, web search, voice or image generation.

Maintained by Nicholas Game Productions.

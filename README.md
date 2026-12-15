# NGP AI

Independent AI workspace by Nicholas Game Productions. Cloudflare Workers AI powers GPT-OSS 20B and 120B; this is not the proprietary ChatGPT service.

## Deploy from a Chromebook

1. Open Cloudflare Dashboard → Workers & Pages → Create application → GitHub.
2. Import this repository, select main, and name the Worker ngp-ai.
3. Root directory: repository root. Build command: npm test. Deploy command: npx wrangler deploy.
4. Keep the account on the Workers Free plan. The AI binding is declared in wrangler.jsonc.
5. Before sharing, add a long random runtime secret named ACCESS_TOKEN under Worker Settings → Variables and Secrets. Enter that key in NGP AI settings. Without it, the endpoint is public and may exhaust your free quota.
6. Use the workers.dev address or add ai.nicholasgp.lol in Settings → Domains & Routes if your domain is on this account.

Chat history is stored in your browser; inference is processed by Cloudflare. Temporary chats are not saved locally but still use remote inference. No web browsing, voice, image generation or account synchronization in this version. Free quotas are shared account-wide; there is no paid fallback. The per-isolate rate limit is best effort, not a distributed quota.

For local development: npm install, npm test, npm run dev. For deployment: npm run deploy.

## Interface and response rendering

The build bundles Markdown and KaTeX locally, without browser CDN requests. Wrangler runs `npm run build` automatically before deployment. `npm test` checks the worker, streaming parser, and Markdown renderer. Cloudflare Workers Builds installs npm dependencies before running the build command; keep the existing Git integration and deploy command. Chat storage keys remain unchanged. The default 20B model has a 4096-token output budget; 120B has 6144. Inference is still limited by the account's free quota. An interrupted or length-limited reply can be continued manually.

## Automatic model and free-use protection

Auto chooses GPT-OSS 20B for everyday queries and GPT-OSS 120B for technical questions, using local heuristics (no extra classification call). Output caps are adaptive; exact single-message greetings and identity questions can be answered locally without inference. The `UsageBudget` SQLite Durable Object is created by Wrangler migrations; no database setup is required. It reserves estimated neurons before inference (8,500 per UTC day across this app; 1,500 per IP/day for public access). Reservations are intentionally conservative, including the maximum output allowance and a margin, and are not refunded. They are not actual billing or token counts. Other Workers AI apps in the same Cloudflare account share the provider's 10,000-neuron free allocation, and provider capacity/limits can still block requests. Set ACCESS_TOKEN to restrict access and remove the public per-IP allowance; the workspace guard remains. Keep Workers on Free, and do not enable paid fallback. In Settings the user can see estimated budget remaining and reset time. The budget rolls over automatically each UTC day. No prompt text is stored in the Durable Object, only reservation counters and daily hashed visitor keys.

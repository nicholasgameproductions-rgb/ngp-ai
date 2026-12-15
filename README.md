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

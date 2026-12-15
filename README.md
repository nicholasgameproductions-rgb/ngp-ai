# NGP AI

[Open NGP AI](https://ai.nicholasgp.lol) · [Nicholas Game Productions](https://nicholasgp.lol)

A lightweight chat workspace running on Cloudflare Workers. No local model downloads, dedicated machine or GPU needed.

## Models

| Mode | Purpose |
| --- | --- |
| Auto | Chooses the appropriate model and conserves the free allowance. |
| Granite | Economy mode for everyday tasks. |
| GPT-OSS 20B | General chat and programming. |
| GPT-OSS 120B | Difficult reasoning and technical work. |

Streaming responses, Markdown, equations, code copy, file attachments, editable chats, search, export, accessibility settings and temporary chats. Older local-model preferences migrate to Auto.

## Hosting

Workers AI has a finite daily free allocation shared across an account. NGP AI reserves a conservative app budget in a SQLite Durable Object and resets it each UTC day. Auto prefers GPT-OSS 120B for hard work, GPT-OSS 20B for ordinary work, and uses a cheaper model only if the preferred plan does not fit. Arithmetic-only prompts use a bounded server-side calculator without model inference. Reservations reconcile against final provider-reported usage when available; otherwise the conservative charge remains. There is no paid fallback. Free inference can pause when the allowance runs out; existing browser chat history remains available. Keep the account on Workers Free. This is not an unlimited inference service.

## Development and deployment

```sh
npm install
npm test
npm run build
npx wrangler deploy
```

The existing Cloudflare Git integration can deploy from main. Use npm test for the build check and npx wrangler deploy for deployment. Wrangler builds the Markdown and KaTeX assets automatically. The AI binding and Durable Object migration are included. Configure the custom domain in Cloudflare. Set an optional random ACCESS_TOKEN runtime secret for private access; never commit it.

The /api/status endpoint reports configuration and estimated usage, not live model quality. GitHub Actions checks the source, build and browser interface using mocked inference.

## Privacy

Saved chats and preferences stay in browser storage. Cloud inference sends relevant messages to Cloudflare. Temporary chats are not saved locally. The usage object stores counters, not chat text. No account sync, web search, voice or image generation. NGP AI is an independent product, not ChatGPT.

[Cloudflare pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

Maintained by Nicholas Game Productions.

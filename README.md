# NGP AI

An independent chat assistant from Nicholas Game Productions.

**[Open NGP AI](https://ai.nicholasgp.lol)** · [NGP](https://nicholasgp.lol)

NGP AI runs on Cloudflare Workers with GPT-OSS models. It is not the ChatGPT service. There is no server to leave running at home and no separate OpenAI API key to buy.

## Models

| Mode | What it does |
| --- | --- |
| Auto | Selects a model based on the question. Uses a smaller budget when free capacity is low. |
| GPT-OSS 20B | Everyday questions, writing and quick coding help. |
| Granite 4.0 Micro | Economy cloud model; low-cost everyday questions. |
| GPT-OSS 120B | More demanding reasoning, technical work and longer answers. |
| Qwen 0.5B (CPU) | No WebGPU required; lightweight local model. |
| Qwen 1.5B (on device) | Smaller browser model, no cloud inference quota. |
| Qwen 3B (on device) | Stronger browser model for devices with more GPU memory. |

Chats support streaming, Markdown, equations, code copying, text attachments, editing, retrying, temporary mode and export. Appearance and accessibility settings are saved in the browser.

## On-device mode

**No compatible WebGPU adapter?** Choose CPU · Qwen 0.5B. GPU models also fall back to this model when no adapter is available, after asking permission to download it. It runs on WebAssembly with Transformers.js 3.8.1 in a dedicated browser worker. The int8 model weights are about 512 MB, plus runtime and working memory. The pinned Transformers.js runtime is served from this site's own origin; model weights are downloaded from Hugging Face. No chat content is sent to these hosts by the app. CPU mode can be slow or unavailable on memory-constrained devices or networks that block these downloads. It is a smaller, less capable model than the GPU and cloud options.

Select a Qwen model in the model menu to generate replies in the browser using [WebLLM](https://webllm.mlc.ai/). A WebGPU-capable browser, enough GPU memory and an initial large model download are required. The download is opt-in. Browser storage may cache model files, but may also evict them. The 1.5B model needs approximately 1.6–1.8 GB GPU memory; the 3B model needs 2.4–2.8 GB, plus browser overhead. Some Chromebooks do not support WebGPU or have insufficient memory.

On-device conversations do not call the NGP AI cloud inference endpoint, so there is no daily cloud inference allowance for this mode. They do not create an unlimited remotely hosted API. Response length, context, hardware, battery and speed remain finite. Smaller browser models are less capable than GPT-OSS 120B. Use the cloud modes for demanding work. No automatic cloud fallback is performed for on-device messages.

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

Chat history and preferences are stored locally. Temporary chats are not saved by the app. Cloud-mode inference messages are sent to Cloudflare for processing; on-device inference messages remain in the browser. Model files are downloaded from WebLLM's configured model hosts. The budget object stores reservation totals and daily hashed visitor identifiers, not prompt text. The access key is kept in session storage when entered. This release does not provide account sync, web search, voice or image generation.

Maintained by Nicholas Game Productions.

### Compatibility

Settings reports WebGPU availability. GPU modes offer a CPU fallback if the adapter is missing or initialization fails. CPU mode runs off the UI thread, with a timeout for stalled inference. While streaming, responses are shown as text and formatted when finished to reduce browser CPU use. The interface can still display text if the rich formatting bundle fails. Model downloads need network access and enough storage and memory. No local mode is guaranteed to run on every device.

### Reliability and checks

Auto now reserves Granite 4.0 Micro as its compact cloud alternative. The economy model is less capable than the 120B model but uses fewer neurons. The rates used by the estimator are listed in the Workers AI pricing documentation. Settings shows the backend release, device compatibility and estimated usage. The frontend keeps saved chats available when cloud inference is unavailable. The asset build rejects any file larger than Cloudflare's 25 MiB limit. The ONNX CPU model is pinned to the published model revision. `npm test` checks frontend element references and model selection in addition to the routing, stream, budget and renderer tests. Tests use mocked inference; they do not consume the free model allowance or verify live model quality.

### CPU crash recovery (v1.7.1)

CPU mode is experimental and disabled by default. It is available only with an explicit opt-in and a browser-reported 8 GB of device memory. The older 512 MB Qwen CPU model has been replaced by the 181 MB quantized SmolLM2 135M model, with short output and context limits. Automatic GPU-to-CPU fallback is removed. An interrupted CPU session leaves a recovery marker; the next launch selects cloud Auto rather than automatically trying the CPU again. CPU memory is released after each handled generation. Browser or OS out-of-memory failures cannot be guaranteed preventable; cloud Auto or Granite is recommended on low-memory Chromebooks.

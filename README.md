# NGP AI

[Open NGP AI](https://ai.nicholasgp.lol/) · [NGP Hub](https://nicholasgp.lol/)

A browser-based AI chat workspace from Nicholas Game Productions. Inference runs on Cloudflare rather than your device, so no local GPU or model download is required.

## Keep a prompt for later

Start a new chat even if your first prompt is unfinished. Open **Drafts** in the sidebar to find it again, or search for a few words from the prompt. You can keep several drafts and reload the same tab.

Draft text stays in tab storage and is excluded from synced backups. Closing the tab can lose it. Files need to be attached again. Temporary chats skip draft storage.

## Models

| Mode | Purpose |
| --- | --- |
| Auto | Chooses the appropriate model and conserves the free allowance. |
| Granite | Economy mode for everyday tasks. |
| GPT-OSS 20B | General chat and programming. |
| GPT-OSS 120B | Difficult reasoning and technical work. |
| Research | Questions that benefit from web lookup when available. |
| Developer | Software development and debugging. |
| Gemma 4 | Balanced general assistance. |
| GLM 4.7 | Coding tasks. |
| Nemotron 120B | Expert mode for complex prompts. |

Streaming responses, Markdown, equations, code copy, file attachments, editable chats, search, export, accessibility settings and temporary chats. Older local-model preferences migrate to Auto.

## Hosting and inference limits

Workers AI has a finite daily free allocation shared across an account. NGP AI reserves a conservative app budget in a SQLite Durable Object and resets it each UTC day. Auto prefers GPT-OSS 120B for hard work, GPT-OSS 20B for ordinary work, and uses a cheaper model only if the preferred plan does not fit. Arithmetic-only prompts use a bounded server-side calculator without model inference. Reservations reconcile against final provider-reported usage when available; otherwise the conservative charge remains. There is no paid fallback. Free inference can pause when the allowance runs out; existing browser chat history remains available. Keep the account on Workers Free. This is not an unlimited inference service.

## Development & deployment

```sh
npm install
npm test
npm run build
npx wrangler deploy
```

The existing Cloudflare Git integration can deploy from main. Use npm test for the build check and npx wrangler deploy for deployment. Wrangler builds the Markdown and KaTeX assets automatically. The AI binding and Durable Object migration are included. Configure the custom domain in Cloudflare. Set an optional random ACCESS_TOKEN runtime secret for private access; never commit it.

The /api/status endpoint reports configuration and estimated usage, not live model quality. GitHub Actions checks the source, build and browser interface using mocked inference.

## Privacy

Saved chats and preferences stay in browser storage. Cloud inference sends relevant messages to Cloudflare. Temporary chats are not saved locally. The usage object stores counters and, when enabled by a private workspace, an encrypted backup snapshot; it does not store plaintext chat history. Research is opt-in. Private encrypted backup transfer is available; automatic multi-user account synchronization, voice and image generation are not included. NGP AI is an independent product, not ChatGPT.

[Cloudflare pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

— Nicholas Game Productions

## Version 2 workspace

Gemma 4 26B and GLM 4.7 Flash are additional cloud choices. Research retrieves Wikipedia or public GitHub metadata and README text, attaching source links. Full web search is optional: set `ENABLE_BRAVE=1` and `BRAVE_SEARCH_KEY` only if you have a suitable budget; Brave may charge beyond its credits. External fallback is optional: set `ACCESS_TOKEN` and free-tier `GROQ_API_KEY` and/or `OPENROUTER_API_KEY` in Cloudflare secrets. Users must enable fallback in Settings. OpenRouter uses only `openrouter/free`; keep Groq on Free. Provider quotas and privacy policies differ. No third-party credentials are bundled. Document extraction uses Workers AI toMarkdown, limits uploads to 2 MB and extracted text to 20,000 characters. Scanned documents may not convert accurately. Keep Workers Free.

Saved memory is editable; older relevant user messages are extracted locally. Temporary mode does not use saved memory or the session cache. Automatic continuation is bounded to three requests and respects the quota. Workspace preview renders static HTML in a sandbox without scripts or network resources. Backup and import transfer local conversations between devices; they are not cloud account synchronization. Pinned chats and named folders organize history. The manifest supports browser installation where available. No private GitHub access or repository writes are supported.

### Version 2.1

Private workspace status and encrypted cross-device backup are available when ACCESS_TOKEN is set. The browser encrypts a snapshot using AES-GCM and PBKDF2 (310,000 iterations); the server stores only ciphertext, salt, IV and revision. The encryption passphrase is separate from the access key. Sync is manual, not a multi-user account service or automatic merge. Backup is capped at 650 KB of plaintext. Check answer requests a separate model review (not independent factual proof); JSON mode validates whether the output is a JSON object and offers download when valid. Code highlighting is lightweight and the preview remains script-free. No third-party provider has been activated by this commit.

### Maintenance

The installable shell caches only public application assets for offline reopening. It does not cache API responses, credentials or conversation content; inference needs a network. Dependabot proposes dependency updates, and a separate weekly audit checks production dependencies. Existing Cloudflare Git builds should run `npm test` before deploying. An actual automatic Cloudflare rollback is not configured by the repository; use the dashboard's deployment history to restore a known-good release if needed. Provider status shows configuration and short-lived cooldowns, not verified upstream uptime.

### Interface

The compact 2.2 layout keeps the chat readable while reducing sidebar width, header height and composer padding. Settings are grouped in native disclosure sections; secondary response actions are under More. Touch targets, large text, keyboard focus and high-contrast mode remain supported. No inference or storage changes are required.

### Workspace 2.3

Ctrl+K opens commands and chat search. Settings includes compact/comfortable density, accents, sidebar behavior, assistant style and optional automatic research. Saved prompts are local; sharing uses the browser share sheet or Markdown download, not public hosted links. Voice input uses browser speech recognition when supported and asks before starting; read-aloud uses browser speech synthesis. Drag/drop and screenshot paste are supported. Image uploads are resized locally and sent to Gemma vision only, without persisting image bytes. Long conversations initially render the latest 60 messages, with earlier turns available on demand. Partial answers are periodically saved. HTML preview updates live but remains sandboxed without scripts or network access.

Smart selects low/medium/high GPT-OSS reasoning effort. Developer uses the 120B model with a technical prompt; Research retrieves bounded source material and uses deep reasoning, with lower-cost alternatives if needed. Nemotron 120B is an explicit expert option and uses more free capacity. Gemma 4 handles inline JPEG images, with extra reserved input capacity. Research remains limited to configured search providers. NGP Hub and Connect are linked in the sidebar; shared account login requires a separate coordinated authorization integration and is not enabled by these links.

### NGP Hub sign-in

Dedicated proof-bound authorization at the canonical AI and Hub domains shares only an AI-specific subject and username, never the account password. Account backups use isolated storage and encryption. The eight-hour host-only session does not grant admin access or override the private workspace access key. Both workers must deploy the matching routes. Backups are manual; local browser chats are not automatically separated by account, so use separate browser profiles on shared devices. AI sessions expire independently of Hub logout.

### Site-wide allowance

The top-right meter displays the remaining estimated daily workspace allowance from /api/status, not an individual visitor's quota or Cloudflare billing data. It refreshes after replies, when returning to the tab and once per minute while visible. Click it for usage details and the daily reset time. Protected workspaces require the existing access key. Unknown usage is shown as a dash. NGP Connect sharing sends only explicitly approved responses as unsent drafts, subject to the receiving site's deployment and browser popup support.


The [NGP Control Center](https://nicholasgp.lol/admin/?service=ai) links to the existing private AI administration via `?admin=1`. It opens only when the workspace is already authorized, otherwise the access-key settings are shown. No cross-site credentials are transferred.

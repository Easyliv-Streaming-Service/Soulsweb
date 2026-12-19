# Soulsweb — GitHub Pages Web App

Soulsweb is a static React/Vite web app designed to be published on **GitHub Pages**. GitHub Actions builds and publishes the website automatically when code is pushed to `main`. Visitors open it in a browser; they do not install Soulsweb or run a local application.

The real-time meeting service is kept separate from the static website: a small managed Cloudflare Worker issues short-lived LiveKit access tokens and handles room permissions, while **LiveKit Cloud** provides the WebRTC SFU media forwarding. No always-on PC or self-managed server is required. The Worker is a serverless cloud function, not a server process that you need to keep running.

> **Important architecture limit:** GitHub Pages only hosts static files. It cannot securely store LiveKit API secrets, mint participant tokens, maintain room admission state, or relay audio/video. The browser-only P2P mesh approach is not suitable for 2,000+ users. For large meetings, the app uses a managed SFU. A 2,500 participant room cap is a configuration target, not a verified performance guarantee; capacity must be load-tested with the chosen LiveKit Cloud plan, regions, bitrates, and speaker count.

## Included

- Static GitHub Pages-ready React/Vite website.
- GitHub Actions workflow to build and deploy the website to GitHub Pages.
- GitHub Actions workflow to deploy the API Worker to Cloudflare.
- Cloudflare Worker source for meeting creation, access-token signing, room locking, speaker promotion/demotion, participant removal, and room ending.
- LiveKit WebRTC client with adaptive streaming, simulcast, active-speaker layout, audio/video, screen sharing, device selection, participant controls, raise-hand, and encrypted chat.
- Audience-first meeting mode: new attendees join listen-only; the host can promote selected attendees to speakers.

## Deployment — no local server needed

### 1. Put the project in GitHub

1. Create a GitHub repository named `soulsweb` (or another name you prefer).
2. Upload the contents of this project to the repository root.
3. Commit the files to the `main` branch.

The Pages workflow will build the site from GitHub's runner. It will publish to `https://YOUR_GITHUB_USERNAME.github.io/REPOSITORY_NAME/`.

### 2. Create the managed media project

1. Create a project in [LiveKit Cloud](https://cloud.livekit.io/).
2. Copy its WebSocket URL, API key, and API secret.
3. Keep the API key and secret private. Do not put them in the React app, GitHub Pages files, or any `VITE_` variable.

LiveKit access tokens must be signed with the API secret on a backend. LiveKit's documentation explicitly warns not to ship the API secret to the client.

### 3. Create the Cloudflare KV namespace

1. Sign in to [Cloudflare Dashboard](https://dash.cloudflare.com/).
2. Open **Workers & Pages → KV** and create a namespace named `SOULSWEB_ROOMS`.
3. Copy the namespace ID.
4. Open `worker/wrangler.toml` and replace `REPLACE_WITH_YOUR_KV_NAMESPACE_ID` with that ID.
5. In the same file, replace `https://YOUR_GITHUB_USERNAME.github.io` in `APP_ORIGINS` with your GitHub Pages origin. Do not include the repository path.

Example: for `https://akanosei.github.io/soulsweb/`, the allowed origin is `https://akanosei.github.io`.

### 4. Add GitHub deployment credentials

Create a Cloudflare API token with **Workers Scripts: Edit**, **Workers KV Storage: Read**, and the account permissions Wrangler requests. Then in the GitHub repository go to **Settings → Secrets and variables → Actions** and add:

**Repository secrets**

| Name | Value |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare API token with Workers deployment permission |

**Repository variables**

| Name | Value |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | Your Cloudflare account ID |
| `VITE_API_BASE_URL` | `https://soulsweb-api.YOUR-SUBDOMAIN.workers.dev` (after the first Worker deployment) |

The `VITE_API_BASE_URL` variable is a public API address, not a secret. You can add it after the first Worker deployment reveals its `workers.dev` URL.

The first Worker deployment creates `soulsweb-api` in your Cloudflare account. After that first deployment, open Cloudflare Dashboard → **Workers & Pages → soulsweb-api → Settings → Variables and Secrets** and add these as encrypted secrets:

| Name | Value |
|---|---|
| `LIVEKIT_URL` | Your LiveKit Cloud WebSocket URL, e.g. `wss://your-project.livekit.cloud` |
| `LIVEKIT_API_KEY` | Your LiveKit API key |
| `LIVEKIT_API_SECRET` | Your LiveKit API secret |

Then manually rerun the Worker deployment workflow so the Worker picks up the new secrets.

### 5. Deploy the Worker from GitHub Actions

1. Push the updated `worker/wrangler.toml` and KV namespace ID to `main`.
2. Open the repository's **Actions** tab and run **Deploy Soulsweb API to Cloudflare Workers** (or push a change under `worker/`).
3. The workflow deploys the Worker to Cloudflare. The default URL format is `https://soulsweb-api.YOUR-SUBDOMAIN.workers.dev`.
4. Add that exact Worker URL as the repository variable `VITE_API_BASE_URL`.
5. Add the three LiveKit secrets in Cloudflare, then rerun the Worker deployment workflow.

The workflow runs from GitHub. Your PC does not host the website or API.

### 6. Enable GitHub Pages

1. In the GitHub repository, open **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. Push to `main`, or manually run **Deploy Soulsweb to GitHub Pages** in the Actions tab.
4. Wait for the workflow to finish, then open the Pages URL shown in the workflow deployment summary.

Whenever you push website changes to `main`, GitHub Actions rebuilds and republishes the static site.

## Configuration

- `SOULSWEB_MAX_PARTICIPANTS`: default `2500`. This is a room admission limit, not a capacity certification.
- `SOULSWEB_MAX_SPEAKERS`: default `12`. The host counts toward the currently publishing speaker count.
- `APP_ORIGINS`: comma-separated browser origins allowed to call the Worker.
- `VITE_API_BASE_URL`: Cloudflare Worker base URL injected during the GitHub Pages build.

## Security notes

- LiveKit API credentials stay in Cloudflare Worker secrets. Never add them to GitHub Pages or client-side variables.
- The host secret is hashed before it is stored in Cloudflare KV.
- The room media E2EE key is generated in the browser and shared through the invitation link fragment (`#key=...`); URL fragments are not sent in HTTP requests. Anyone who receives the complete invitation link also receives the key.
- Chat and hand-raise data packets are encrypted in the browser with AES-GCM using that room key. Media uses LiveKit's E2EE support. Signaling, room names, identities, permissions, and other control metadata are not end-to-end encrypted; they are protected in transit by TLS/WSS.
- Use a private room invitation. Do not post the full invitation link publicly.
- Add rate limiting, abuse prevention, host identity recovery, and a security review before opening the service to the public.

## Scaling note

The meeting topology is WebRTC + SFU, not full-mesh P2P. A speaker uploads media once to the SFU, which selectively forwards the requested streams to attendees. Audience-first rooms reduce uplink and client decoding pressure. Actual 2,000+ capacity depends on the LiveKit Cloud plan, available regions, traffic, media bitrates, recording/transcription features, device quality, and participant distribution. Load-test the exact expected pattern before advertising a supported audience size.

## Local preview (optional only)

Local commands are provided only for developers who want to preview changes. They are **not needed** to deploy or use Soulsweb.

```bash
npm install
npm run dev
```

## Documentation

- [GitHub Pages static deployment with Vite](https://vite.dev/guide/static-deploy.html)
- [GitHub Pages deployment with GitHub Actions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- [LiveKit frontend authentication and token security](https://docs.livekit.io/frontends/build/authentication/)
- [LiveKit SFU architecture](https://docs.livekit.io/reference/internals/livekit-sfu/)
- [Cloudflare Workers documentation](https://developers.cloudflare.com/workers/)

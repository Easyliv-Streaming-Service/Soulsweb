# Soulsweb — Standalone GitHub Pages Edition

**Soulsweb is a pure static website.** It is built with plain HTML, CSS and JavaScript and is designed to be published directly from this repository using GitHub Pages.

There is no Node.js application server, API, Cloudflare Worker, LiveKit, database, CDN, external font, analytics script, STUN service or TURN relay. Visitors simply open the GitHub Pages URL in a modern browser. The site can also cache its interface for repeat/offline viewing using a service worker.

## What works in this standalone edition

- Responsive Soulsweb landing page and meeting workspace.
- Create and join meeting workflows.
- Live camera preview and real microphone capture using the browser MediaDevices API.
- Microphone input meter and camera/microphone device selection in Settings.
- Browser permission prompts with clear denial, missing-device and hardware-busy guidance.
- One-to-one audio/video via direct WebRTC peer connection.
- Browser screen sharing.
- Microphone mute and camera on/off controls.
- Direct data-channel chat.
- Host invitation and guest answer exchange using copy/paste text or `.soul` files.
- Local display-name, device and appearance settings.
- Local service-worker caching; no backend data store.
- No accounts, sign-in, tracking, analytics, or third-party app code.

## Important network and scale limits

This is a strict no-external-service build, so it deliberately configures WebRTC with `iceServers: []`. The two people must manually exchange SDP offer/answer information. This is the signaling step, performed out of band by copying text or sending the `.soul` files directly to each other.

**A direct internet connection is not guaranteed.** Without STUN, browsers cannot discover public server-reflexive addresses. Without TURN, there is no relay fallback when NATs or firewalls prevent the direct route. Calls may work on a shared local network or compatible networks, but can fail across many ordinary home, mobile and corporate internet connections. The app displays this limitation rather than pretending it can work everywhere.

**This version is one-to-one only.** It is not a 2,000-person meeting system. Multi-person group calls, a public room directory, live room presence, participant admission, cloud recording, central chat history and cross-device meeting discovery require infrastructure or substantially different user-mediated peer signaling. A static GitHub Pages site cannot itself supply those services.

GitHub Pages hosts the interface files; WebRTC media is intended to flow directly between the two browsers after the users exchange connection descriptions. No meeting data is uploaded to a Soulsweb backend because there is no Soulsweb backend.

## Deploy on GitHub Pages

1. Create a GitHub repository named `soulsweb` (or another repository name).
2. Upload the **contents** of this project folder to the repository root (so `index.html` is at the root, not inside another nested `soulsweb-static` folder).
3. Commit and push to the `main` branch.
4. In the repository, open **Settings → Pages**.
5. Under **Build and deployment → Source**, choose **GitHub Actions**.
6. Open the repository's **Actions** tab and confirm **Deploy Soulsweb to GitHub Pages** completes successfully.
7. Open the published URL shown by the Pages deployment. It will generally look like `https://YOUR-USERNAME.github.io/REPOSITORY-NAME/`.

Every push to `main` automatically republishes the site. No build command or computer-hosted process is needed.

## How to make a one-to-one call

### Host

1. Open the published Soulsweb HTTPS address.
2. (Optional) Open **Settings → Audio & video → Enable camera & microphone** to preview your camera and test your microphone.
3. Select **Start a meeting** and allow camera/microphone access if you have not already granted it.
4. Copy the invitation text or download the `.soul` invitation file.
5. Send it privately to the guest using a channel of your choice.
6. Enter the meeting room and wait for the guest's answer.
7. Paste the guest's answer into **Connection → Guest answer**, then select **Complete connection**.

### Guest

1. Open the same Soulsweb HTTPS address.
2. Select **Join a meeting**.
3. Paste the invitation or load the `.soul` invitation file.
4. Allow camera/microphone access and prepare the answer.
5. Copy or download the answer and send it privately to the host.
6. Keep Soulsweb open until the host imports the answer and the peers connect.

An invitation/answer is temporary connection information. Share it only with the intended person. A connection may expose network address information to the remote peer.

## Browser requirements

- Use a modern browser that supports WebRTC, media capture and data channels.
- Camera/microphone access requires a secure context; GitHub Pages supplies HTTPS.
- Screen sharing availability varies by browser and operating system.
- The app requests no camera or microphone permission until a user explicitly enables the device test or starts/joins a meeting. The browser always controls the permission prompt. GitHub Pages must be opened over HTTPS; browser camera/microphone APIs are not available from ordinary insecure HTTP pages. The live preview is local-only and is not transmitted until the user creates or joins a meeting.

## Project structure

```text
soulsweb-static/
├── .github/workflows/pages.yml
├── assets/
│   ├── css/styles.css
│   ├── js/app.js
│   └── icon.svg
├── index.html
├── manifest.webmanifest
├── sw.js
├── .nojekyll
└── README.md
```

## Privacy notes

- The app does not have a server, account system or database.
- Meeting SDP offers and answers are handled in browser memory and downloaded/copied only when the user requests it.
- The local service worker caches the website files, not conversations or meeting media.
- WebRTC encrypts media and data-channel traffic in transit between the peers using browser-managed DTLS/SRTP mechanisms.
- Direct WebRTC is not anonymity: the peer and network infrastructure may observe connection metadata, including IP-related information.
- This is an early prototype. Do not rely on it for confidential, regulated, emergency or business-critical communication without a security review and real-device/network testing.

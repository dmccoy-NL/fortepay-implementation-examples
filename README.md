# Forte Pay widget — OCC KYC / preclaim integration

This document describes how to integrate the Forte Pay web widget for **OCC KYC (on-chain compliance)**, the same class of flow as a **preclaim** experience: the user signs with a wallet (SIWE), your **backend** obtains widget initialization data from Forte, and the browser calls `initFortePaymentsWidget` with that payload.

**Client credentials and Forte API calls belong on a backend** you control (for example a small **Express** server). The browser only loads the widget script and calls **your** server; it never holds `client_secret`.

**BFF** (backend for frontend) is a dedicated API your web app talks to, which then calls Forte using server-side secrets. This doc mostly says **“your backend”** to avoid unexplained abbreviations.

End-to-end, your backend typically exposes:

- `POST /api/kyc/occ/start` → Forte `POST /compliance/v2/kyc` with `action.type: 'OCC_RULES_ENGINE'` and SIWE on the customer wallet (same pattern as OCC preclaim-style integrations).
- `GET /api/widget/manifest` → Forte `GET /payments/v1/widget/manifest` so the browser can load the **versioned** widget bundle with **SRI** (manifest-driven loading, as used in Forte production ramp-style host apps).

A minimal **runnable** Express + static HTML sample lives under **`examples/`**: the BFF is **`examples/server/`** (see `package.json` and `.env.local.example` there); static assets are **`examples/web/`**. The sections below remain the canonical integration reference.

---

## Server (Express)

Use Node 18+ (`fetch` is built in). Combine the snippets below into a single Express app and configure environment variables on the server (not in the frontend):


| Variable              | Purpose                                                |
| --------------------- | ------------------------------------------------------ |
| `FORTE_API_URL`       | Base URL for Forte APIs (no trailing slash)            |
| `FORTE_CLIENT_ID`     | OAuth2 client id (server-side only)                    |
| `FORTE_CLIENT_SECRET` | OAuth2 client secret (server-side only)                |
| `PORT`                | Your backend server listen port (optional)             |
| `KYC_ACCESS_LEVEL`    | `1`–`4` for OCC `action.level` (optional, default `1`) |


### Access token

Use the **bearer token** flow Forte documents for your tenant. Many integrations use **OAuth2 client credentials**: `POST /auth/v1/oauth2/token` with `client_id` and `client_secret`. Others use a **login** endpoint that returns an access token (your backend stores or forwards it only on the server). See your Forte API documentation for the exact path and response shape.

```js
async function getAccessToken() {
  const res = await fetch(`${process.env.FORTE_API_URL}/auth/v1/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: process.env.FORTE_CLIENT_ID,
      client_secret: process.env.FORTE_CLIENT_SECRET,
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json?.message || `Token failed: ${res.status}`);
  return json.data.access_token;
}
```

### Route: start OCC KYC — `POST /api/kyc/occ/start`

Proxies to Forte `POST /compliance/v2/kyc` with `action.type: 'OCC_RULES_ENGINE'` and Sign-In with Ethereum (**SIWE**) on the customer wallet. The JSON body mirrors what an OCC preclaim client sends when requesting widget data: `action.level` (access level), `customer.external_id`, and `customer.wallet` with `address`, `blockchain`, and `siwe: { message, signature }`.

**Request body from browser to your backend (JSON):** `address`, `message`, `signature`, `chainName` (from SIWE in the browser). Your route maps `chainName` to Forte’s `blockchain` field.

```js
app.post('/api/kyc/occ/start', async (req, res) => {
  const { address, message, signature, chainName } = req.body;
  const accessToken = await getAccessToken();
  const level = Number(process.env.KYC_ACCESS_LEVEL ?? '1');
  const forteRes = await fetch(`${process.env.FORTE_API_URL}/compliance/v2/kyc`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      action: { level, type: 'OCC_RULES_ENGINE' },
      customer: {
        external_id: address,
        wallet: {
          address,
          blockchain: chainName,
          siwe: { message, signature },
        },
      },
    }),
  });
  const json = await forteRes.json();
  return res.status(forteRes.status).json(json);
});
```

### Route: widget manifest — `GET /api/widget/manifest`

Forte publishes a **widget manifest** that names the **versioned** script file for the current release and provides a **Subresource Integrity** (SRI) digest so the browser can verify the file bytes. Your backend should proxy this call (authenticated to Forte); the browser then calls **your** route only.

Proxies to Forte `GET /payments/v1/widget/manifest` with `Authorization: Bearer <access_token>`.

```js
app.get('/api/widget/manifest', async (req, res) => {
  const accessToken = await getAccessToken();
  const forteRes = await fetch(`${process.env.FORTE_API_URL}/payments/v1/widget/manifest`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
  });
  const json = await forteRes.json();
  return res.status(forteRes.status).json(json);
});
```

Typical success body shape (exact fields follow your Forte API spec):

```json
{
  "data": {
    "file_name": "forte-payments-widget.1.2.3.js",
    "integrity": { "digest": "sha384-…" }
  }
}
```

- `**file_name**` — versioned filename; build the script URL as `**WIDGET_CDN_BASE` + `/` + `file_name**` (no trailing slash on the base). Forte gives you the CDN host per environment (e.g. `https://payments.prod.lemmax.com`).
- `**integrity.digest**` — value for the script tag’s `integrity` attribute (includes the algorithm prefix, e.g. `sha384-…`). Use together with `crossorigin="anonymous"` (or `crossOrigin = 'anonymous'` when injecting from JS).

In some lower environments the manifest endpoint may **404**; integrations often fall back to a **default** unversioned filename from server config and **omit** `integrity` for that case. Handle that in your BFF if Forte documents it for your tenant.

Enable **CORS** for your web origin if the browser calls this API from a different host than your BFF.

```js
import cors from 'cors';
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
```

---

## Loading the widget script (manifest + SRI)

Production-style apps **do not hardcode** a single static `forte-payments-widget.js` URL forever. They:

1. `**GET /api/widget/manifest`** (your BFF) after the page loads.
2. Build `**src = WIDGET_CDN_BASE + '/' + data.file_name`**.
3. Inject a `**<script type="module">**` with `**integrity**` = `data.integrity.digest` and `**crossOrigin = 'anonymous'**` when a digest is present.

That matches the pattern used by Forte’s own ramp-style host apps: manifest drives the **versioned** artifact and **SRI** pins the content.

---

## Web (HTML) — OCC KYC

1. **Load the widget** using the manifest + SRI flow below (`loadWidgetScript`).
2. Connect the user’s wallet and produce a **SIWE** (Sign-In with Ethereum) message + signature using your preferred Ethereum libraries (for example the [siwe](https://www.npmjs.com/package/siwe) package and a browser wallet provider).
3. `POST` `{ address, message, signature, chainName }` to `/api/kyc/occ/start` on your backend (same origin or an absolute base URL such as `https://api.yoursite.com`).
4. Pass the **Forte response `data`** to `window.initFortePaymentsWidget({ containerId, data })` once `initFortePaymentsWidget` is on `window` (after the widget script has loaded).

```html
<div id="forte-payments-widget"></div>
<button type="button" id="start-kyc">Start KYC</button>
<script type="module">
  const backendBaseUrl = '';
  const widgetCdnBase = 'https://payments.prod.lemmax.com';

  async function loadWidgetScript() {
    const r = await fetch(`${backendBaseUrl}/api/widget/manifest`, {
      method: 'GET',
      credentials: 'same-origin',
    });
    const json = await r.json();
    const fileName = json?.data?.file_name;
    const digest = json?.data?.integrity?.digest;
    if (!fileName) {
      throw new Error('Manifest did not return data.file_name');
    }
    const src = `${widgetCdnBase.replace(/\/$/, '')}/${fileName}`;
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.type = 'module';
      s.async = true;
      if (digest) {
        s.integrity = digest;
        s.crossOrigin = 'anonymous';
      }
      s.onload = () => resolve(undefined);
      s.onerror = () => reject(new Error('Failed to load widget script'));
      document.head.appendChild(s);
    });
  }

  try {
    await loadWidgetScript();
  } catch (e) {
    console.error(e);
  }

  async function startKyc({ address, preparedMessage, signature, chainName }) {
    const res = await fetch(`${backendBaseUrl}/api/kyc/occ/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address,
        message: preparedMessage,
        signature,
        chainName,
      }),
    });
    const payload = await res.json();
    if (!res.ok) throw new Error(JSON.stringify(payload));

    window.initFortePaymentsWidget(
      { containerId: 'forte-payments-widget', data: payload.data },
      false
    );
  }

  document.getElementById('start-kyc').addEventListener('click', async () => {
    // Build SIWE with your wallet, then:
    // await startKyc({ address, preparedMessage, signature, chainName });
  });
</script>
```

## React (Vite) — OCC KYC

Same flow as HTML: `**GET /api/widget/manifest**` → build script URL → inject `<script>` with **SRI** → then `**POST /api/kyc/occ/start`** → `initFortePaymentsWidget`. Replace SIWE plumbing with your wallet stack (`viem`, `ethers`, `wagmi`, etc.).

### `index.html`

Do **not** hardcode the widget `<script src="…">` here. Load it from the manifest (see `App.tsx`). Only mount the React root:

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>OCC KYC</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

### Environment

- `**VITE_BACKEND_URL**` — your BFF origin in production, or empty string if the Vite dev server **proxies** `/api` to Express.
- `**VITE_WIDGET_CDN_BASE`** — CDN host for the versioned `file_name` from the manifest (no trailing slash), e.g. `https://payments.prod.lemmax.com`.

### `vite.config.ts` (optional — proxy `/api` in dev)

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': { target: 'http://localhost:3001', changeOrigin: true },
    },
  },
});
```

### `src/App.tsx`

```tsx
import { useCallback, useEffect, useState } from 'react';

const WIDGET_CONTAINER_ID = 'forte-payments-widget';

type SiwePayload = {
  address: string;
  preparedMessage: string;
  signature: string;
  chainName: string;
};

export default function App() {
  const backendBaseUrl = import.meta.env.VITE_BACKEND_URL ?? '';
  const widgetCdnBase = (import.meta.env.VITE_WIDGET_CDN_BASE ?? '').replace(/\/$/, '');
  const [widgetScriptReady, setWidgetScriptReady] = useState(false);
  const [manifestError, setManifestError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadWidgetScript() {
      try {
        const r = await fetch(`${backendBaseUrl}/api/widget/manifest`, {
          method: 'GET',
          credentials: 'same-origin',
        });
        const json = await r.json();
        const fileName = json?.data?.file_name;
        const digest = json?.data?.integrity?.digest;
        if (!fileName || cancelled) return;
        if (!widgetCdnBase) {
          throw new Error('Set VITE_WIDGET_CDN_BASE to your widget CDN origin (no trailing slash)');
        }

        const src = `${widgetCdnBase}/${fileName}`;
        await new Promise<void>((resolve, reject) => {
          const s = document.createElement('script');
          s.src = src;
          s.type = 'module';
          s.async = true;
          if (digest) {
            s.integrity = digest;
            s.crossOrigin = 'anonymous';
          }
          s.onload = () => resolve();
          s.onerror = () => reject(new Error('Failed to load widget script'));
          document.head.appendChild(s);
        });
        if (!cancelled) setWidgetScriptReady(true);
      } catch (e) {
        if (!cancelled) {
          setManifestError(e instanceof Error ? e.message : String(e));
        }
      }
    }

    void loadWidgetScript();
    return () => {
      cancelled = true;
    };
  }, [backendBaseUrl, widgetCdnBase]);

  const startKyc = useCallback(async (siwe: SiwePayload) => {
    const res = await fetch(`${backendBaseUrl}/api/kyc/occ/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address: siwe.address,
        message: siwe.preparedMessage,
        signature: siwe.signature,
        chainName: siwe.chainName,
      }),
    });
    const payload = await res.json();
    if (!res.ok) {
      throw new Error(typeof payload === 'string' ? payload : JSON.stringify(payload));
    }

    window.initFortePaymentsWidget(
      { containerId: WIDGET_CONTAINER_ID, data: payload.data },
      false
    );
  }, [backendBaseUrl]);

  const onStartKycClick = useCallback(async () => {
    try {
      const siwe = await buildSiweWithYourWallet();
      await startKyc(siwe);
    } catch {
      /* handle errors */
    }
  }, [startKyc]);

  return (
    <div>
      <h1>OCC KYC</h1>
      {manifestError ? <p role="alert">{manifestError}</p> : null}
      <div id={WIDGET_CONTAINER_ID} />
      <button
        type="button"
        disabled={!widgetScriptReady || !!manifestError}
        onClick={onStartKycClick}
      >
        {!widgetScriptReady ? 'Loading widget…' : 'Start KYC'}
      </button>
    </div>
  );
}

/** Implement with your wallet + SIWE library (e.g. siwe + browser provider). */
async function buildSiweWithYourWallet(): Promise<SiwePayload> {
  throw new Error('Implement buildSiweWithYourWallet');
}
```

Optional: register KYC listeners on `document` in `App` inside another `useEffect` (see **Widget lifecycle and custom events** below).

---

## Widget lifecycle and custom events (KYC / OCC)

For **KYC and KYC-OCC** flows, the widget dispatches events your host page can listen for. Relevant string names include:

```ts
// KYC-oriented subset — use the string literals in addEventListener
const KYC_WIDGET_EVENTS = {
  WidgetLoaded: 'FortePaymentsWidgetLoaded',
  WidgetClosed: 'FortePaymentsWidgetClosed',
  KycSuccess: 'ForteKycSuccess',
  KycFailure: 'ForteKycFailure',
  KycInProgress: 'ForteKycInProgress',
} as const;
```

The full widget also defines additional event names (for example preview and payment completion flows). For **OCC preclaim / KYC-only** integrations, the rows below are usually what you need.

### Loading (script ready)


| Event name                  | Where it fires | When                                                                                               |
| --------------------------- | -------------- | -------------------------------------------------------------------------------------------------- |
| `FortePaymentsWidgetLoaded` | `window`       | Fired once when the widget module has finished loading and `initFortePaymentsWidget` is available. |


```js
window.addEventListener('FortePaymentsWidgetLoaded', () => {
  // Safe to call initFortePaymentsWidget from here if you prefer
});
```

### When the user closes the widget

Completion and close events are usually dispatched on `document` when the overlay closes.


| Event name                                                 | Typical use                                                                                                           |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `FortePaymentsWidgetClosed`                                | User closed the widget without finishing (or non-success path).                                                       |
| `ForteKycSuccess`, `ForteKycFailure`, `ForteKycInProgress` | KYC / KYC-OCC: the event **type** is one of these strings. `detail` often includes `kycResult`. Listen on `document`. |


Example listeners:

```js
document.addEventListener('ForteKycSuccess', (e) => {
  console.log('KYC verified', e.detail);
});
document.addEventListener('ForteKycFailure', (e) => {
  console.log('KYC rejected', e.detail);
});
document.addEventListener('ForteKycInProgress', (e) => {
  console.log('KYC still in progress', e.detail);
});
document.addEventListener('FortePaymentsWidgetClosed', (e) => {
  console.log('Widget closed', e.detail);
});
```

---

## Security

- Never put `client_secret` (or other server-only credentials) in frontend bundles, public repos, or client-side environment variables that are exposed to the browser.
- Call Forte only from your backend or existing secure API, using responses to initialize the widget.
- Use **Subresource Integrity** from the manifest when loading the widget script so tampering with the CDN file fails closed in the browser.
- Rotate credentials if they are ever exposed.

---

## What to get from Forte

This README is self-contained. For details that change by tenant or release, use materials **your Forte contact or documentation** provides:

- **API base URL**, credentials, and the **auth** mechanism for server-to-server calls (OAuth2 client credentials vs other login/token flows).
- **Widget CDN base URL** (origin only, no path) to combine with `file_name` from `**GET /payments/v1/widget/manifest`**.
- **Manifest API** — response shape for `file_name` and `integrity.digest` (SRI), and any **404 / fallback** behavior for lower environments.
- **OpenAPI / request–response schemas** for `compliance/v2/kyc`, `payments/v1/widget/manifest`, and related endpoints.
- **SIWE** field requirements and allowed `blockchain` / chain name values for your OCC integration.

---

## Roadmap

- **`examples/`** — **`server/`** Express BFF (`/api/kyc/occ/start`, `/api/widget/manifest`) and **`web/index.html`** manifest + SIWE flow. Copy `server/.env.local.example` to `server/.env.local`, then run `pnpm install` and `pnpm start` inside **`examples/server/`**.
- **`examples/react/`** — Vite + React + TypeScript: same flow as `web/` (`pnpm install`, copy `.env.example` → `.env`, `pnpm dev`). Proxies `/api` to `http://localhost:3001` — run **`examples/server`** first.
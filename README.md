# Forte Pay widget — OCC KYC / preclaim integration

This document describes how to integrate the Forte Pay web widget for **OCC KYC (on-chain compliance)**, the same class of flow as a **preclaim** experience: the user signs with a wallet (SIWE), your **backend** obtains widget initialization data from Forte, and the browser calls `initFortePaymentsWidget` with that payload.

**Client credentials and Forte API calls belong on a backend** you control (for example a small **Express** server). The browser only loads the widget script and calls **your** server; it never holds `client_secret`.

**BFF** (backend for frontend) is a dedicated API your web app talks to, which then calls Forte using server-side secrets. This doc mostly says **“your backend”** to avoid unexplained abbreviations.

End-to-end, your backend exposes a route such as `POST /api/kyc/occ/start` that proxies to Forte `POST /compliance/v2/kyc` with `action.type: 'OCC_RULES_ENGINE'` and SIWE on the customer wallet—the same Forte API used to start the KYC widget in OCC preclaim-style integrations.

Everything here is **documentation and copy-paste snippets** only. Runnable sample projects are not included yet.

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

---

## Web (HTML) — OCC KYC

1. Load the widget bundle from the **widget script URL Forte gives you** for your environment (production or sandbox CDN).
2. Connect the user’s wallet and produce a **SIWE** (Sign-In with Ethereum) message + signature using your preferred Ethereum libraries (for example the [siwe](https://www.npmjs.com/package/siwe) package and a browser wallet provider).
3. `POST` `{ address, message, signature, chainName }` to `/api/kyc/occ/start` on your backend (same origin or an absolute base URL such as `https://api.yoursite.com`).
4. Pass the **Forte response `data`** to `window.initFortePaymentsWidget({ containerId, data })` once the widget script has loaded (by the time the user clicks a button, `initFortePaymentsWidget` is usually already on `window`).

```html
<head>
  <script
    src="https://payments.prod.lemmax.com/forte-payments-widget.js"
    type="module"
    crossOrigin="anonymous"
    defer="true"
    async="true"
  />
</head>
<div id="forte-payments-widget"></div>
<button type="button" id="start-kyc">Start KYC</button>
<script type="module">
  const backendBaseUrl = 'YOUR_API_URL';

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

Below is a minimal **Vite + React + TypeScript** shape: load the widget script once, expose `initFortePaymentsWidget` on `window`, call your backend `POST /api/kyc/occ/start`, then open the widget. Replace SIWE plumbing with your wallet stack (`viem`, `ethers`, `wagmi`, etc.).

### `index.html`

Add the widget script and a root node for React:

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>OCC KYC</title>
    <script
      src="https://payments.prod.lemmax.com/forte-payments-widget.js"
      type="module"
      crossorigin="anonymous"
      defer
    />
  </head>
</html>
```

### `src/App.tsx`

```tsx
import { useCallback, useState } from 'react';

const WIDGET_CONTAINER_ID = 'forte-payments-widget';

type SiwePayload = {
  address: string;
  preparedMessage: string;
  signature: string;
  chainName: string;
};

export default function App() {
  const backendBaseUrl = import.meta.env.VITE_BACKEND_URL ?? '';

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
    } catch (e) {
      // handle errors
    }
  }, [startKyc]);

  return (
    <div>
      <h1>OCC KYC</h1>
      <div id={WIDGET_CONTAINER_ID} />
      <button type="button" onClick={onStartKycClick}>
        Render Fortepay Widget
      </button>
    </div>
  );
}

/** Implement with your wallet + SIWE library (e.g. siwe + browser provider). */
async function buildSiweWithYourWallet(): Promise<SiwePayload> {
  throw new Error('Implement buildSiweWithYourWallet');
}
```

Optional: register KYC listeners on `document` in `App` inside `useEffect` (see **Widget lifecycle and custom events** below).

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
- Rotate credentials if they are ever exposed.

---

## What to get from Forte

This README is self-contained. For details that change by tenant or release, use materials **your Forte contact or documentation** provides:

- **API base URL**, credentials, and the **auth** mechanism for server-to-server calls (OAuth2 client credentials vs other login/token flows).
- **Widget script URL** (CDN) for each environment.
- **OpenAPI / request–response schemas** for `compliance/v2/kyc` and related compliance endpoints.
- **SIWE** field requirements and allowed `blockchain` / chain name values for your OCC integration.

---

## Roadmap

Runnable sample projects may be added in a future update. This repository currently documents the OCC KYC / preclaim integration pattern only.
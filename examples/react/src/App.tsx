import { useCallback, useEffect, useState } from 'react';
import { buildSiweWithWallet } from './siwe';

const WIDGET_CONTAINER_ID = 'forte-payments-widget';

export default function App() {
  const backendBaseUrl = import.meta.env.VITE_BACKEND_URL ?? '';
  const widgetCdnBase = (import.meta.env.VITE_WIDGET_CDN_BASE ?? '').replace(/\/$/, '');
  const siweDomain = import.meta.env.VITE_SIWE_DOMAIN ?? 'demo.lemmax.com';
  const siweUri = import.meta.env.VITE_SIWE_URI ?? 'https://demo.lemmax.com';

  const [status, setStatus] = useState('Loading widget script…');
  const [widgetScriptReady, setWidgetScriptReady] = useState(false);
  const [manifestError, setManifestError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadWidgetScript() {
      if (!widgetCdnBase) {
        throw new Error('Set VITE_WIDGET_CDN_BASE in .env (widget CDN origin, no trailing slash)');
      }
      const r = await fetch(`${backendBaseUrl}/api/widget/manifest`, {
        method: 'GET',
        credentials: 'same-origin',
      });
      const json = await r.json();
      const fileName = json?.data?.file_name as string | undefined;
      const digest = json?.data?.integrity?.digest as string | undefined;
      if (!fileName) {
        throw new Error('Manifest did not return data.file_name');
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
      if (!cancelled) {
        setWidgetScriptReady(true);
        setStatus('Widget script loaded. Connect wallet + SIWE, then use Start KYC.');
      }
    }

    loadWidgetScript().catch((e) => {
      if (!cancelled) {
        const msg = e instanceof Error ? e.message : String(e);
        setManifestError(msg);
        setStatus(msg);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [backendBaseUrl, widgetCdnBase]);

  useEffect(() => {
    const onSuccess = (e: Event) => console.log('KYC verified', (e as CustomEvent).detail);
    const onFailure = (e: Event) => console.log('KYC rejected', (e as CustomEvent).detail);
    const onProgress = (e: Event) => console.log('KYC still in progress', (e as CustomEvent).detail);
    const onClosed = (e: Event) => console.log('Widget closed', (e as CustomEvent).detail);
    document.addEventListener('ForteKycSuccess', onSuccess);
    document.addEventListener('ForteKycFailure', onFailure);
    document.addEventListener('ForteKycInProgress', onProgress);
    document.addEventListener('FortePaymentsWidgetClosed', onClosed);
    return () => {
      document.removeEventListener('ForteKycSuccess', onSuccess);
      document.removeEventListener('ForteKycFailure', onFailure);
      document.removeEventListener('ForteKycInProgress', onProgress);
      document.removeEventListener('FortePaymentsWidgetClosed', onClosed);
    };
  }, []);

  const startKyc = useCallback(
    async (siwe: { address: string; message: string; signature: string; chainName: string }) => {
      const res = await fetch(`${backendBaseUrl}/api/kyc/occ/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address: siwe.address,
          message: siwe.message,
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
        false,
      );
    },
    [backendBaseUrl],
  );

  const onStartKycClick = useCallback(async () => {
    try {
      setStatus('Connect wallet and sign SIWE…');
      const siwe = await buildSiweWithWallet(siweDomain, siweUri);
      setStatus('Starting KYC…');
      await startKyc(siwe);
      setStatus('KYC widget initialized.');
    } catch (err) {
      console.error(err);
      setStatus(err instanceof Error ? err.message : String(err));
    }
  }, [siweDomain, siweUri, startKyc]);

  const disabled = !widgetScriptReady || !!manifestError;

  return (
    <div>
      <h1>OCC KYC</h1>
      <p className="status">{status}</p>
      {manifestError ? (
        <p role="alert" className="hint">
          {manifestError}
        </p>
      ) : null}
      <div id={WIDGET_CONTAINER_ID} />
      <p>
        <button type="button" disabled={disabled} onClick={onStartKycClick}>
          {manifestError ? 'Start KYC' : widgetScriptReady ? 'Start KYC' : 'Loading widget…'}
        </button>
      </p>
      <p className="hint">
        Same flow as <code>examples/web/index.html</code>: manifest + SIWE + <code>/api/kyc/occ/start</code>.
        Run <code>examples/server</code> on port 3001 so Vite can proxy <code>/api</code>.
      </p>
    </div>
  );
}

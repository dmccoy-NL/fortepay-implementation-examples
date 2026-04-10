/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BACKEND_URL: string;
  readonly VITE_WIDGET_CDN_BASE: string;
  readonly VITE_SIWE_DOMAIN: string;
  readonly VITE_SIWE_URI: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  /** Injected wallet (e.g. MetaMask). */
  ethereum?: import('ethers').Eip1193Provider;
  initFortePaymentsWidget: (
    args: { containerId: string; data: unknown },
    second: boolean | string
  ) => void;
}

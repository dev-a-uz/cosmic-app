/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the deployed API. Empty in development (Vite proxies /api). */
  readonly VITE_API_BASE_URL?: string;
}

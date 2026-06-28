/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Absolute backend origin used in deployed builds; empty in local dev. */
  readonly VITE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

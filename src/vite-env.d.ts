/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_REPLICATE_API_TOKEN?: string;
  readonly VITE_FORCE_PROD?: string;
  readonly VITE_GITHUB_TOKEN?: string;
  /** Set to 'true' only for the GitHub Pages build. Read it through src/utils/hosted.ts. */
  readonly VITE_HOSTED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare const __APP_VERSION__: string;

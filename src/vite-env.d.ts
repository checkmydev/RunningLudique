/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Jeton Cesium ion intégré à la construction (secret GitHub), facultatif. */
  readonly VITE_CESIUM_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/// <reference types="@solidjs/start/env" />

interface ImportMetaEnv {
  /** Public origin of the deployed site, without a trailing slash. Used for canonicals and the sitemap. */
  readonly VITE_SITE_URL?: string;
}

interface Navigator {
  /** Global Privacy Control signal, where the browser supports it. */
  readonly globalPrivacyControl?: boolean;
}

declare namespace App {
  interface RequestEventLocals {
    /** Set by src/middleware.ts on page requests. */
    boot?: import("./lib/boot").Boot;
  }
}

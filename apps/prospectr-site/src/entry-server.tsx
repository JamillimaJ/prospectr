// @refresh reload
import { createHandler, StartServer } from "@solidjs/start/server";
import { BOOT_ELEMENT_ID, getBoot, serializeBoot } from "~/lib/boot";
import { CONSENT_PREPAINT_SCRIPT } from "~/lib/consent";
import { defaultLocale } from "~/content/locales";

export default createHandler(() => (
  <StartServer
    document={({ assets, children, scripts }) => (
      <html lang={defaultLocale.lang}>
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="theme-color" content="#fbfaf7" />
          <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
          {/* Regime, experiment variants and live statistics, decided by the middleware for this request. */}
          <script id={BOOT_ELEMENT_ID} type="application/json" innerHTML={serializeBoot(getBoot())} />
          {/* The consent banner is part of the server render. Hide it before the first paint for a
              browser that has already answered, and for one without scripts, where it could not be used. */}
          <script innerHTML={CONSENT_PREPAINT_SCRIPT} />
          <noscript>
            <style innerHTML="#consent-banner{display:none}" />
          </noscript>
          {assets}
        </head>
        <body>
          <div id="app">{children}</div>
          {scripts}
        </body>
      </html>
    )}
  />
));

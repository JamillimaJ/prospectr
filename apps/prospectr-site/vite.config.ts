import { defineConfig } from "vite";
import { nitro } from "nitro/vite";
import { solidStart } from "@solidjs/start/config";
import tailwindcss from "@tailwindcss/vite";

// The API is always reached same-origin under /api. In development Vite proxies it;
// in the production build the Nitro server does, so the browser never needs CORS.
const apiOrigin = process.env.PROSPECTR_API_ORIGIN ?? "http://127.0.0.1:8010";

export default defineConfig({
  server: {
    port: 5175,
    strictPort: true,
    proxy: {
      "/api": { target: apiOrigin, changeOrigin: false, xfwd: true },
    },
  },
  plugins: [
    // The dev toolbar is off because it floats over the bottom-left corner, where it
    // covers the consent banner's buttons on a phone-sized viewport.
    // The middleware answers stored redirects and decides the consent regime and
    // experiment variants before a page renders.
    solidStart({ ssr: true, devOverlay: false, middleware: "./src/middleware.ts" }),
    tailwindcss(),
    nitro({
      routeRules: {
        "/api/**": { proxy: `${apiOrigin}/api/**` },
      },
    }),
  ],
});

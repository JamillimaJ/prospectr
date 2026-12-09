import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

const API = process.env.PROSPECTR_API ?? "http://127.0.0.1:8010";

export default defineConfig({
  plugins: [solid(), tailwindcss()],
  server: {
    // WebAuthn is bound to http://localhost:5174, so the port must not drift.
    host: "localhost",
    port: 5174,
    strictPort: true,
    proxy: { "/api": { target: API, changeOrigin: false } },
  },
  preview: { host: "localhost", port: 5174, strictPort: true, proxy: { "/api": { target: API } } },
  build: { target: "es2022", sourcemap: true },
});

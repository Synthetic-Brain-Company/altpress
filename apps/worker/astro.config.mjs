import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

export default defineConfig({
  output: "server",
  // Workers AI has no local copy, so the dev server would ask for a Cloudflare login. The browser
  // tests run without one and run no agents (D-144).
  adapter: cloudflare({ remoteBindings: process.env.ALTPRESS_E2E !== "1" }),
  integrations: [react()],
  vite: { plugins: [tailwindcss()] },
  // Sign-in sessions belong to Better Auth. Astro sessions (and their KV binding) are not used.
  session: false,
  // The toolbar adds scripts to every page in dev, which the strict content policy blocks. The
  // browser tests would report those as problems of ours.
  devToolbar: { enabled: false },
});

import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

export default defineConfig({
  output: "server",
  adapter: cloudflare(),
  integrations: [react()],
  vite: { plugins: [tailwindcss()] },
  // Sign-in sessions belong to Better Auth. Astro sessions (and their KV binding) are not used.
  session: false,
  // The toolbar adds scripts to every page in dev, which the strict content policy blocks. The
  // browser tests would report those as problems of ours.
  devToolbar: { enabled: false },
});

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
});

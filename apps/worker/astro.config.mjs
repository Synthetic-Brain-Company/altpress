import cloudflare from "@astrojs/cloudflare";
import { defineConfig } from "astro/config";

export default defineConfig({
  output: "server",
  adapter: cloudflare(),
  // Sign-in sessions belong to Better Auth. Astro sessions (and their KV binding) are not used.
  session: false,
});

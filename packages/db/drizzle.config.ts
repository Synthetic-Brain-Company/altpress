import { defineConfig } from "drizzle-kit";

// drizzle-kit writes the SQL migration files. Run `pnpm db:generate`, then read the SQL.
// Never use `drizzle-kit push`. Migrations must be additive (docs/DEPLOYMENT.md).
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/schema.ts",
  out: "./migrations",
});

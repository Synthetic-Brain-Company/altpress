import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  like,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm";
export * from "./schema";

/** A typed database handle for one request. Make a new one from the `DB` binding each time. */
export function createDb(d1: D1Database) {
  return drizzle(d1, { schema });
}

export type Db = ReturnType<typeof createDb>;

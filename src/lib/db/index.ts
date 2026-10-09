import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;

if (!connectionString && process.env.NODE_ENV === "production") {
  throw new Error("DATABASE_URL is not set");
}

const globalForDb = globalThis as unknown as {
  postgres?: ReturnType<typeof postgres>;
};

const client =
  globalForDb.postgres ??
  postgres(connectionString || "postgres://localhost:5432/syncopals", {
    prepare: false,
    // One connection per process; Neon pooler handles multiplexing.
    max: 1,
  });

globalForDb.postgres = client;

export const db = drizzle(client, { schema });

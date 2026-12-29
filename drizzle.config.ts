import "dotenv/config";
import { defineConfig } from "drizzle-kit";

function getDrizzleUrl(): string {
  const raw = process.env.DIRECT_URL || process.env.DATABASE_URL || "";
  if (!raw) return "";
  try {
    const u = new URL(raw);
    u.searchParams.delete("pgbouncer");
    // Supabase Transaction Pooler (6543) hangs drizzle-kit introspection; use Session Pooler (5432)
    if (u.hostname.includes("pooler.supabase.com") && u.port === "6543") {
      u.port = "5432";
    }
    const isLocal =
      u.hostname === "localhost" || u.hostname === "127.0.0.1";
    if (!isLocal) {
      u.searchParams.set("uselibpqcompat", "true");
      u.searchParams.set("sslmode", "require");
    }
    return u.toString();
  } catch {
    return raw;
  }
}

export default defineConfig({
  out: "./drizzle",
  schema: "./src/db/schema.ts",
  dialect: "postgresql",
  dbCredentials: {
    url: getDrizzleUrl(),
  },
});

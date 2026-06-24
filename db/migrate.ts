/**
 * Migration runner for split-with-claim.
 * Executes all .sql files in db/migrations/ against the Neon database.
 *
 * Usage: npm run db:migrate
 */
import { neon } from "@neondatabase/serverless";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(__dirname, "migrations");

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL is not set. Add it to .env");
    process.exit(1);
  }

  const sql = neon(databaseUrl);

  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  if (files.length === 0) {
    console.log("No migration files found.");
    return;
  }

  for (const file of files) {
    const filePath = join(migrationsDir, file);
    const content = readFileSync(filePath, "utf-8");
    console.log(`▶ Running ${file}…`);
    // Neon's HTTP driver doesn't support multi-statement prepared queries,
    // so split the script into individual statements and run each separately.
    // Strip SQL line comments first so they don't attach to statements.
    const statements = content
      .replace(/^\s*--.*$/gm, "")
      .split(";")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    for (const stmt of statements) {
      await sql.query(stmt, []);
    }
    console.log(`✓ ${file} applied`);
  }

  console.log("\nAll migrations applied successfully.");
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});

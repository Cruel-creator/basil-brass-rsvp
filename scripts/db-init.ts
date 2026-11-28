// Creates the tables. Safe to run more than once. Usage: DATABASE_URL=... npm run db:init
import postgres from "postgres";
import { SCHEMA_SQL } from "../src/lib/store-postgres";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL first.");
  process.exit(1);
}
const sql = postgres(url, { prepare: false, onnotice: () => {} });
await sql.unsafe(SCHEMA_SQL);
console.log("Schema ready.");
await sql.end();

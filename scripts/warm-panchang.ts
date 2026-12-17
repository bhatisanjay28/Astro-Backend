import { warmPanchangCache } from "../src/cron";

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
const result = await warmPanchangCache({ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY });
console.log(
  `Panchang warm: ${result.status}, ${result.warmed}/${result.cities_total} cities, prune ${result.pruned_ok ? "ok" : "failed"}, ${result.duration_ms}ms`,
);
if (result.status !== "success") process.exitCode = 1;

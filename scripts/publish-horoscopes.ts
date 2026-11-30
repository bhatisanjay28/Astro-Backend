import { generateHoroscopes } from "../src/horoscope/generate";

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error("Horoscope publishing requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
}

const result = await generateHoroscopes({ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY });
console.log(
  `Horoscope generation: ${result.status}, ${result.published} rows, ${result.violations.length} violations, ${result.durationMs}ms`,
);
if (result.status !== "success") process.exitCode = 1;

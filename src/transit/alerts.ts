import { supabaseCreds } from "../lib/supabase";
import { upsertAlert } from "./repository";

export async function raiseAlert(
  env: any,
  kind: string,
  severity: string,
  year: number | null,
  message: string,
  detail: any = {},
): Promise<void> {
  try {
    await upsertAlert(env, { kind, severity, year, message, detail });
  } catch {}
  const creds = supabaseCreds(env);
  if (!creds) return;
  if (env?.SEND_EMAIL && env?.ALERT_EMAIL_TO) {
    try {
      await env.SEND_EMAIL.send({
        from: "alerts@vyotish.com",
        to: env.ALERT_EMAIL_TO,
        subject: `[Vyotish] transit ${kind}`,
        text: `${message}\n\nyear: ${year ?? "n/a"}`,
      });
    } catch {}
  }
}

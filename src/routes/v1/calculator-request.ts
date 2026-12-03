import type { Context, Hono } from "hono";
import type { AppEnv } from "../../env";

export type CalculatorParam = (key: string) => string | undefined;

export function calculatorLang(param: CalculatorParam): "hi" | "en" {
  return param("lang") === "hi" ? "hi" : "en";
}

/** Browser clients send JSON; GET remains available for existing API callers. */
export function registerCalculator(
  router: Hono<AppEnv>,
  path: string,
  calculate: (c: Context<AppEnv>, param: CalculatorParam) => Response,
) {
  router.on(["GET", "POST"], path, async (c) => {
    c.header("Cache-Control", "no-store");
    if (c.req.method === "GET") {
      return calculate(c, (key) => c.req.query(key));
    }

    const invalidBody = () =>
      c.json(
        {
          error: {
            code: "validation_error",
            message: "Body must be a JSON object of calculator fields",
          },
        },
        400,
      );
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return invalidBody();
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return invalidBody();
    const fields = body as Record<string, unknown>;
    if (
      Object.values(fields).some((value) => typeof value !== "string" && !Number.isFinite(value))
    ) {
      return invalidBody();
    }
    return calculate(c, (key) => (Object.hasOwn(fields, key) ? String(fields[key]) : undefined));
  });
}

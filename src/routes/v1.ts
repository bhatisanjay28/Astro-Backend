import { Hono } from "hono";
import type { AppEnv } from "../env";

export const v1Route = new Hono<AppEnv>().get("/", (c) => c.json({ data: { version: "v1" } }));

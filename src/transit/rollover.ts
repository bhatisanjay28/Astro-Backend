import { resolveCurrentEdition as resolveFromRepo } from "./repository";
import { currentEditionYear } from "./time";

export interface RolloverResolution {
  year: number;
  isFallback: boolean;
  publishedYears: number[];
  archive: boolean;
}

export async function resolveCurrentEdition(
  env: any,
  now: Date = new Date(),
): Promise<RolloverResolution> {
  const target = currentEditionYear(now);
  const resolved = await resolveFromRepo(env);
  const archive = resolved.year < target;
  return {
    year: resolved.year,
    isFallback: resolved.isFallback || archive,
    publishedYears: resolved.publishedYears,
    archive,
  };
}

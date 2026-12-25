export interface ComposeInput {
  year: number;
  lang: "en" | "hi";
  events: any[];
  copy?: Record<string, unknown>;
  isFallback?: boolean;
  isArchive?: boolean;
}

export function composeYearPayload(input: ComposeInput): Record<string, unknown> {
  return {
    year: input.year,
    lang: input.lang,
    edition: {
      year: input.year,
      is_fallback: !!input.isFallback,
      archive: !!input.isArchive,
    },
    events: input.events.map((e) => ({
      id: e.id,
      kind: e.kind,
      planet: e.planet,
      start_utc: e.start_utc,
      end_utc: e.end_utc ?? null,
      public_payload: e.public_payload ?? {},
    })),
    sections: {},
    copy: input.copy ?? {},
    meta: {
      canonical: `/gochar/${input.year}/`,
    },
  };
}

export function composePlanetPayload(
  year: number,
  lang: "en" | "hi",
  planet: string,
  events: any[],
): Record<string, unknown> {
  return {
    year,
    lang,
    planet,
    events: events.filter((e) => e.planet === planet),
  };
}

export function composeMoonSignPayload(
  year: number,
  lang: "en" | "hi",
  sign: string,
  events: any[],
): Record<string, unknown> {
  return { year, lang, sign, events };
}

export function composeEclipsesPayload(
  year: number,
  lang: "en" | "hi",
  events: any[],
): Record<string, unknown> {
  return { year, lang, events: events.filter((e) => e.kind === "eclipse") };
}

export function composeSadeSatiPayload(year: number, lang: "en" | "hi"): Record<string, unknown> {
  return { year, lang, sections: {} };
}

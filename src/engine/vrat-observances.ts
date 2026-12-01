import { moonRiseSet } from "./bodies";
import { shiftCivilDate } from "./civil-date";
import {
  type PanchangLocation,
  panchangTithiWindows,
  VedicDayUnavailable,
  vedicDay,
} from "./panchang";

const RULES = [
  "smarta_ekadashi",
  "pradosha",
  "sankashti_chaturthi",
  "purnima_upavasa",
  "darsha_amavasya",
] as const;
export type VratRuleKind = (typeof RULES)[number];

export function isVratRuleKind(value: unknown): value is VratRuleKind {
  return RULES.some((kind) => kind === value);
}

function readDay(date: string, location: PanchangLocation) {
  try {
    const { sunrise, sunset, nextSunrise } = vedicDay(date, location);
    return {
      date,
      sunrise: sunrise.getTime(),
      sunset: sunset.getTime(),
      nextSunrise: nextSunrise.getTime(),
      windows: panchangTithiWindows(sunrise, nextSunrise).map((window) => ({
        index: window.index,
        start: Date.parse(window.start),
        end: Date.parse(window.end),
      })),
    };
  } catch (error) {
    if (error instanceof VedicDayUnavailable) return null;
    throw error;
  }
}

type Day = NonNullable<ReturnType<typeof readDay>>;
type Window = Day["windows"][number];
const includes = ({ start, end }: Window, instant: number) => start <= instant && instant < end;

/** Evaluate catalog rules together, sharing the sunrise and tithi work per date. */
export function createVratObserver(date: string, location: PanchangLocation) {
  const days = new Map<string, Day | null>();
  const dayAt = (offset: number) => {
    const key = shiftCivilDate(date, offset);
    if (!days.has(key)) days.set(key, readDay(key, location));
    return days.get(key);
  };
  const today = dayAt(0);

  const choose = (
    indexes: number[],
    score: (day: Day, window: Window, offset: number) => number,
    fallback: "earlier" | "later" | "none",
    preferLaterOnTie = false,
  ) => {
    if (!today?.windows.some((window) => indexes.includes(window.index))) return false;
    const candidates = [-2, -1, 0, 1, 2].flatMap((offset) => {
      const day = dayAt(offset);
      const window = day?.windows.find((value) => indexes.includes(value.index));
      return day && window ? [{ offset, score: score(day, window, offset) }] : [];
    });
    const best = candidates.reduce<(typeof candidates)[number] | undefined>(
      (selected, candidate) =>
        candidate.score > 0 &&
        (!selected ||
          candidate.score > selected.score ||
          (preferLaterOnTie && candidate.score === selected.score))
          ? candidate
          : selected,
      undefined,
    );
    const otherwise =
      fallback === "earlier" ? candidates[0] : fallback === "later" ? candidates.at(-1) : undefined;
    return (best ?? otherwise)?.offset === 0;
  };

  const observes = (kind: VratRuleKind): boolean => {
    if (!today) return false;
    switch (kind) {
      case "smarta_ekadashi":
        // If Dwadashi is skipped at sunrise, householders use the earlier
        // date so the fast can be broken during Dwadashi.
        // https://www.advaita-vedanta.org/archives/advaita-l/2010-March/023899.html
        return choose(
          [11, 26],
          (day, window, offset) => {
            const tomorrow = dayAt(offset + 1)?.windows[0]?.index;
            const following = dayAt(offset + 2)?.windows[0]?.index;
            if (tomorrow === window.index && following === window.index + 2) return 3;
            if (!includes(window, day.sunrise)) return 0;
            return tomorrow === window.index + 1 ? 2 : 1;
          },
          "earlier",
          true,
        );
      case "pradosha":
        return choose(
          [13, 28],
          (day, window) => {
            const duskEnd = day.sunset + (day.nextSunrise - day.sunset) / 5;
            return Math.min(window.end, duskEnd) - Math.max(window.start, day.sunset);
          },
          "later",
        );
      case "sankashti_chaturthi":
        return choose(
          [19],
          (day, window) => {
            const moonrise = moonRiseSet(
              new Date(day.sunrise),
              location.latitude,
              location.longitude,
            ).rise;
            return Number(!!moonrise && includes(window, moonrise.getTime()));
          },
          "later",
        );
      case "purnima_upavasa":
        return choose(
          [15],
          (day, window) => {
            const middayEnd = day.sunrise + ((day.sunset - day.sunrise) * 3) / 5;
            return Number(includes(window, middayEnd));
          },
          "later",
        );
      case "darsha_amavasya":
        return choose(
          [30],
          (day, window) => {
            const fifth = (day.sunset - day.sunrise) / 5;
            const start = day.sunrise + 3 * fifth;
            return Math.min(window.end, start + fifth) - Math.max(window.start, start);
          },
          "later",
          true,
        );
    }
  };
  return { available: today !== null, observes };
}

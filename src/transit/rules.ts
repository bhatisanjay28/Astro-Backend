import type { PlanetName } from "../engine/kundli";
import { sadeSati as engineSadeSati } from "../engine/transits";
import {
  FAVORABLE_HOUSES,
  houseFromSign,
  SATURN_HOUSE_PHASE,
  VEDHA_PAIRS,
  vedhaObstructor,
} from "../horoscope/rules";

export type QualityLabel = "Supportive" | "Neutral" | "Challenging";
export const PUBLIC_QUALITY_LABELS: QualityLabel[] = ["Supportive", "Neutral", "Challenging"];

function name(value: string): PlanetName {
  return (value.charAt(0).toUpperCase() + value.slice(1).toLowerCase()) as PlanetName;
}

export function houseFromMoon(planetSignIndex: number, moonSignIndex: number): number {
  return houseFromSign(planetSignIndex, moonSignIndex);
}

export function qualityLabel(planet: string, house: number, blocked = false): QualityLabel {
  if (!FAVORABLE_HOUSES[name(planet)]?.includes(house)) return "Challenging";
  return blocked ? "Neutral" : "Supportive";
}

export function vedhaHouse(planet: string, favorableHouse: number): number | undefined {
  return VEDHA_PAIRS[name(planet)]?.[favorableHouse];
}

export function isVedhaBlocked(
  planet: string,
  house: number,
  transitingPlanetHouses: Record<string, number>,
): boolean {
  const positions = new Map<PlanetName, number>(
    Object.entries(transitingPlanetHouses).map(([p, h]) => [name(p), h]),
  );
  return vedhaObstructor(name(planet), house, positions) !== null;
}

export { engineSadeSati, SATURN_HOUSE_PHASE };

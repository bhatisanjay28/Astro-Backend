import { sadeSati as engineSadeSati } from "../engine/transits";
import { FAVORABLE_HOUSES, SATURN_HOUSE_PHASE, VEDHA_PAIRS } from "../horoscope/rules";

export type QualityLabel = "Supportive" | "Neutral" | "Challenging";

export const PUBLIC_QUALITY_LABELS: QualityLabel[] = ["Supportive", "Neutral", "Challenging"];

export function houseFromMoon(planetSignIndex: number, moonSignIndex: number): number {
  let h = planetSignIndex - moonSignIndex + 1;
  if (h <= 0) h += 12;
  return h;
}

export function qualityLabel(
  planet: string,
  houseFromMoon: number,
  vedhaBlocked = false,
): QualityLabel {
  const p = planet.charAt(0).toUpperCase() + planet.slice(1);
  const fav = (FAVORABLE_HOUSES as Record<string, number[]>)[p] ?? [];
  if (!fav.includes(houseFromMoon)) return "Neutral";
  if (vedhaBlocked) return "Neutral";
  return "Supportive";
}

export function vedhaHouse(planet: string, favourableHouse: number): number | undefined {
  const p = planet.charAt(0).toUpperCase() + planet.slice(1);
  return (VEDHA_PAIRS as Record<string, Record<number, number>>)[p]?.[favourableHouse];
}

export function isVedhaBlocked(
  planet: string,
  houseFromMoon: number,
  transitingPlanetHouses: Record<string, number>,
): boolean {
  const vedha = vedhaHouse(planet, houseFromMoon);
  if (vedha === undefined) return false;
  const p = planet.charAt(0).toUpperCase() + planet.slice(1);
  const exempt =
    (planet === "sun" &&
      Object.keys(transitingPlanetHouses).some((k) => k.toLowerCase() === "saturn")) ||
    (planet === "moon" &&
      Object.keys(transitingPlanetHouses).some((k) => k.toLowerCase() === "mercury"));
  // exemption pairs are planet-pair specific, not house specific
  for (const [obstructor, house] of Object.entries(transitingPlanetHouses)) {
    if (house !== vedha) continue;
    const obPlanet = obstructor.charAt(0).toUpperCase() + obstructor.slice(1);
    if (p === "Sun" && obPlanet === "Saturn") return false;
    if (p === "Moon" && obPlanet === "Mercury") return false;
    return true;
  }
  return false;
}

export { engineSadeSati, SATURN_HOUSE_PHASE };

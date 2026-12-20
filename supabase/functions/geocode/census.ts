// US Census Bureau one-line address geocoder. Free, no key, United States only.
// https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html

export const CENSUS_GEOCODER_URL = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress";
export const CENSUS_BENCHMARK = "Public_AR_Current";

/** How many matches the desk shows. The old Nominatim call used the same cap. */
export const MAX_HITS = 5;

export type GeocodeHit = { lat: number; lng: number; label: string };

type CensusMatch = {
  matchedAddress?: unknown;
  coordinates?: { x?: unknown; y?: unknown };
};

/** Census `x` is longitude and `y` is latitude. Bad rows are dropped. */
export function hitsFromCensus(body: unknown): GeocodeHit[] {
  const matches = (body as { result?: { addressMatches?: unknown } } | null)?.result?.addressMatches;
  if (!Array.isArray(matches)) return [];
  const hits: GeocodeHit[] = [];
  for (const row of matches) {
    if (hits.length >= MAX_HITS) break;
    const match = row as CensusMatch;
    const lng = Number(match.coordinates?.x);
    const lat = Number(match.coordinates?.y);
    const label = typeof match.matchedAddress === "string" ? match.matchedAddress.trim() : "";
    if (!label || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue;
    hits.push({ lat, lng, label });
  }
  return hits;
}

export function censusUrl(address: string): string {
  const url = new URL(CENSUS_GEOCODER_URL);
  url.searchParams.set("address", address);
  url.searchParams.set("benchmark", CENSUS_BENCHMARK);
  url.searchParams.set("format", "json");
  return url.toString();
}

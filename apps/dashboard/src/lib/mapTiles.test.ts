import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DEFAULT_MAP_TILE_URL, mapTileLayer } from "./mapTiles";

const here = dirname(fileURLToPath(import.meta.url));

describe("map tiles", () => {
  it("defaults to CARTO Voyager when the env vars are unset", () => {
    const layer = mapTileLayer();
    expect(DEFAULT_MAP_TILE_URL).toBe("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png");
    expect(layer.url).toBe(DEFAULT_MAP_TILE_URL);
    expect(layer.url).not.toContain("tile.openstreetmap.org");
    expect(layer.attribution).toContain("OpenStreetMap");
    expect(layer.attribution).toContain("CARTO");
  });

  it("does not call Nominatim or the public OSM tile servers", () => {
    const lot = readFileSync(join(here, "../components/LotMap.tsx"), "utf8");
    const lesson = readFileSync(join(here, "../components/LessonMap.tsx"), "utf8");
    const combined = `${lot}\n${lesson}`;
    expect(combined).not.toMatch(/nominatim|tile\.openstreetmap\.org/i);
    expect(combined).toContain("mapTileLayer");
    expect(lot).toContain("geocodeAddress");
  });
});

import { describe, expect, it } from "vitest";
import { DEFAULT_MAP_TILE_URL, mapTileLayer } from "./mapTiles";

describe("map tiles", () => {
  it("defaults to CARTO Voyager and never the public OSM tile host", () => {
    expect(DEFAULT_MAP_TILE_URL).toBe("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png");
    const layer = mapTileLayer();
    expect(layer.url).toBe(DEFAULT_MAP_TILE_URL);
    expect(layer.url).not.toContain("tile.openstreetmap.org");
    expect(layer.attribution.toLowerCase()).toContain("carto");
  });
});

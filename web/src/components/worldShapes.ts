import { geoArea, geoEqualEarth, geoPath } from "d3-geo";
import type { Feature, Geometry, Polygon } from "geojson";
import codes from "i18n-iso-countries/codes.json";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import world from "world-atlas/countries-110m.json";

// The world's outlines (world-atlas, 110m) projected once, for the maps:
// Stats' and the profile's. Only imported from lazily loaded components,
// so the outlines and d3 stay out of the main bundle.

export const regionName = (() => {
    const names = new Intl.DisplayNames(["fr"], { type: "region" });
    return (alpha2: string) => {
        try {
            return names.of(alpha2) ?? alpha2;
        } catch {
            return alpha2;
        }
    };
})();

const numericOf = new Map(
    (codes as ReadonlyArray<ReadonlyArray<string>>).map(
        ([alpha2, , numeric]) => [alpha2 as string, numeric as string],
    ),
);
// A country's key among the shapes: Kosovo has no ISO numeric code, so
// it's matched by name.
export const mapKeyOf = (alpha2: string) =>
    alpha2 === "XK" ? "name:Kosovo" : (numericOf.get(alpha2) ?? "");

export const WIDTH = 960;
export const HEIGHT = 470;
// Places too small for the 110m outlines, where a bubble still has to go
// (lon, lat).
const TINY: Readonly<Record<string, readonly [number, number]>> = {
    HK: [114.17, 22.32],
    MO: [113.54, 22.19],
    SG: [103.82, 1.35],
    MT: [14.4, 35.9],
    LU: [6.13, 49.61],
    MC: [7.42, 43.74],
    LI: [9.55, 47.16],
    AD: [1.52, 42.51],
    SM: [12.46, 43.94],
    BH: [50.56, 26.07],
};

const projected = (() => {
    const topo = world as unknown as Topology<{
        countries: GeometryCollection<{ name: string }>;
    }>;
    const all = feature(topo, topo.objects.countries).features.filter(
        (f) => f.id !== "010", // Antarctica: room, no cinema
    ) as Array<Feature<Geometry, { name: string }>>;
    const projection = geoEqualEarth().fitExtent(
        [
            [6, 6],
            [WIDTH - 6, HEIGHT - 6],
        ],
        { type: "FeatureCollection", features: all },
    );
    const path = geoPath(projection);
    return { all, path, projection };
})();

export const shapes = (() => {
    const { all, path } = projected;
    // Where a country sits: the middle of its largest piece of land --
    // France's whole outline would put it in the Atlantic, Guyane pulling.
    const centroidOf = (f: Feature<Geometry>): [number, number] => {
        const g = f.geometry;
        const main: Polygon | Geometry =
            g.type === "MultiPolygon"
                ? g.coordinates
                      .map(
                          (coordinates): Polygon => ({
                              type: "Polygon",
                              coordinates,
                          }),
                      )
                      .reduce((a, b) => (geoArea(b) > geoArea(a) ? b : a))
                : g;
        return path.centroid(main);
    };
    return all.map((f) => ({
        key: f.id === undefined ? `name:${f.properties.name}` : String(f.id),
        d: path(f) ?? "",
        centroid: centroidOf(f),
    }));
})();

// Where a country's bubble goes: its shape's middle, else (too small to
// be drawn) its spot from TINY; null when neither is known.
const centroidByKey = new Map(shapes.map((s) => [s.key, s.centroid]));
export const pointOf = (alpha2: string): [number, number] | null => {
    const at = centroidByKey.get(mapKeyOf(alpha2));
    if (at && !Number.isNaN(at[0])) return at;
    const tiny = TINY[alpha2];
    return tiny ? (projected.projection([tiny[0], tiny[1]]) ?? null) : null;
};

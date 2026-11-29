import { describe, it, expect } from "vitest";
import { buildCityData } from "../src/lab/gta/gta-city-data.js";
import {
    GPS_DESTINATIONS,
    OCEAN_LEVEL,
    SAFEHOUSE_ORIGIN,
    SURFACE_LIFT,
    X_ROADS,
    Z_ROADS,
    buildRoadGraph,
    computeGpsRoute,
    getSignalState,
    heightAt,
    lookupLocation,
    roadSlopePitchAt,
    roadSurfaceYAt,
    surfaceAt,
    waterLevelAt
} from "../src/lab/gta/gta-road-graph.js";
import {
    buildIntersectionPatchData,
    buildRoadNetworkData,
    buildRoadRibbonData,
    buildSafehouseApronData,
    buildWedgeRampData,
    finalizeCollisionSectors
} from "../src/lab/gta/gta-surface-math.js";

describe("Los Santos Road Graph, Terrain & City Generation", () => {
    it("computes smooth terrain rising to Vinewood Safehouse & ridge and sloping into Vespucci Ocean", () => {
        expect(heightAt(0, 0)).toBe(0);
        expect(heightAt(0, -270)).toBeGreaterThan(7.5);
        expect(heightAt(0, SAFEHOUSE_ORIGIN.z)).toBeGreaterThanOrEqual(12.0);
        expect(heightAt(0, -365)).toBeGreaterThan(24);
        expect(heightAt(0, 340)).toBeLessThan(OCEAN_LEVEL);

        expect(surfaceAt(0, 0)).toBe("asphalt");
        expect(surfaceAt(0, -285)).toBe("asphalt");
        expect(surfaceAt(0, -304)).toBe("concrete");
        expect(surfaceAt(0, 300)).toBe("sand");
        expect(surfaceAt(0, 332)).toBe("water");
        expect(waterLevelAt(0, 336)).toBe(OCEAN_LEVEL);
        expect(waterLevelAt(0, 0)).toBeNull();
    });

    it("resolves authentic Los Santos districts and named streets", () => {
        expect(lookupLocation(0, -304).district).toBe("Vinewood Hills");
        expect(lookupLocation(0, -90).district).toBe("Downtown");
        expect(lookupLocation(0, -90).street).toBe("Integrity Way");
        expect(lookupLocation(90, 0).street).toBe("Strawberry Ave");
        expect(lookupLocation(0, 290).district).toBe("Vespucci Beach");
    });

    it("cycles traffic signals across all 4 phases deterministically", () => {
        const phases = new Set();
        for (let t = 0; t < 20; t += 1) {
            phases.add(getSignalState(2, 2, t));
        }
        expect(phases.has("ns_green")).toBe(true);
        expect(phases.has("ns_yellow")).toBe(true);
        expect(phases.has("ew_green")).toBe(true);
        expect(phases.has("ew_yellow")).toBe(true);
    });

    it("builds a connected 7x7 road graph and computes A* GPS routes to every destination", () => {
        const graph = buildRoadGraph();
        expect(graph.nodes.length).toBe(X_ROADS.length * Z_ROADS.length);
        for (const n of graph.nodes) {
            expect(n.neighbors.length).toBeGreaterThanOrEqual(2);
            expect(n.neighbors.length).toBeLessThanOrEqual(4);
        }

        for (const key of Object.keys(GPS_DESTINATIONS)) {
            const route = computeGpsRoute(graph, 0, -290, key);
            expect(route.points.length).toBeGreaterThanOrEqual(2);
            expect(route.distanceMeters).toBeGreaterThan(0);
            expect(route.distanceMiles).toBeGreaterThan(0);
        }

        const empty = computeGpsRoute(graph, 0, 0, "none");
        expect(empty.points.length).toBe(0);
        expect(empty.distanceMeters).toBe(0);
    });

    it("generates deterministic 5-district Los Santos city data with landmarks, safehouse, and colliders", () => {
        const a = buildCityData(2026);
        const b = buildCityData(2026);

        expect(a.buildings.length).toBe(b.buildings.length);
        expect(a.buildings.length).toBeGreaterThan(100);
        expect(a.staticBoxes.length).toBe(b.staticBoxes.length);
        expect(a.broadleafTrees.length).toBe(14);
        expect(a.staticBoxes.length).toBeGreaterThan(
            a.buildings.length + a.lamps.length + a.palms.length + a.trafficLights.length + a.broadleafTrees.length
        );
        expect(a.palms.length).toBeGreaterThan(150);
        expect(a.lamps.length).toBeGreaterThan(40);
        expect(a.trafficLights.length).toBeGreaterThan(20);
        expect(a.ramps.length).toBe(4);
        expect(a.dynamicProps.length).toBeGreaterThan(30);

        expect(a.mazeTower.height).toBe(138);
        expect(a.constructionSite.craneHeight).toBe(68);
        expect(a.safehouse.y).toBe(SAFEHOUSE_ORIGIN.y);
        expect(a.safehouse.parkedCars.length).toBe(3);
        expect(a.safehouse.parkedCars[0].preset).toBe("elegy");
        expect(a.safehouse.parkedCars[1].preset).toBe("gauntlet");
        expect(a.safehouse.parkedCars[2].preset).toBe("cavalcade");

        const styles = new Set(a.buildings.map((bl) => bl.style));
        expect(styles.has("glassTower")).toBe(true);
        expect(styles.has("officeLight")).toBe(true);
        expect(styles.has("commercial")).toBe(true);
        expect(styles.has("apartment")).toBe(true);
        expect(styles.has("diner")).toBe(true);
    });

    it("conforms sloped intersections, roads, ramps, apron, and collision sectors without flat overhangs", () => {
        expect(roadSurfaceYAt(0, -304)).toBeCloseTo(SAFEHOUSE_ORIGIN.y + 0.05, 3);
        expect(roadSurfaceYAt(0, -180)).toBeCloseTo(heightAt(0, -180) + SURFACE_LIFT.intersection, 4);
        expect(roadSurfaceYAt(45, 10.6)).toBeCloseTo(heightAt(45, 10.6) + SURFACE_LIFT.sidewalkZ, 4);
        expect(roadSlopePitchAt(0, -210, Math.PI, 1.8)).toBeLessThan(-0.02);
        expect(roadSlopePitchAt(0, -210, 0, 1.8)).toBeGreaterThan(0.02);

        const slopedInter = buildIntersectionPatchData(0, -180, 17.472, 6, SURFACE_LIFT.intersection);
        const ipos = slopedInter.positions;
        let minY = Infinity;
        let maxY = -Infinity;
        for (let i = 0; i < ipos.length; i += 3) {
            const x = ipos[i];
            const y = ipos[i + 1];
            const z = ipos[i + 2];
            expect(y).toBeCloseTo(heightAt(x, z) + SURFACE_LIFT.intersection, 4);
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
        }
        expect(maxY - minY).toBeGreaterThan(0.9);

        const ribbon = buildRoadRibbonData(0, -261.6, 0, -188.4, 16.8, 24, SURFACE_LIFT.roadX, 2, 0);
        const rpos = ribbon.positions;
        for (let i = 0; i < rpos.length; i += 3) {
            expect(rpos[i + 1]).toBeCloseTo(heightAt(rpos[i], rpos[i + 2]) + SURFACE_LIFT.roadX, 4);
        }

        const wedge = buildWedgeRampData({ x: 0, z: 45, yaw: 0, w: 6.2, h: 2.8, l: 12, y: 0 });
        const wpos = wedge.positions;
        let wMaxY = -Infinity;
        let wMinY = Infinity;
        for (let i = 0; i < wpos.length; i += 3) {
            const wy = wpos[i + 1];
            if (wy > wMaxY) wMaxY = wy;
            if (wy < wMinY) wMinY = wy;
        }
        expect(wMaxY).toBeCloseTo(2.8, 4);
        expect(wMinY).toBeLessThan(0);

        const apron = buildSafehouseApronData({ x: 0, y: SAFEHOUSE_ORIGIN.y, z: SAFEHOUSE_ORIGIN.z });
        expect(apron.positions.length / 3).toBeGreaterThanOrEqual(18);

        const built = buildRoadNetworkData();
        for (const wb of built.walkBuckets) {
            for (const g of wb) {
                const gp = g.positions;
                for (let i = 0; i < gp.length; i += 3) {
                    const insideOriginIntersection = Math.abs(gp[i]) < 8.2 && Math.abs(gp[i + 2]) < 8.2;
                    expect(insideOriginIntersection).toBe(false);
                }
            }
        }
        const sectors = finalizeCollisionSectors(built.colliders);
        expect(sectors.length).toBe(9);
        for (const s of sectors) {
            const nv = s.positions.length / 3;
            expect(nv).toBeGreaterThan(10);
            expect(s.indices.length % 3).toBe(0);
            for (let i = 0; i < s.indices.length; i += 1) {
                expect(s.indices[i]).toBeGreaterThanOrEqual(0);
                expect(s.indices[i]).toBeLessThan(nv);
            }
        }
    });
});

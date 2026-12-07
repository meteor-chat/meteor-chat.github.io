import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { computeCameraRelativeMove, resolveCameraViewYaw } from "../src/lab/gta/gta-camera-math.js";
import { softClampRadianceValue } from "../src/lab/gta/gta-perf-governor.js";
import { buildRoadGraph } from "../src/lab/gta/gta-road-graph.js";
import { createTrafficSystem } from "../src/lab/gta/gta-traffic-ai.js";
import { NPC_ARCHETYPES, NPC_SPECS, NPC_UV_REGIONS } from "../src/lab/gta/gta-npc-specs.js";
import { PLAYER_SKIN } from "../src/lab/gta/gta-player-specs.js";
import {
    VEHICLE_PRESETS,
    computeGearAndRpm,
    computeTireGrip,
    findNearestEnterableVehicle,
    stepVehicleSteering
} from "../src/lab/gta/gta-vehicle-specs.js";

describe("Los Santos Vehicle Specs & Traffic AI", () => {
    it("exposes 3 tuned hero vehicle presets with valid physics and wheel dimensions", () => {
        expect(Object.keys(VEHICLE_PRESETS)).toEqual(["elegy", "gauntlet", "cavalcade"]);
        for (const key of ["elegy", "gauntlet", "cavalcade"]) {
            const p = VEHICLE_PRESETS[key];
            expect(p).toBeDefined();
            expect(p.mass).toBeGreaterThan(1400);
            expect(p.engineTorque).toBeGreaterThan(900);
            expect(p.wheelRadius).toBeGreaterThan(0.3);
            expect(p.halfTrack).toBeGreaterThan(0.8);
            expect(p.halfWheelbase).toBeGreaterThan(1.3);
            expect(p.differentials.length).toBeGreaterThan(0);
        }
        expect(VEHICLE_PRESETS.cavalcade.suv).toBe(true);
    });

    it("computes realistic gears, RPM, wet tire grip reduction, and handbrake drift slip", () => {
        const idle = computeGearAndRpm(0, 0, false);
        expect(idle.gear).toBe("D1");
        expect(idle.rpm).toBe(860);
        expect(idle.mph).toBe(0);

        const fast = computeGearAndRpm(40, 1, false);
        expect(fast.gearNum).toBeGreaterThanOrEqual(4);
        expect(fast.rpm).toBeGreaterThan(2500);
        expect(fast.mph).toBeGreaterThan(80);

        const rev = computeGearAndRpm(-8, 0, true);
        expect(rev.gear).toBe("R");
        expect(rev.gearNum).toBe(-1);

        const dry = computeTireGrip("asphalt", 0, false);
        const wet = computeTireGrip("asphalt", 1, false);
        const drift = computeTireGrip("asphalt", 0.5, true);
        expect(wet.longGrip).toBeLessThan(dry.longGrip);
        expect(wet.latGrip).toBeLessThan(dry.latGrip);
        expect(drift.latGrip).toBeLessThan(wet.latGrip * 0.5);
    });

    it("finds the nearest enterable vehicle within reach and ignores distant cars", () => {
        const list = [
            { id: "far", pos: { x: 20, z: 0 } },
            { id: "near", pos: { x: 2.1, z: -1.5 } },
            { id: "mid", pos: { x: 4.5, z: 0 } }
        ];
        expect(findNearestEnterableVehicle(0, 0, list, 5.4).id).toBe("near");
        expect(findNearestEnterableVehicle(100, 100, list, 5.4)).toBeNull();
    });

    it("advances civilian traffic, moves pedestrians, and triggers crash knockback on impact", () => {
        const graph = buildRoadGraph();
        const traffic = createTrafficSystem(graph, 2026);
        expect(traffic.cars.length).toBe(22);
        expect(traffic.peds.length).toBe(24);

        const car0Start = { x: traffic.cars[0].pos.x, z: traffic.cars[0].pos.z };
        for (let step = 0; step < 30; step += 1) {
            traffic.update(0.033, step * 0.033, { pos: { x: 0, z: -304 }, yaw: 0, speed: 0, isDriving: false });
        }
        const moved = Math.hypot(traffic.cars[0].pos.x - car0Start.x, traffic.cars[0].pos.z - car0Start.z);
        expect(moved).toBeGreaterThan(0.5);

        let crashCount = 0;
        const target = traffic.cars[1];
        traffic.update(
            0.033,
            1.5,
            { pos: { x: target.pos.x + 1.0, z: target.pos.z }, yaw: 0, speed: 24, isDriving: true },
            () => {
                crashCount += 1;
            }
        );
        expect(crashCount).toBe(1);
        expect(target.knockTimer).toBeGreaterThan(0);
    });

    it("keeps on-foot camera getViewYaw single-counted and moves WASD strictly relative to camera", () => {
        const camSrc = readFileSync("src/lab/gta/gta-camera.js", "utf8");
        expect(camSrc).toContain("getViewYaw: () => activeViewYaw");
        expect(camSrc).not.toContain("getViewYaw: () => wrapAngle(followYaw + orbitYaw)");

        const rightYaw = resolveCameraViewYaw(false, -Math.PI * 0.5, -Math.PI * 0.5);
        expect(rightYaw).toBeCloseTo(-Math.PI * 0.5, 5);

        const fwdMove = computeCameraRelativeMove(1, 0, rightYaw, 5);
        expect(fwdMove.mx).toBeCloseTo(-5, 4);
        expect(Math.abs(fwdMove.mz)).toBeLessThan(1e-4);

        const backMove = computeCameraRelativeMove(-1, 0, rightYaw, 5);
        expect(backMove.mx).toBeCloseTo(5, 4);
        expect(Math.abs(backMove.mz)).toBeLessThan(1e-4);

        const rightMove = computeCameraRelativeMove(0, 1, rightYaw, 5);
        expect(Math.abs(rightMove.mx)).toBeLessThan(1e-4);
        expect(rightMove.mz).toBeCloseTo(-5, 4);

        const leftMove = computeCameraRelativeMove(0, -1, rightYaw, 5);
        expect(Math.abs(leftMove.mx)).toBeLessThan(1e-4);
        expect(leftMove.mz).toBeCloseTo(5, 4);
    });

    it("tunes responsive asymmetric vehicle steering with highway speed taper and clamps extreme HDRI glare", () => {
        const turnIn = stepVehicleSteering(0, 1, 8, 52, 0.1);
        expect(turnIn.rawSteer).toBeGreaterThan(0.55);
        expect(turnIn.speedFactor).toBeCloseTo(1, 3);

        const recenter = stepVehicleSteering(1, 0, 8, 52, 0.1);
        expect(recenter.rawSteer).toBeLessThan(0.3);

        const counter = stepVehicleSteering(0.8, -1, 10, 52, 0.08);
        expect(counter.rawSteer).toBeLessThan(-0.3);

        const highway = stepVehicleSteering(1, 1, 46, 52, 0.05);
        expect(highway.effectiveSteer).toBeLessThan(0.55);

        expect(softClampRadianceValue(1.5, 4.5, 8.0)).toBeCloseTo(1.5, 4);
        expect(softClampRadianceValue(180.0, 4.5, 8.0)).toBeLessThan(8.01);
        expect(softClampRadianceValue(180.0, 4.5, 8.0)).toBeGreaterThan(7.5);
    });

    it("uses an unbranded wmydrug (skin 29) hooded SkinnedMesh player rig instead of armored Soldier GLTF", () => {
        const [texSrc, meshSrc, specSrc] = ["gta-player-textures.js", "gta-player-mesh.js", "gta-player-specs.js"]
            .map((f) => readFileSync(`src/lab/gta/${f}`, "utf8"));
        for (const src of [texSrc, meshSrc, specSrc]) {
            expect(src).not.toMatch(/fillText|strokeText|ROCKSTAR|TextGeometry|FontLoader/i);
            expect(src).not.toMatch(/beanie/i);
        }
        expect(texSrc).toContain("drawHeatherHoodieTexture");
        expect(texSrc).toContain("drawDenimPantsTexture");
        expect(texSrc).toContain("drawBaseballCapTexture");
        expect(texSrc).not.toContain("includePocket");
        expect(texSrc).toContain("PLAYER_SKIN.palette");
        expect(texSrc).toContain("p.sneakerUpper");
        expect(texSrc).toContain("p.stubble");

        expect(meshSrc).toContain("new THREE.SkinnedMesh");
        expect(meshSrc).toContain("buildHoodCowlGeometry");
        expect(meshSrc).toContain("buildSneakerMesh");
        expect(meshSrc).toContain("buildBaseballCapMesh");
        for (const bone of ["hips", "spine", "chest", "head", "rArm", "lArm", "rForeArm", "lForeArm", "rThigh", "lThigh", "rShin", "lShin", "rFoot", "lFoot"]) {
            expect(meshSrc).toContain(`"${bone}"`);
        }

        const charSrc = readFileSync("src/lab/gta/gta-character.js", "utf8");
        expect(charSrc).toContain("buildWmydrugCharacterRig");
        expect(charSrc).not.toContain("buildStreetwearCharacterRig");
        expect(charSrc).toContain("animateStreetwearRig");
        expect(charSrc).not.toContain("soldierGltf");

        const assetsSrc = readFileSync("src/lab/gta/gta-assets.js", "utf8");
        expect(assetsSrc).not.toContain("loadGltf(GTA_ASSET_URLS.models.soldier)");

        const physSrc = readFileSync("src/lab/gta/gta-physics-world.js", "utf8");
        expect(physSrc).toContain("new Jolt.MeshShapeSettings(verts, tris, mats)");
        expect(physSrc).toContain("CharacterVirtual");
        expect(physSrc).toContain("ExtendedUpdate");
    });

    it("matches the wmydrug palette with a visible cap brim, a short tee band and straight baggy jeans", () => {
        const toRgb = (hex) => {
            const n = parseInt(hex.slice(1), 16);
            return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
        };
        const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

        expect(PLAYER_SKIN.id).toBe(29);
        expect(PLAYER_SKIN.key).toBe("wmydrug");
        const pal = PLAYER_SKIN.palette;
        for (const [name, hex] of Object.entries(pal)) {
            expect(hex, name).toMatch(/^#[0-9a-f]{6}$/i);
        }
        for (const key of ["hoodieLight", "hoodieMid", "hoodieShadow"]) {
            const rgb = toRgb(pal[key]);
            expect(Math.max(...rgb) - Math.min(...rgb), key).toBeLessThanOrEqual(8);
        }
        const jeans = toRgb(pal.jeansMid);
        expect(jeans[2] - jeans[0]).toBeGreaterThanOrEqual(50);
        expect(luminance(jeans)).toBeGreaterThanOrEqual(60);
        expect(luminance(jeans)).toBeLessThanOrEqual(130);
        expect(luminance(toRgb(pal.sneakerUpper))).toBeGreaterThanOrEqual(220);
        expect(luminance(toRgb(pal.capCrown))).toBeLessThanOrEqual(40);

        const HEAD_TOP_LOCAL_Y = 0.205;
        const HEAD_FRONT_LOCAL_Z = 0.112;
        const HOOD_OPENING_LOCAL_Z = 0.129;
        const HOOD_OPENING_HALF_WIDTH = 0.079;
        const cap = PLAYER_SKIN.cap;
        const [sx, sy, sz] = cap.crownScale;
        const [, cy, cz] = cap.crownCenter;
        expect(cy + cap.crownRadius * sy).toBeGreaterThanOrEqual(HEAD_TOP_LOCAL_Y + 0.005);
        expect(cz + cap.crownRadius * sz).toBeGreaterThanOrEqual(HEAD_FRONT_LOCAL_Z + 0.003);
        expect(cap.brimBackZ + cap.brimLength * Math.cos(cap.brimTilt)).toBeGreaterThanOrEqual(HOOD_OPENING_LOCAL_Z + 0.03);
        expect(cap.brimHalfWidth).toBeLessThanOrEqual(0.085);
        const brimWidthAtHood = cap.brimHalfWidth * Math.sqrt(1 - ((HOOD_OPENING_LOCAL_Z - cap.brimBackZ) / cap.brimLength) ** 2);
        expect(brimWidthAtHood).toBeLessThanOrEqual(HOOD_OPENING_HALF_WIDTH);
        const ringFactor = Math.sqrt(1 - ((cap.brimY - cy) / (cap.crownRadius * sy)) ** 2);
        const crownRx = cap.crownRadius * sx * ringFactor;
        const crownRz = cap.crownRadius * sz * ringFactor;
        const crownZAtBrimEdge = cz + crownRz * Math.sqrt(1 - (cap.brimHalfWidth / crownRx) ** 2);
        expect(crownZAtBrimEdge).toBeGreaterThanOrEqual(cap.brimBackZ - 0.002);

        const teeBottomY = Math.min(...PLAYER_SKIN.teeRings.map((r) => r.y));
        const teeBand = PLAYER_SKIN.hoodieHemY - teeBottomY;
        expect(teeBand).toBeGreaterThanOrEqual(0.04);
        expect(teeBand).toBeLessThanOrEqual(0.08);

        const rings = PLAYER_SKIN.pantLegRings;
        for (const ring of rings.filter((r) => r.y < 0.7)) {
            expect(PLAYER_SKIN.pantLegX * ring.xScale - ring.rx, `leg gap at y ${ring.y}`).toBeGreaterThanOrEqual(0.004);
        }
        const hem = rings.reduce((a, b) => (b.y < a.y ? b : a));
        const shinMax = Math.max(...rings.filter((r) => r.y > 0.08 && r.y < 0.45).map((r) => r.rx));
        expect(hem.y).toBeLessThanOrEqual(0.05);
        expect(hem.rx).toBeGreaterThanOrEqual(shinMax * 0.9);
    });

    it("provides 12 custom GTA-style single-mesh NPC archetypes distributed evenly 50/50 across pedestrians", () => {
        expect(NPC_ARCHETYPES).toEqual([
            "forelli", "swmycr", "swmyri", "wmybu", "torino", "claude",
            "bfyri", "hfyri", "ofyri", "wfyri", "mecgrl3", "swfyri"
        ]);
        const expectedIds = {
            forelli: 272,
            swmycr: 250,
            swmyri: 240,
            wmybu: 147,
            torino: 295,
            claude: 299,
            bfyri: 12,
            hfyri: 40,
            ofyri: 55,
            wfyri: 91,
            mecgrl3: 192,
            swfyri: 216
        };
        let maleCount = 0;
        let femaleCount = 0;
        for (const key of NPC_ARCHETYPES) {
            const spec = NPC_SPECS[key];
            expect(spec).toBeDefined();
            expect(spec.id).toBe(expectedIds[key]);
            expect(spec.height).toBeGreaterThanOrEqual(1.7);
            expect(spec.height).toBeLessThanOrEqual(1.9);
            if (spec.gender === "male") maleCount += 1;
            else if (spec.gender === "female") femaleCount += 1;
        }
        expect(maleCount).toBe(6);
        expect(femaleCount).toBe(6);

        const regions = Object.values(NPC_UV_REGIONS);
        for (const [u0, v0, u1, v1] of regions) {
            expect(u0).toBeGreaterThanOrEqual(0);
            expect(v0).toBeGreaterThanOrEqual(0);
            expect(u1).toBeLessThanOrEqual(1);
            expect(v1).toBeLessThanOrEqual(1);
            expect(u1).toBeGreaterThan(u0);
            expect(v1).toBeGreaterThan(v0);
        }
        for (let i = 0; i < regions.length; i += 1) {
            for (let j = i + 1; j < regions.length; j += 1) {
                const [au0, av0, au1, av1] = regions[i];
                const [bu0, bv0, bu1, bv1] = regions[j];
                const overlap = au0 < bu1 && au1 > bu0 && av0 < bv1 && av1 > bv0;
                expect(overlap).toBe(false);
            }
        }

        const graph = buildRoadGraph();
        const traffic = createTrafficSystem(graph, 2026);
        const counts = Object.fromEntries(NPC_ARCHETYPES.map((k) => [k, 0]));
        for (const p of traffic.peds) {
            expect(NPC_ARCHETYPES).toContain(p.archetype);
            counts[p.archetype] += 1;
        }
        expect(counts).toEqual({
            forelli: 2,
            swmycr: 2,
            swmyri: 2,
            wmybu: 2,
            torino: 2,
            claude: 2,
            bfyri: 2,
            hfyri: 2,
            ofyri: 2,
            wfyri: 2,
            mecgrl3: 2,
            swfyri: 2
        });

        const npcMeshSrc = readFileSync("src/lab/gta/gta-npc-meshes.js", "utf8");
        expect(npcMeshSrc).toContain("new THREE.SkinnedMesh");
        expect(npcMeshSrc).toContain("mergeGeometries");
        expect(npcMeshSrc).toContain("createNpcPrototypeLibrary");
        expect(npcMeshSrc).toContain("animateNpcRig");
        expect(npcMeshSrc).toContain("buildFemaleArchetypeParts");

        const femaleMeshSrc = readFileSync("src/lab/gta/gta-npc-female-meshes.js", "utf8");
        expect(femaleMeshSrc).toContain("buildFemaleArchetypeParts");
        expect(femaleMeshSrc).toContain("ankleStrapHeel");

        const femaleTexSrc = readFileSync("src/lab/gta/gta-npc-female-textures.js", "utf8");
        expect(femaleTexSrc).toContain("drawFemaleAtlasRegions");

        const renderSrc = readFileSync("src/lab/gta/gta-traffic-render.js", "utf8");
        expect(renderSrc).toContain("createNpcPrototypeLibrary");
        expect(renderSrc).toContain("animateNpcRig");
        expect(renderSrc).toContain("MAX_ACTIVE_NPCS");
        expect(renderSrc).not.toContain("SkeletonUtils");

        const assetsSrc = readFileSync("src/lab/gta/gta-assets.js", "utf8");
        expect(assetsSrc).not.toContain("loadGltf(GTA_ASSET_URLS.models.civilian)");
    });
});

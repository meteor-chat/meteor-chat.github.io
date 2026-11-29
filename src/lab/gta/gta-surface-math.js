import { computeSectorIndex } from "./gta-perf-governor.js";
import {
    ROAD_HALF_WIDTH,
    SURFACE_LIFT,
    WORLD_HALF,
    X_ROADS,
    Z_ROADS,
    heightAt
} from "./gta-road-graph.js";

const SECTOR_GRID = 3;
const SECTOR_COUNT = SECTOR_GRID * SECTOR_GRID;

export function buildRoadRibbonData(x0, z0, x1, z1, width, segs = 4, yLift = 0.032, widthSegs = 2, skirtDepth = 0) {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.max(0.001, Math.hypot(dx, dz));
    const nx = -dz / len;
    const nz = dx / len;
    const hw = width * 0.5;
    const stepList = Array.isArray(segs)
        ? segs
        : Array.from({ length: Math.max(1, segs) + 1 }, (_, idx) => idx / Math.max(1, segs));
    const cols = Math.max(1, widthSegs) + 1;
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i < stepList.length; i += 1) {
        const t = stepList[i];
        const cx = x0 + dx * t;
        const cz = z0 + dz * t;
        const vCoord = (t * len) / 22;
        for (let j = 0; j < cols; j += 1) {
            const wFrac = j / (cols - 1);
            const sideOff = (wFrac * 2 - 1) * hw;
            const px = cx + nx * sideOff;
            const pz = cz + nz * sideOff;
            const py = heightAt(px, pz) + yLift;
            positions.push(px, py, pz);
            uvs.push(wFrac, vCoord);
        }
        if (i < stepList.length - 1) {
            const row = i * cols;
            const nextRow = (i + 1) * cols;
            for (let j = 0; j < cols - 1; j += 1) {
                const a = row + j;
                const b = a + 1;
                const c = nextRow + j;
                const d = c + 1;
                indices.push(a, b, c, b, d, c);
            }
        }
    }

    if (skirtDepth > 0 && stepList.length >= 2) {
        const topVerts = stepList.length;
        const leftStart = positions.length / 3;
        for (let i = 0; i < topVerts; i += 1) {
            const topIdx = i * cols * 3;
            const vx = positions[topIdx];
            const vy = positions[topIdx + 1];
            const vz = positions[topIdx + 2];
            positions.push(vx, vy, vz, vx, vy - skirtDepth, vz);
            const vCoord = (stepList[i] * len) / 22;
            uvs.push(0, vCoord, 0, vCoord + 0.05);
        }
        for (let i = 0; i < topVerts - 1; i += 1) {
            const t0 = leftStart + i * 2;
            const b0 = t0 + 1;
            const t1 = t0 + 2;
            const b1 = t0 + 3;
            indices.push(t0, t1, b0, t1, b1, b0);
        }

        const rightStart = positions.length / 3;
        for (let i = 0; i < topVerts; i += 1) {
            const topIdx = (i * cols + (cols - 1)) * 3;
            const vx = positions[topIdx];
            const vy = positions[topIdx + 1];
            const vz = positions[topIdx + 2];
            positions.push(vx, vy, vz, vx, vy - skirtDepth, vz);
            const vCoord = (stepList[i] * len) / 22;
            uvs.push(1, vCoord, 1, vCoord + 0.05);
        }
        for (let i = 0; i < topVerts - 1; i += 1) {
            const t0 = rightStart + i * 2;
            const b0 = t0 + 1;
            const t1 = t0 + 2;
            const b1 = t0 + 3;
            indices.push(t0, b0, t1, t1, b0, b1);
        }
    }

    return {
        positions: new Float32Array(positions),
        uvs: new Float32Array(uvs),
        indices
    };
}

export function buildIntersectionPatchData(rx, rz, size = ROAD_HALF_WIDTH * 2.08, gridSegs = 8, yLift = SURFACE_LIFT.intersection) {
    const segs = Math.max(1, gridSegs);
    const cols = segs + 1;
    const half = size * 0.5;
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let iz = 0; iz <= segs; iz += 1) {
        const tz = iz / segs;
        const wz = rz - half + tz * size;
        const vCoord = 1 - tz;
        for (let ix = 0; ix <= segs; ix += 1) {
            const tx = ix / segs;
            const wx = rx - half + tx * size;
            positions.push(wx, heightAt(wx, wz) + yLift, wz);
            uvs.push(tx, vCoord);
        }
        if (iz < segs) {
            const row = iz * cols;
            const nextRow = (iz + 1) * cols;
            for (let ix = 0; ix < segs; ix += 1) {
                const a = row + ix;
                const b = a + 1;
                const c = nextRow + ix;
                const d = c + 1;
                indices.push(a, c, b, b, c, d);
            }
        }
    }

    return {
        positions: new Float32Array(positions),
        uvs: new Float32Array(uvs),
        indices
    };
}

export function buildWedgeRampData(r) {
    const hw = r.w * 0.5;
    const hl = r.l * 0.5;
    const sinY = Math.sin(r.yaw);
    const cosY = Math.cos(r.yaw);
    const toWorld = (lx, lz) => [r.x + lx * cosY + lz * sinY, r.z - lx * sinY + lz * cosY];

    const cFL = toWorld(-hw, -hl);
    const cFR = toWorld(hw, -hl);
    const cBL = toWorld(-hw, hl);
    const cBR = toWorld(hw, hl);

    const gFL = heightAt(cFL[0], cFL[1]);
    const gFR = heightAt(cFR[0], cFR[1]);
    const gBL = heightAt(cBL[0], cBL[1]);
    const gBR = heightAt(cBR[0], cBR[1]);

    const t0 = [cFL[0], gFL + 0.02, cFL[1]];
    const t1 = [cFR[0], gFR + 0.02, cFR[1]];
    const t2 = [cBL[0], r.y + r.h, cBL[1]];
    const t3 = [cBR[0], r.y + r.h, cBR[1]];

    const p0 = [cFL[0], gFL - 0.35, cFL[1]];
    const p1 = [cFR[0], gFR - 0.35, cFR[1]];
    const b0 = [cBL[0], Math.min(gBL, r.y) - 0.35, cBL[1]];
    const b1 = [cBR[0], Math.min(gBR, r.y) - 0.35, cBR[1]];

    const positions = [];
    const uvs = [];
    const pushTri = (a, b, c, uA, uB, uC) => {
        positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        uvs.push(uA[0], uA[1], uB[0], uB[1], uC[0], uC[1]);
    };
    const pushQuad = (a, b, c, d, uA = [0, 0], uB = [1, 0], uC = [0, 1], uD = [1, 1]) => {
        pushTri(a, c, b, uA, uC, uB);
        pushTri(b, c, d, uB, uC, uD);
    };

    pushQuad(t0, t1, t2, t3, [0, 0], [1, 0], [0, 2], [1, 2]);
    pushTri(b0, p0, p1, [0, 0], [0, 1], [1, 1]);
    pushTri(b0, p1, b1, [0, 0], [1, 1], [1, 0]);
    pushTri(b0, b1, t3, [0, 0], [1, 0], [1, 1]);
    pushTri(b0, t3, t2, [0, 0], [1, 1], [0, 1]);
    pushTri(p0, t1, p1, [0, 0], [1, 1], [1, 0]);
    pushTri(p0, t0, t1, [0, 0], [0, 1], [1, 1]);
    pushTri(p0, b0, t2, [0, 0], [1, 0], [1, 1]);
    pushTri(p0, t2, t0, [0, 0], [1, 1], [0, 1]);
    pushTri(p1, t3, b1, [0, 0], [1, 1], [1, 0]);
    pushTri(p1, t1, t3, [0, 0], [0, 1], [1, 1]);

    return {
        positions: new Float32Array(positions),
        uvs: new Float32Array(uvs),
        indices: null
    };
}

export function buildSafehouseApronData(sh) {
    const startZ = sh.z + 10.85;
    const endZ = sh.z + 13.4;
    const hw = 4.7;
    const topStartY = sh.y + 0.049;
    const endLY = heightAt(-hw, endZ) + SURFACE_LIFT.driveway;
    const endRY = heightAt(hw, endZ) + SURFACE_LIFT.driveway;
    const baseStartY = sh.y - 0.45;
    const baseEndY = Math.min(endLY, endRY) - 0.45;

    const tl = [-hw, topStartY, startZ];
    const tr = [hw, topStartY, startZ];
    const bl = [-hw, endLY, endZ];
    const br = [hw, endRY, endZ];
    const dtl = [-hw, baseStartY, startZ];
    const dtr = [hw, baseStartY, startZ];
    const dbl = [-hw, baseEndY, endZ];
    const dbr = [hw, baseEndY, endZ];

    const pos = [];
    const uvs = [];
    const tri = (a, b, c, ua = [0, 0], ub = [1, 0], uc = [0, 1]) => {
        pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
    };
    tri(tl, bl, tr, [0, 0], [0, 1], [1, 0]);
    tri(tr, bl, br, [1, 0], [0, 1], [1, 1]);
    tri(dtl, dbl, bl, [0, 0], [1, 0], [1, 1]);
    tri(dtl, bl, tl, [0, 0], [1, 1], [0, 1]);
    tri(dtr, br, dbr, [0, 0], [1, 1], [1, 0]);
    tri(dtr, tr, br, [0, 0], [0, 1], [1, 1]);

    return {
        positions: new Float32Array(pos),
        uvs: new Float32Array(uvs),
        indices: null
    };
}

export function buildAdaptiveTSteps(x0, z0, x1, z1, isZRoad, rowZ) {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) return [0, 1];
    if (isZRoad) {
        if (rowZ > -150 && rowZ < 280) return [0, 0.5, 1];
        if (Math.abs(rowZ + 180) < 1) return [0, 0.25, 0.5, 0.75, 1];
        const ts = [];
        for (let i = 0; i <= 12; i += 1) {
            const t = i / 12;
            const wx = x0 + dx * t;
            ts.push(t);
            if (Math.abs(wx) < 34 && i < 12) {
                ts.push((i + 0.33) / 12, (i + 0.67) / 12);
            }
        }
        return ts;
    }
    const maxZ = Math.max(z0, z1);
    const minZ = Math.min(z0, z1);
    if (minZ >= -152 && maxZ <= 282) return [0, 0.5, 1];
    const segCount = Math.max(8, Math.ceil(len / 3.5));
    return Array.from({ length: segCount + 1 }, (_, idx) => idx / segCount);
}

export function appendDataToCollider(bucket, data) {
    const pos = data.positions;
    if (!pos || pos.length < 9) return;
    const vertCount = pos.length / 3;
    const baseVertex = bucket.positions.length / 3;
    for (let i = 0; i < pos.length; i += 1) {
        bucket.positions.push(pos[i]);
    }
    if (data.indices && data.indices.length >= 3) {
        for (let i = 0; i < data.indices.length; i += 1) {
            bucket.indices.push(baseVertex + data.indices[i]);
        }
    } else {
        for (let i = 0; i < vertCount; i += 1) {
            bucket.indices.push(baseVertex + i);
        }
    }
}

export function buildRoadNetworkData() {
    const roadBuckets = Array.from({ length: SECTOR_COUNT }, () => []);
    const interBuckets = Array.from({ length: SECTOR_COUNT }, () => []);
    const walkBuckets = Array.from({ length: SECTOR_COUNT }, () => []);
    const curbBuckets = Array.from({ length: SECTOR_COUNT }, () => []);
    const colliders = Array.from({ length: SECTOR_COUNT }, () => ({ positions: [], indices: [] }));

    const pushRibbon = (visualBuckets, x0, z0, x1, z1, width, steps, yLift, widthSegs, skirtDepth = 0) => {
        const sec = computeSectorIndex((x0 + x1) * 0.5, (z0 + z1) * 0.5, SECTOR_GRID, WORLD_HALF);
        const data = buildRoadRibbonData(x0, z0, x1, z1, width, steps, yLift, widthSegs, skirtDepth);
        visualBuckets[sec].push(data);
        appendDataToCollider(colliders[sec], data);
    };

    for (const rz of Z_ROADS) {
        const isHillZ = rz <= -155 || rz >= 265;
        const widthSegs = Math.abs(rz + 270) < 1 ? 4 : isHillZ ? 2 : 1;
        for (let i = 0; i < X_ROADS.length - 1; i += 1) {
            const xA = X_ROADS[i] + ROAD_HALF_WIDTH;
            const xB = X_ROADS[i + 1] - ROAD_HALF_WIDTH;
            const roadSteps = buildAdaptiveTSteps(xA, rz, xB, rz, true, rz);
            pushRibbon(roadBuckets, xA + 0.1, rz, xB - 0.1, rz, ROAD_HALF_WIDTH * 2, roadSteps, SURFACE_LIFT.roadZ, widthSegs, 0);
            pushRibbon(walkBuckets, xA, rz - 10.6, xB, rz - 10.6, 4.4, roadSteps, SURFACE_LIFT.sidewalkZ, 2, 0.22);
            pushRibbon(walkBuckets, xA, rz + 10.6, xB, rz + 10.6, 4.4, roadSteps, SURFACE_LIFT.sidewalkZ, 2, 0.22);
            pushRibbon(curbBuckets, xA + 0.2, rz - 8.45, xB - 0.2, rz - 8.45, 0.34, roadSteps, SURFACE_LIFT.curb, 1, 0.14);
            pushRibbon(curbBuckets, xA + 0.2, rz + 8.45, xB - 0.2, rz + 8.45, 0.34, roadSteps, SURFACE_LIFT.curb, 1, 0.14);
        }
        pushRibbon(walkBuckets, -282.8, rz - 10.6, -278.4, rz - 10.6, 4.4, 1, SURFACE_LIFT.sidewalkZ, 1, 0.22);
        pushRibbon(walkBuckets, -282.8, rz + 10.6, -278.4, rz + 10.6, 4.4, 1, SURFACE_LIFT.sidewalkZ, 1, 0.22);
        pushRibbon(walkBuckets, 278.4, rz - 10.6, 282.8, rz - 10.6, 4.4, 1, SURFACE_LIFT.sidewalkZ, 1, 0.22);
        pushRibbon(walkBuckets, 278.4, rz + 10.6, 282.8, rz + 10.6, 4.4, 1, SURFACE_LIFT.sidewalkZ, 1, 0.22);
    }

    for (const rx of X_ROADS) {
        for (let j = 0; j < Z_ROADS.length - 1; j += 1) {
            const zA = Z_ROADS[j] + ROAD_HALF_WIDTH;
            const zB = Z_ROADS[j + 1] - ROAD_HALF_WIDTH;
            const roadSteps = buildAdaptiveTSteps(rx, zA, rx, zB, false, 0);
            const isSlopeSpan = Math.min(zA, zB) <= -150;
            pushRibbon(roadBuckets, rx, zA + 0.1, rx, zB - 0.1, ROAD_HALF_WIDTH * 2, roadSteps, SURFACE_LIFT.roadX, isSlopeSpan ? 2 : 1, 0);

            const walkZA = Z_ROADS[j] + 12.8;
            const walkZB = Z_ROADS[j + 1] - 12.8;
            if (walkZB > walkZA + 0.5) {
                const walkSteps = buildAdaptiveTSteps(rx, walkZA, rx, walkZB, false, 0);
                pushRibbon(walkBuckets, rx - 10.6, walkZA, rx - 10.6, walkZB, 4.4, walkSteps, SURFACE_LIFT.sidewalkZ, 2, 0.22);
                pushRibbon(walkBuckets, rx + 10.6, walkZA, rx + 10.6, walkZB, 4.4, walkSteps, SURFACE_LIFT.sidewalkZ, 2, 0.22);
            }
            pushRibbon(curbBuckets, rx - 8.45, zA + 0.2, rx - 8.45, zB - 0.2, 0.34, roadSteps, SURFACE_LIFT.curb, 1, 0.14);
            pushRibbon(curbBuckets, rx + 8.45, zA + 0.2, rx + 8.45, zB - 0.2, 0.34, roadSteps, SURFACE_LIFT.curb, 1, 0.14);
        }
    }

    const driveSec = computeSectorIndex(0, -285, SECTOR_GRID, WORLD_HALF);
    const driveData = buildRoadRibbonData(0, -294, 0, -270, 16, 12, SURFACE_LIFT.driveway, 6, 0.12);
    roadBuckets[driveSec].push(driveData);
    appendDataToCollider(colliders[driveSec], driveData);

    const interSize = ROAD_HALF_WIDTH * 2.08;
    for (const rz of Z_ROADS) {
        const isSlopedRow = rz <= -155 || rz >= 265;
        for (const rx of X_ROADS) {
            const segs = isSlopedRow ? (rx === 0 && Math.abs(rz + 270) < 1 ? 8 : 6) : 1;
            const data = buildIntersectionPatchData(rx, rz, interSize, segs, SURFACE_LIFT.intersection);
            const sec = computeSectorIndex(rx, rz, SECTOR_GRID, WORLD_HALF);
            interBuckets[sec].push(data);
            appendDataToCollider(colliders[sec], data);
        }
    }

    return { roadBuckets, interBuckets, walkBuckets, curbBuckets, colliders };
}

export function finalizeCollisionSectors(colliders) {
    const out = [];
    for (let s = 0; s < colliders.length; s += 1) {
        const b = colliders[s];
        if (b.indices.length < 3 || b.positions.length < 9) continue;
        out.push({
            key: `sector-${s}`,
            positions: new Float32Array(b.positions),
            indices: new Uint32Array(b.indices)
        });
    }
    return out;
}

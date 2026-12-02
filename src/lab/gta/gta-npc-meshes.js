import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { NPC_ARCHETYPES, NPC_SPECS, NPC_UV_REGIONS } from "./gta-npc-specs.js";
import { createNpcTextureLibrary } from "./gta-npc-textures.js";
import { buildFemaleArchetypeParts } from "./gta-npc-female-meshes.js";

function normalizeWeights(wList) {
    const out = [0, 0, 0, 0];
    const idx = [0, 0, 0, 0];
    let sum = 0;
    const count = Math.min(4, wList.length);
    for (let i = 0; i < count; i += 1) {
        idx[i] = wList[i][0];
        out[i] = Math.max(0, wList[i][1]);
        sum += out[i];
    }
    if (sum <= 1e-6) {
        out[0] = 1;
        sum = 1;
    }
    for (let i = 0; i < 4; i += 1) out[i] /= sum;
    return { idx, w: out };
}

function remapUvRegion(geo, region) {
    const [u0, v0, u1, v1] = region;
    const uv = geo.attributes.uv;
    if (!uv) return geo;
    const du = u1 - u0;
    const dv = v1 - v0;
    for (let i = 0; i < uv.count; i += 1) {
        const u = Math.max(0, Math.min(1, uv.getX(i)));
        const v = Math.max(0, Math.min(1, uv.getY(i)));
        uv.setXY(i, u0 + u * du, v0 + v * dv);
    }
    uv.needsUpdate = true;
    return geo;
}

function finalizePart(geo, region, boneIdx = -1) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    const count = g.attributes.position.count;
    if (!g.attributes.uv) {
        const uvs = new Float32Array(count * 2);
        uvs.fill(0.5);
        g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    }
    remapUvRegion(g, region);
    if (!g.attributes.skinIndex || !g.attributes.skinWeight) {
        const si = new Uint16Array(count * 4);
        const sw = new Float32Array(count * 4);
        const b = Math.max(0, boneIdx);
        for (let i = 0; i < count; i += 1) {
            si[i * 4] = b;
            sw[i * 4] = 1;
        }
        g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4));
        g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
    }
    const clean = new THREE.BufferGeometry();
    clean.setAttribute("position", g.attributes.position);
    clean.setAttribute("normal", g.attributes.normal);
    clean.setAttribute("uv", g.attributes.uv);
    clean.setAttribute("skinIndex", g.attributes.skinIndex);
    clean.setAttribute("skinWeight", g.attributes.skinWeight);
    g.dispose();
    return clean;
}

function createSkinnedLoft(rings, radialSegs = 16, shapeFn = null) {
    const rowCount = rings.length;
    const cols = radialSegs + 1;
    const vertCount = rowCount * cols;
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const skinIndices = new Uint16Array(vertCount * 4);
    const skinWeights = new Float32Array(vertCount * 4);

    for (let r = 0; r < rowCount; r += 1) {
        const ring = rings[r];
        const vCoord = ring.v !== undefined ? ring.v : (r / Math.max(1, rowCount - 1));
        const { idx, w } = normalizeWeights(ring.bones);
        for (let c = 0; c <= radialSegs; c += 1) {
            const u = c / radialSegs;
            const phi = -Math.PI * 0.5 + u * Math.PI * 2;
            const sx = -Math.cos(phi);
            const sz = Math.sin(phi);
            let rx = ring.rx;
            let rz = ring.rz;
            let dy = 0;
            if (shapeFn) {
                const mod = shapeFn(r, ring, sx, sz, u);
                if (mod) {
                    if (mod.rx !== undefined) rx = mod.rx;
                    if (mod.rz !== undefined) rz = mod.rz;
                    if (mod.dy !== undefined) dy = mod.dy;
                }
            }
            const vi = r * cols + c;
            positions[vi * 3] = ring.x + sx * rx;
            positions[vi * 3 + 1] = ring.y + dy;
            positions[vi * 3 + 2] = ring.z + sz * rz;
            uvs[vi * 2] = u;
            uvs[vi * 2 + 1] = vCoord;
            for (let k = 0; k < 4; k += 1) {
                skinIndices[vi * 4 + k] = idx[k];
                skinWeights[vi * 4 + k] = w[k];
            }
        }
    }

    const indices = [];
    const ascendingY = rings[rowCount - 1].y >= rings[0].y;
    for (let r = 0; r < rowCount - 1; r += 1) {
        for (let c = 0; c < radialSegs; c += 1) {
            const a = r * cols + c;
            const b = a + 1;
            const d = (r + 1) * cols + c;
            const e = d + 1;
            if (ascendingY) indices.push(a, b, d, b, e, d);
            else indices.push(a, d, b, b, d, e);
        }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute("skinIndex", new THREE.BufferAttribute(skinIndices, 4));
    geo.setAttribute("skinWeight", new THREE.BufferAttribute(skinWeights, 4));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
}

function buildTorsoPart(spec) {
    const cs = spec.chestScale;
    const ws = spec.waistScale;
    const isLongCoat = spec.key === "wmybu" || spec.key === "torino";
    const isUntucked = spec.key === "swmycr";
    const isWaistcoat = spec.key === "swmyri";
    const bottomY = isLongCoat ? 0.77 : (isUntucked ? 0.79 : (isWaistcoat ? 0.87 : 0.84));
    const rings = [
        { x: 0, y: bottomY, z: 0.005, rx: 0.205 * ws, rz: 0.132 * ws, v: 0.02, bones: [[0, 0.9], [1, 0.1]] },
        { x: 0, y: bottomY + 0.09, z: 0.01, rx: 0.206 * ws, rz: 0.136 * ws, v: 0.18, bones: [[0, 0.45], [1, 0.55]] },
        { x: 0, y: 1.07, z: 0.014, rx: 0.212 * cs, rz: 0.14 * cs, v: 0.42, bones: [[1, 0.72], [2, 0.28]] },
        { x: 0, y: 1.22, z: 0.012, rx: 0.228 * cs, rz: 0.142 * cs, v: 0.66, bones: [[1, 0.24], [2, 0.76]] },
        { x: 0, y: 1.35, z: 0.004, rx: 0.232 * cs, rz: 0.128 * cs, v: 0.84, bones: [[2, 1.0]] },
        { x: 0, y: 1.42, z: -0.002, rx: 0.185 * cs, rz: 0.114 * cs, v: 0.93, bones: [[2, 1.0]] },
        { x: 0, y: 1.468, z: -0.004, rx: 0.102, rz: 0.096, v: 0.99, bones: [[2, 0.85], [3, 0.15]] }
    ];

    const raw = createSkinnedLoft(rings, 20, (r, ring, sx, sz) => {
        if (spec.key === "forelli" && sz > 0.35 && r >= 1 && r <= 4) {
            const lapel = Math.exp(-Math.pow((Math.abs(sx) - 0.34) * 5.2, 2)) * 0.014;
            return { rz: ring.rz + lapel };
        }
        if (spec.key === "swmycr" && r === 0) {
            return { rx: ring.rx * 1.05, rz: ring.rz * 1.04, dy: Math.sin(sx * 9) * 0.004 };
        }
        return null;
    });
    const out = finalizePart(raw, NPC_UV_REGIONS.torso);
    raw.dispose();
    return out;
}

function buildCollarParts(spec) {
    const parts = [];
    if (spec.collarStyle === "shearling") {
        const collarRaw = createSkinnedLoft([
            { x: 0, y: 1.41, z: -0.004, rx: 0.135, rz: 0.112, v: 0.1, bones: [[2, 0.9], [3, 0.1]] },
            { x: 0, y: 1.465, z: -0.006, rx: 0.146, rz: 0.122, v: 0.55, bones: [[2, 0.75], [3, 0.25]] },
            { x: 0, y: 1.495, z: -0.01, rx: 0.118, rz: 0.104, v: 0.95, bones: [[2, 0.6], [3, 0.4]] }
        ], 16);
        parts.push(finalizePart(collarRaw, NPC_UV_REGIONS.trim));
        collarRaw.dispose();
    } else if (spec.collarStyle === "openShirt") {
        const collarRaw = createSkinnedLoft([
            { x: 0, y: 1.425, z: 0.0, rx: 0.105, rz: 0.095, v: 0.1, bones: [[2, 0.85], [3, 0.15]] },
            { x: 0, y: 1.485, z: -0.006, rx: 0.112, rz: 0.102, v: 0.9, bones: [[2, 0.6], [3, 0.4]] }
        ], 16, (_r, ring, sx, sz) => (sz > 0.6 ? { dy: -0.025 * Math.exp(-sx * sx * 12), rz: ring.rz } : null));
        parts.push(finalizePart(collarRaw, NPC_UV_REGIONS.trim));
        collarRaw.dispose();
    } else if (spec.collarStyle === "suitLapel") {
        const collarRaw = createSkinnedLoft([
            { x: 0, y: 1.42, z: -0.004, rx: 0.122, rz: 0.104, v: 0.1, bones: [[2, 0.9], [3, 0.1]] },
            { x: 0, y: 1.482, z: -0.008, rx: 0.126, rz: 0.108, v: 0.9, bones: [[2, 0.65], [3, 0.35]] }
        ], 16, (_r, ring, sx, sz) => (sz > 0.55 ? { dy: -0.032 * Math.exp(-sx * sx * 10), rz: ring.rz } : null));
        parts.push(finalizePart(collarRaw, NPC_UV_REGIONS.trim));
        collarRaw.dispose();

        for (const side of [-1, 1]) {
            const lapel = new THREE.BoxGeometry(0.044, 0.24, 0.018);
            lapel.rotateZ(side * -0.24);
            lapel.rotateY(side * 0.18);
            lapel.translate(side * 0.064, 1.31, 0.132);
            parts.push(finalizePart(lapel, NPC_UV_REGIONS.trim, 2));
            lapel.dispose();
        }
    } else if (spec.collarStyle === "bikerLapel") {
        const collarRaw = createSkinnedLoft([
            { x: 0, y: 1.415, z: -0.004, rx: 0.132, rz: 0.108, v: 0.1, bones: [[2, 0.9], [3, 0.1]] },
            { x: 0, y: 1.49, z: -0.008, rx: 0.136, rz: 0.114, v: 0.9, bones: [[2, 0.65], [3, 0.35]] }
        ], 16, (_r, ring, sx, sz) => (sz > 0.5 ? { dy: -0.036 * Math.exp(-sx * sx * 9), rz: ring.rz } : null));
        parts.push(finalizePart(collarRaw, NPC_UV_REGIONS.trim));
        collarRaw.dispose();

        for (const side of [-1, 1]) {
            const lapel = new THREE.BoxGeometry(0.064, 0.22, 0.02);
            lapel.rotateZ(side * -0.28);
            lapel.rotateY(side * 0.22);
            lapel.translate(side * 0.088, 1.33, 0.138);
            parts.push(finalizePart(lapel, NPC_UV_REGIONS.trim, 2));
            lapel.dispose();
        }
    }
    return parts;
}

function buildSleevePart(spec, isLeft) {
    const s = isLeft ? 1 : -1;
    const armBone = isLeft ? 9 : 5;
    const foreBone = isLeft ? 10 : 6;
    const handBone = isLeft ? 11 : 7;
    const cs = spec.chestScale;
    const isLayered = spec.sleeveStyle === "layeredTee";
    const isRolled = spec.sleeveStyle === "rolledShirt";

    const pts = [
        { x: s * 0.145 * cs, y: 1.385, z: -0.004, rx: 0.064 * cs, rz: 0.074 * cs, v: 0.98, b: [[2, 0.9], [armBone, 0.1]] },
        { x: s * 0.195 * cs, y: 1.362, z: -0.006, rx: 0.066 * cs, rz: 0.074 * cs, v: 0.84, b: [[2, 0.45], [armBone, 0.55]] },
        { x: s * 0.232 * cs, y: 1.29, z: -0.008, rx: (isLayered ? 0.072 : 0.064) * cs, rz: (isLayered ? 0.074 : 0.068) * cs, v: 0.68, b: [[armBone, 0.92], [2, 0.08]] },
        { x: s * 0.256 * cs, y: 1.205, z: -0.008, rx: (isLayered ? 0.074 : 0.062) * cs, rz: (isLayered ? 0.076 : 0.066) * cs, v: 0.54, b: [[armBone, 0.85], [foreBone, 0.15]] },
        { x: s * 0.27 * cs, y: 1.135, z: -0.005, rx: (isLayered ? 0.056 : 0.06) * cs, rz: (isLayered ? 0.058 : 0.064) * cs, v: 0.44, b: [[armBone, 0.48], [foreBone, 0.52]] },
        { x: s * 0.282 * cs, y: 1.055, z: 0.005, rx: (isRolled ? 0.064 : 0.055) * cs, rz: (isRolled ? 0.066 : 0.058) * cs, v: 0.34, b: [[foreBone, 0.9], [armBone, 0.1]] },
        { x: s * 0.292 * cs, y: 0.965, z: 0.014, rx: (isRolled ? 0.044 : 0.052) * cs, rz: (isRolled ? 0.046 : 0.054) * cs, v: 0.14, b: [[foreBone, 1.0]] },
        { x: s * 0.298 * cs, y: 0.912, z: 0.02, rx: (isRolled ? 0.036 : 0.044) * cs, rz: (isRolled ? 0.038 : 0.044) * cs, v: 0.02, b: [[foreBone, 0.8], [handBone, 0.2]] }
    ];
    const rings = pts.map((p) => ({ x: p.x, y: p.y, z: p.z, rx: p.rx, rz: p.rz, v: p.v, bones: p.b }));
    const raw = createSkinnedLoft(rings, 14);
    const out = finalizePart(raw, NPC_UV_REGIONS.sleeve);
    raw.dispose();
    return out;
}

function buildPantsParts(spec) {
    const parts = [];
    const ws = spec.waistScale;
    const ls = spec.legScale;

    const pelvisRaw = createSkinnedLoft([
        { x: 0, y: 0.745, z: -0.002, rx: 0.184 * ws, rz: 0.122 * ws, v: 0.78, bones: [[0, 1.0]] },
        { x: 0, y: 0.885, z: 0.004, rx: 0.194 * ws, rz: 0.126 * ws, v: 0.98, bones: [[0, 1.0]] }
    ], 18);
    parts.push(finalizePart(pelvisRaw, NPC_UV_REGIONS.pants));
    pelvisRaw.dispose();

    for (const isLeft of [false, true]) {
        const s = isLeft ? 1 : -1;
        const thighBone = isLeft ? 15 : 12;
        const shinBone = isLeft ? 16 : 13;
        const footBone = isLeft ? 17 : 14;
        const xPos = s * 0.112;
        const legRings = [
            { x: xPos, y: 0.072, z: 0.004, rx: 0.078 * ls, rz: 0.088 * ls, v: 0.02, bones: [[shinBone, 0.85], [footBone, 0.15]] },
            { x: xPos, y: 0.115, z: 0.0, rx: 0.088 * ls, rz: 0.096 * ls, v: 0.08, bones: [[shinBone, 1.0]] },
            { x: xPos, y: 0.27, z: -0.003, rx: 0.092 * ls, rz: 0.1 * ls, v: 0.28, bones: [[shinBone, 1.0]] },
            { x: xPos, y: 0.44, z: 0.004, rx: 0.092 * ls, rz: 0.1 * ls, v: 0.48, bones: [[shinBone, 0.82], [thighBone, 0.18]] },
            { x: xPos, y: 0.5, z: 0.005, rx: 0.095 * ls, rz: 0.104 * ls, v: 0.56, bones: [[thighBone, 0.52], [shinBone, 0.48]] },
            { x: xPos, y: 0.65, z: 0.002, rx: 0.104 * ls, rz: 0.112 * ls, v: 0.72, bones: [[thighBone, 0.9], [0, 0.1]] },
            { x: xPos * 0.92, y: 0.84, z: 0.0, rx: 0.102 * ws, rz: 0.108 * ws, v: 0.94, bones: [[0, 0.72], [thighBone, 0.28]] }
        ];
        const legRaw = createSkinnedLoft(legRings, 14);
        parts.push(finalizePart(legRaw, NPC_UV_REGIONS.pants));
        legRaw.dispose();

        if (spec.key === "claude") {
            const pocket = new THREE.BoxGeometry(0.036, 0.145, 0.108);
            pocket.translate(xPos + s * (0.098 * ls), 0.56, 0.002);
            parts.push(finalizePart(pocket, NPC_UV_REGIONS.pants, thighBone));
            pocket.dispose();
        }
    }
    return parts;
}

function buildHeadAndHairParts(spec) {
    const parts = [];
    const headRings = [
        { y: 1.445, x: 0, z: 0.004, rx: 0.058, rz: 0.06, bones: [[2, 0.45], [3, 0.55]] },
        { y: 1.515, x: 0, z: 0.009, rx: 0.054, rz: 0.058, bones: [[3, 1.0]] },
        { y: 1.545, x: 0, z: 0.02, rx: 0.068, rz: 0.08, bones: [[3, 1.0]] },
        { y: 1.588, x: 0, z: 0.018, rx: 0.082, rz: 0.092, bones: [[3, 1.0]] },
        { y: 1.628, x: 0, z: 0.016, rx: 0.088, rz: 0.098, bones: [[3, 1.0]] },
        { y: 1.668, x: 0, z: 0.012, rx: 0.09, rz: 0.1, bones: [[3, 1.0]] },
        { y: 1.712, x: 0, z: 0.006, rx: 0.082, rz: 0.092, bones: [[3, 1.0]] },
        { y: 1.748, x: 0, z: -0.002, rx: 0.046, rz: 0.056, bones: [[3, 1.0]] },
        { y: 1.76, x: 0, z: -0.006, rx: 0.006, rz: 0.008, bones: [[3, 1.0]] }
    ];

    const headRaw = createSkinnedLoft(headRings, 20, (r, ring, sx, sz) => {
        if (r >= 2 && r <= 5 && sz > 0) {
            const center = Math.exp(-Math.pow(sx * 4.5, 2));
            if (r === 2) return { rx: ring.rx * 0.86, rz: ring.rz + center * 0.009 };
            if (r === 3) return { rz: ring.rz + center * 0.009 };
            if (r === 4) return { rz: ring.rz + Math.exp(-Math.pow(sx * 7.2, 2)) * 0.017 };
            if (r === 5) return { rz: ring.rz + center * 0.006 };
        }
        return null;
    });
    const uvAttr = headRaw.attributes.uv;
    const posAttr = headRaw.attributes.position;
    for (let i = 0; i < uvAttr.count; i += 1) {
        const py = posAttr.getY(i);
        const vNorm = Math.max(0.02, Math.min(0.98, (py - 1.445) / (1.76 - 1.445)));
        uvAttr.setY(i, vNorm);
    }
    uvAttr.needsUpdate = true;
    parts.push(finalizePart(headRaw, NPC_UV_REGIONS.face));
    headRaw.dispose();

    const isBuzz = spec.hairStyle === "buzzCut";
    const isThick = spec.hairStyle === "combedThick";
    const isSlick = spec.hairStyle === "slickBack" || spec.hairStyle === "combedBack";
    const isSpiky = spec.hairStyle === "spikyFront";
    const crownRadius = isBuzz ? 0.094 : (isThick ? 0.104 : 0.1);
    const crownPhiEnd = isBuzz ? Math.PI * 0.52 : Math.PI * 0.62;
    const hairCrown = new THREE.SphereGeometry(crownRadius, 16, 10, 0, Math.PI * 2, 0, crownPhiEnd);
    hairCrown.scale(0.96, isThick ? 1.06 : (isSlick ? 1.02 : 0.96), isSlick ? 1.12 : 1.06);
    hairCrown.translate(0, isBuzz ? 1.662 : 1.668, isSlick ? -0.006 : 0.0);
    parts.push(finalizePart(hairCrown, NPC_UV_REGIONS.hair, 3));
    hairCrown.dispose();

    if (isSpiky) {
        const crest = new THREE.BoxGeometry(0.112, 0.056, 0.092);
        crest.rotateX(-0.24);
        crest.translate(0, 1.748, 0.028);
        parts.push(finalizePart(crest, NPC_UV_REGIONS.hair, 3));
        crest.dispose();
    }

    const nape = new THREE.CylinderGeometry(0.088, 0.078, isBuzz ? 0.08 : 0.105, 12, 1, true, Math.PI * 0.55, Math.PI * 0.9);
    nape.translate(0, isBuzz ? 1.63 : 1.615, -0.006);
    parts.push(finalizePart(nape, NPC_UV_REGIONS.hair, 3));
    nape.dispose();

    return parts;
}

function buildHandAndShoeParts(spec) {
    const parts = [];
    const cs = spec.chestScale;
    const isSneaker = spec.shoeStyle === "sneaker";

    for (const isLeft of [false, true]) {
        const s = isLeft ? 1 : -1;
        const handBone = isLeft ? 11 : 7;
        const footBone = isLeft ? 17 : 14;
        const hx = s * 0.298 * cs;
        const hy = 0.875;
        const hz = 0.024;

        const palm = new THREE.CapsuleGeometry(0.028, 0.056, 3, 8);
        palm.scale(0.75, 1.0, 1.05);
        palm.translate(hx, hy, hz);
        parts.push(finalizePart(palm, NPC_UV_REGIONS.hand, handBone));
        palm.dispose();

        const fx = s * 0.112;
        const shoeBody = new THREE.CapsuleGeometry(isSneaker ? 0.05 : 0.044, isSneaker ? 0.13 : 0.142, 4, 10);
        shoeBody.rotateX(Math.PI * 0.5);
        shoeBody.scale(isSneaker ? 1.05 : 0.94, isSneaker ? 0.72 : 0.62, 1.0);
        shoeBody.translate(fx, 0.036, 0.044);
        parts.push(finalizePart(shoeBody, NPC_UV_REGIONS.shoe, footBone));
        shoeBody.dispose();

        const ankle = new THREE.CylinderGeometry(0.044, 0.048, 0.06, 10);
        ankle.translate(fx, 0.058, -0.006);
        parts.push(finalizePart(ankle, NPC_UV_REGIONS.shoe, footBone));
        ankle.dispose();
    }
    return parts;
}

function buildArchetypeGeometry(spec) {
    const parts = spec.gender === "female"
        ? buildFemaleArchetypeParts(spec, createSkinnedLoft, finalizePart)
        : [
            buildTorsoPart(spec),
            ...buildCollarParts(spec),
            buildSleevePart(spec, false),
            buildSleevePart(spec, true),
            ...buildPantsParts(spec),
            ...buildHeadAndHairParts(spec),
            ...buildHandAndShoeParts(spec)
        ];
    const merged = mergeGeometries(parts, false);
    for (let i = 0; i < parts.length; i += 1) parts[i].dispose();
    return merged;
}

function createNpcSkeleton() {
    const bones = [];
    const makeBone = (name, x, y, z, parent = null) => {
        const b = new THREE.Bone();
        b.name = name;
        b.position.set(x, y, z);
        if (parent) parent.add(b);
        bones.push(b);
        return b;
    };

    const hips = makeBone("hips", 0, 0.9, 0);
    const spine = makeBone("spine", 0, 0.16, 0, hips);
    const chest = makeBone("chest", 0, 0.28, 0, spine);
    const head = makeBone("head", 0, 0.21, 0.01, chest);

    const rShoulder = makeBone("rShoulder", -0.15, 0.06, -0.006, chest);
    const rArm = makeBone("rArm", -0.065, -0.025, 0, rShoulder);
    const rForeArm = makeBone("rForeArm", -0.055, -0.235, 0, rArm);
    const rHand = makeBone("rHand", -0.028, -0.23, 0.02, rForeArm);

    const lShoulder = makeBone("lShoulder", 0.15, 0.06, -0.006, chest);
    const lArm = makeBone("lArm", 0.065, -0.025, 0, lShoulder);
    const lForeArm = makeBone("lForeArm", 0.055, -0.235, 0, lArm);
    const lHand = makeBone("lHand", 0.028, -0.23, 0.02, lForeArm);

    const rThigh = makeBone("rThigh", -0.112, -0.03, 0, hips);
    const rShin = makeBone("rShin", 0, -0.39, 0, rThigh);
    const rFoot = makeBone("rFoot", 0, -0.39, 0, rShin);

    const lThigh = makeBone("lThigh", 0.112, -0.03, 0, hips);
    const lShin = makeBone("lShin", 0, -0.39, 0, lThigh);
    const lFoot = makeBone("lFoot", 0, -0.39, 0, lShin);

    return {
        bones,
        map: {
            hips, spine, chest, head,
            rShoulder, rArm, rForeArm, rHand,
            lShoulder, lArm, lForeArm, lHand,
            rThigh, rShin, rFoot,
            lThigh, lShin, lFoot
        }
    };
}

export function createNpcPrototypeLibrary() {
    const texLib = createNpcTextureLibrary();
    const prototypes = {};
    const geometries = [];
    const materials = [];

    for (let i = 0; i < NPC_ARCHETYPES.length; i += 1) {
        const key = NPC_ARCHETYPES[i];
        const spec = NPC_SPECS[key];
        const geometry = buildArchetypeGeometry(spec);
        const atlas = texLib.atlases[key];
        const material = new THREE.MeshStandardMaterial({
            map: atlas,
            bumpMap: texLib.bumpMap,
            bumpScale: 0.005,
            color: 0xffffff,
            roughness: spec.roughness,
            metalness: 0.04
        });
        geometries.push(geometry);
        materials.push(material);
        prototypes[key] = { key, spec, geometry, material };
    }

    const dispose = () => {
        for (let i = 0; i < geometries.length; i += 1) geometries[i].dispose();
        for (let i = 0; i < materials.length; i += 1) materials[i].dispose();
        texLib.dispose();
    };

    return { prototypes, dispose };
}

export function createNpcRigInstance(proto) {
    const root = new THREE.Group();
    const skel = createNpcSkeleton();
    root.add(skel.map.hips);
    root.updateMatrixWorld(true);

    const skeleton = new THREE.Skeleton(skel.bones);
    const mesh = new THREE.SkinnedMesh(proto.geometry, proto.material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    root.add(mesh);
    mesh.updateMatrixWorld(true);
    mesh.bind(skeleton, mesh.matrixWorld);

    const heightScale = proto.spec.height / 1.85;
    root.scale.setScalar(heightScale);

    skel.map.rArm.rotation.z = -0.14;
    skel.map.lArm.rotation.z = 0.14;
    skel.map.rForeArm.rotation.x = -0.16;
    skel.map.lForeArm.rotation.x = -0.16;

    return {
        archetype: proto.key,
        gender: proto.spec.gender || "male",
        root,
        mesh,
        skeleton,
        bones: skel.map,
        pedIdx: -1
    };
}

export function animateNpcRig(slot, phase, speed = 1.6, fleeing = false) {
    const b = slot.bones;
    const isFemale = slot.gender === "female";
    const sprint = Boolean(fleeing || speed > 3.5);
    const legAmp = sprint ? 0.62 : (isFemale ? 0.34 : 0.38);
    const armAmp = sprint ? 0.68 : (isFemale ? 0.3 : 0.34);
    const rSwing = Math.sin(phase) * legAmp;
    const lSwing = -rSwing;

    b.rThigh.rotation.x = rSwing;
    b.lThigh.rotation.x = lSwing;
    b.rShin.rotation.x = Math.max(0.06, Math.sin(phase - 0.55) * (sprint ? 0.82 : 0.44) + (sprint ? 0.3 : 0.12));
    b.lShin.rotation.x = Math.max(0.06, Math.sin(phase + Math.PI - 0.55) * (sprint ? 0.82 : 0.44) + (sprint ? 0.3 : 0.12));
    b.rFoot.rotation.x = Math.sin(phase + 0.7) * (sprint ? 0.22 : 0.12);
    b.lFoot.rotation.x = Math.sin(phase + Math.PI + 0.7) * (sprint ? 0.22 : 0.12);

    b.rArm.rotation.x = -Math.sin(phase) * armAmp;
    b.lArm.rotation.x = Math.sin(phase) * armAmp;
    b.rArm.rotation.z = isFemale ? -0.1 : -0.14;
    b.lArm.rotation.z = isFemale ? 0.1 : 0.14;
    b.rForeArm.rotation.x = -(sprint ? 0.86 : 0.28) - Math.max(0, Math.sin(phase)) * (sprint ? 0.22 : 0.12);
    b.lForeArm.rotation.x = -(sprint ? 0.86 : 0.28) - Math.max(0, -Math.sin(phase)) * (sprint ? 0.22 : 0.12);

    const bounce = Math.abs(Math.cos(phase)) * (sprint ? 0.04 : 0.02);
    b.hips.position.y = 0.902 + bounce;
    b.hips.rotation.y = Math.cos(phase) * (sprint ? 0.06 : (isFemale ? 0.055 : 0.035));
    b.hips.rotation.z = isFemale && !sprint ? Math.sin(phase) * 0.032 : 0;
    b.chest.rotation.y = -Math.cos(phase) * (sprint ? 0.1 : 0.055);
    b.spine.rotation.x = sprint ? 0.14 : 0.03;
    b.head.rotation.x = sprint ? -0.08 : -0.015;
    b.head.rotation.y = Math.sin(phase * 0.5) * 0.02;
}

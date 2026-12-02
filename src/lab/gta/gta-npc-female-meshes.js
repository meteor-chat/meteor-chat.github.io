import * as THREE from "three";
import { NPC_UV_REGIONS } from "./gta-npc-specs.js";

function buildFemaleTorso(spec, createSkinnedLoft, finalizePart) {
    const cs = spec.chestScale;
    const ws = spec.waistScale;
    const hs = spec.hipScale || ws;
    const isDress = spec.bottomStyle === "miniDress";
    const isAline = spec.key === "bfyri";

    const rings = isDress ? [
        { x: 0, y: 0.635, z: 0.004, rx: (isAline ? 0.224 : 0.21) * hs, rz: (isAline ? 0.174 : 0.168) * hs, v: 0.02, bones: [[0, 1.0]] },
        { x: 0, y: 0.755, z: 0.005, rx: 0.208 * hs, rz: 0.152 * hs, v: 0.18, bones: [[0, 0.92], [1, 0.08]] },
        { x: 0, y: 0.89, z: 0.006, rx: 0.19 * hs, rz: 0.132 * hs, v: 0.36, bones: [[0, 0.6], [1, 0.4]] },
        { x: 0, y: 1.045, z: 0.008, rx: 0.168 * ws, rz: 0.114 * ws, v: 0.54, bones: [[1, 0.78], [2, 0.22]] },
        { x: 0, y: 1.225, z: 0.014, rx: 0.202 * cs, rz: 0.138 * cs, v: 0.74, bones: [[1, 0.2], [2, 0.8]] },
        { x: 0, y: 1.355, z: 0.002, rx: 0.184 * cs, rz: 0.106 * cs, v: 0.88, bones: [[2, 1.0]] },
        { x: 0, y: 1.425, z: -0.002, rx: 0.126 * cs, rz: 0.086 * cs, v: 0.95, bones: [[2, 0.92], [3, 0.08]] },
        { x: 0, y: 1.462, z: -0.004, rx: 0.072, rz: 0.07, v: 0.99, bones: [[2, 0.75], [3, 0.25]] }
    ] : [
        { x: 0, y: 0.835, z: 0.004, rx: 0.184 * hs, rz: 0.122 * hs, v: 0.03, bones: [[0, 0.85], [1, 0.15]] },
        { x: 0, y: 0.955, z: 0.008, rx: 0.168 * ws, rz: 0.114 * ws, v: 0.24, bones: [[0, 0.35], [1, 0.65]] },
        { x: 0, y: 1.09, z: 0.01, rx: 0.182 * cs, rz: 0.122 * cs, v: 0.46, bones: [[1, 0.72], [2, 0.28]] },
        { x: 0, y: 1.235, z: 0.015, rx: 0.204 * cs, rz: 0.14 * cs, v: 0.7, bones: [[1, 0.2], [2, 0.8]] },
        { x: 0, y: 1.355, z: 0.002, rx: 0.188 * cs, rz: 0.108 * cs, v: 0.87, bones: [[2, 1.0]] },
        { x: 0, y: 1.425, z: -0.002, rx: 0.13 * cs, rz: 0.088 * cs, v: 0.95, bones: [[2, 0.92], [3, 0.08]] },
        { x: 0, y: 1.462, z: -0.004, rx: 0.074, rz: 0.072, v: 0.99, bones: [[2, 0.75], [3, 0.25]] }
    ];

    const bustRow = isDress ? 4 : 3;
    const raw = createSkinnedLoft(rings, 20, (r, ring, sx, sz) => {
        if (r === bustRow && sz > 0.25) {
            const bust = Math.exp(-Math.pow((Math.abs(sx) - 0.36) * 3.8, 2)) * 0.018;
            return { rz: ring.rz + bust };
        }
        return null;
    });
    const out = finalizePart(raw, NPC_UV_REGIONS.torso);
    raw.dispose();
    return out;
}

function buildFemaleNeckParts(spec, createSkinnedLoft, finalizePart) {
    const parts = [];
    if (spec.collarStyle === "choker") {
        const chokerRaw = createSkinnedLoft([
            { x: 0, y: 1.452, z: 0.004, rx: 0.064, rz: 0.064, v: 0.1, bones: [[2, 0.65], [3, 0.35]] },
            { x: 0, y: 1.498, z: 0.005, rx: 0.063, rz: 0.063, v: 0.9, bones: [[2, 0.35], [3, 0.65]] }
        ], 16);
        parts.push(finalizePart(chokerRaw, NPC_UV_REGIONS.trim));
        chokerRaw.dispose();
    } else if (spec.collarStyle === "goldChain") {
        const chain = new THREE.TorusGeometry(0.068, 0.0055, 8, 20);
        chain.rotateX(Math.PI * 0.5 + 0.18);
        chain.translate(0, 1.438, 0.012);
        parts.push(finalizePart(chain, NPC_UV_REGIONS.trim, 2));
        chain.dispose();
    } else if (spec.collarStyle === "mockNeck") {
        const neckRaw = createSkinnedLoft([
            { x: 0, y: 1.445, z: 0.002, rx: 0.068, rz: 0.068, v: 0.84, bones: [[2, 0.7], [3, 0.3]] },
            { x: 0, y: 1.515, z: 0.005, rx: 0.06, rz: 0.06, v: 0.94, bones: [[2, 0.25], [3, 0.75]] }
        ], 16);
        parts.push(finalizePart(neckRaw, NPC_UV_REGIONS.torso));
        neckRaw.dispose();
    }
    return parts;
}

function buildFemaleArm(spec, isLeft, createSkinnedLoft, finalizePart) {
    const parts = [];
    const s = isLeft ? 1 : -1;
    const armBone = isLeft ? 9 : 5;
    const foreBone = isLeft ? 10 : 6;
    const handBone = isLeft ? 11 : 7;
    const cs = spec.chestScale;

    const pts = [
        { x: s * 0.132 * cs, y: 1.372, z: -0.004, rx: 0.05 * cs, rz: 0.054 * cs, v: 0.98, b: [[2, 0.9], [armBone, 0.1]] },
        { x: s * 0.178 * cs, y: 1.35, z: -0.006, rx: 0.052 * cs, rz: 0.056 * cs, v: 0.84, b: [[2, 0.45], [armBone, 0.55]] },
        { x: s * 0.21 * cs, y: 1.28, z: -0.008, rx: 0.048 * cs, rz: 0.05 * cs, v: 0.68, b: [[armBone, 0.92], [2, 0.08]] },
        { x: s * 0.232 * cs, y: 1.195, z: -0.007, rx: 0.044 * cs, rz: 0.046 * cs, v: 0.52, b: [[armBone, 0.85], [foreBone, 0.15]] },
        { x: s * 0.244 * cs, y: 1.125, z: -0.004, rx: 0.042 * cs, rz: 0.044 * cs, v: 0.42, b: [[armBone, 0.48], [foreBone, 0.52]] },
        { x: s * 0.256 * cs, y: 1.045, z: 0.005, rx: 0.038 * cs, rz: 0.04 * cs, v: 0.28, b: [[foreBone, 0.9], [armBone, 0.1]] },
        { x: s * 0.264 * cs, y: 0.96, z: 0.014, rx: 0.032 * cs, rz: 0.034 * cs, v: 0.12, b: [[foreBone, 1.0]] },
        { x: s * 0.27 * cs, y: 0.912, z: 0.02, rx: 0.028 * cs, rz: 0.03 * cs, v: 0.02, b: [[foreBone, 0.8], [handBone, 0.2]] }
    ];
    const rings = pts.map((p) => ({ x: p.x, y: p.y, z: p.z, rx: p.rx, rz: p.rz, v: p.v, bones: p.b }));
    const raw = createSkinnedLoft(rings, 14);
    parts.push(finalizePart(raw, NPC_UV_REGIONS.sleeve));
    raw.dispose();

    const wristType = isLeft ? spec.wristLeft : spec.wristRight;
    if (wristType && wristType !== "none") {
        const isCuff = wristType === "cuff";
        const bandH = isCuff ? 0.052 : 0.018;
        const bandR = (isCuff ? 0.038 : 0.035) * cs;
        const band = new THREE.CylinderGeometry(bandR, bandR * 0.95, bandH, 12);
        band.translate(s * 0.266 * cs, isCuff ? 0.946 : 0.934, 0.016);
        parts.push(finalizePart(band, NPC_UV_REGIONS.trim, foreBone));
        band.dispose();
    }
    return parts;
}

function buildFemaleLegs(spec, createSkinnedLoft, finalizePart) {
    const parts = [];
    const hs = spec.hipScale || spec.waistScale;
    const ls = spec.legScale;
    const isJeans = spec.bottomStyle === "jeans";

    const pelvisRaw = createSkinnedLoft([
        { x: 0, y: 0.725, z: -0.002, rx: 0.172 * hs, rz: 0.114 * hs, v: 0.76, bones: [[0, 1.0]] },
        { x: 0, y: 0.88, z: 0.004, rx: 0.184 * hs, rz: 0.122 * hs, v: 0.98, bones: [[0, 1.0]] }
    ], 18);
    parts.push(finalizePart(pelvisRaw, NPC_UV_REGIONS.pants));
    pelvisRaw.dispose();

    for (const isLeft of [false, true]) {
        const s = isLeft ? 1 : -1;
        const thighBone = isLeft ? 15 : 12;
        const shinBone = isLeft ? 16 : 13;
        const footBone = isLeft ? 17 : 14;
        const xPos = s * 0.098;
        const legRings = isJeans ? [
            { x: xPos, y: 0.068, z: 0.004, rx: 0.082 * ls, rz: 0.09 * ls, v: 0.02, bones: [[shinBone, 0.85], [footBone, 0.15]] },
            { x: xPos, y: 0.12, z: 0.0, rx: 0.078 * ls, rz: 0.086 * ls, v: 0.09, bones: [[shinBone, 1.0]] },
            { x: xPos, y: 0.29, z: -0.004, rx: 0.078 * ls, rz: 0.084 * ls, v: 0.3, bones: [[shinBone, 1.0]] },
            { x: xPos, y: 0.45, z: 0.003, rx: 0.076 * ls, rz: 0.082 * ls, v: 0.49, bones: [[shinBone, 0.82], [thighBone, 0.18]] },
            { x: xPos, y: 0.51, z: 0.004, rx: 0.08 * ls, rz: 0.086 * ls, v: 0.57, bones: [[thighBone, 0.52], [shinBone, 0.48]] },
            { x: xPos, y: 0.66, z: 0.002, rx: 0.092 * ls, rz: 0.098 * ls, v: 0.74, bones: [[thighBone, 0.9], [0, 0.1]] },
            { x: xPos * 0.92, y: 0.84, z: 0.0, rx: 0.096 * hs, rz: 0.102 * hs, v: 0.95, bones: [[0, 0.72], [thighBone, 0.28]] }
        ] : [
            { x: xPos, y: 0.086, z: -0.002, rx: 0.044 * ls, rz: 0.046 * ls, v: 0.03, bones: [[shinBone, 0.85], [footBone, 0.15]] },
            { x: xPos, y: 0.16, z: -0.004, rx: 0.052 * ls, rz: 0.056 * ls, v: 0.14, bones: [[shinBone, 1.0]] },
            { x: xPos, y: 0.31, z: -0.008, rx: 0.066 * ls, rz: 0.072 * ls, v: 0.32, bones: [[shinBone, 1.0]] },
            { x: xPos, y: 0.46, z: 0.003, rx: 0.06 * ls, rz: 0.064 * ls, v: 0.5, bones: [[shinBone, 0.82], [thighBone, 0.18]] },
            { x: xPos, y: 0.52, z: 0.004, rx: 0.066 * ls, rz: 0.07 * ls, v: 0.58, bones: [[thighBone, 0.52], [shinBone, 0.48]] },
            { x: xPos, y: 0.67, z: 0.002, rx: 0.082 * ls, rz: 0.088 * ls, v: 0.75, bones: [[thighBone, 0.9], [0, 0.1]] },
            { x: xPos * 0.92, y: 0.83, z: 0.0, rx: 0.09 * hs, rz: 0.094 * hs, v: 0.94, bones: [[0, 0.72], [thighBone, 0.28]] }
        ];
        const legRaw = createSkinnedLoft(legRings, 14);
        parts.push(finalizePart(legRaw, NPC_UV_REGIONS.pants));
        legRaw.dispose();
    }
    return parts;
}

function buildFemaleHeadAndHair(spec, createSkinnedLoft, finalizePart) {
    const parts = [];
    const headRings = [
        { y: 1.445, x: 0, z: 0.004, rx: 0.05, rz: 0.052, bones: [[2, 0.45], [3, 0.55]] },
        { y: 1.515, x: 0, z: 0.009, rx: 0.048, rz: 0.052, bones: [[3, 1.0]] },
        { y: 1.545, x: 0, z: 0.019, rx: 0.06, rz: 0.072, bones: [[3, 1.0]] },
        { y: 1.586, x: 0, z: 0.017, rx: 0.074, rz: 0.084, bones: [[3, 1.0]] },
        { y: 1.626, x: 0, z: 0.015, rx: 0.082, rz: 0.09, bones: [[3, 1.0]] },
        { y: 1.666, x: 0, z: 0.011, rx: 0.084, rz: 0.092, bones: [[3, 1.0]] },
        { y: 1.708, x: 0, z: 0.005, rx: 0.076, rz: 0.084, bones: [[3, 1.0]] },
        { y: 1.744, x: 0, z: -0.002, rx: 0.042, rz: 0.052, bones: [[3, 1.0]] },
        { y: 1.756, x: 0, z: -0.006, rx: 0.006, rz: 0.008, bones: [[3, 1.0]] }
    ];

    const headRaw = createSkinnedLoft(headRings, 20, (r, ring, sx, sz) => {
        if (r >= 2 && r <= 5 && sz > 0) {
            const center = Math.exp(-Math.pow(sx * 4.6, 2));
            if (r === 2) return { rx: ring.rx * 0.84, rz: ring.rz + center * 0.008 };
            if (r === 3) return { rz: ring.rz + center * 0.008 };
            if (r === 4) return { rz: ring.rz + Math.exp(-Math.pow(sx * 7.5, 2)) * 0.014 };
            if (r === 5) return { rz: ring.rz + center * 0.005 };
        }
        return null;
    });
    const uvAttr = headRaw.attributes.uv;
    const posAttr = headRaw.attributes.position;
    for (let i = 0; i < uvAttr.count; i += 1) {
        const py = posAttr.getY(i);
        const vNorm = Math.max(0.02, Math.min(0.98, (py - 1.445) / (1.756 - 1.445)));
        uvAttr.setY(i, vNorm);
    }
    uvAttr.needsUpdate = true;
    parts.push(finalizePart(headRaw, NPC_UV_REGIONS.face));
    headRaw.dispose();

    const style = spec.hairStyle;
    const hairCrown = new THREE.SphereGeometry(0.095, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
    hairCrown.scale(0.95, 1.02, 1.06);
    hairCrown.translate(0, 1.668, -0.002);
    parts.push(finalizePart(hairCrown, style === "headbandLong" ? NPC_UV_REGIONS.trim : NPC_UV_REGIONS.hair, 3));
    hairCrown.dispose();

    if (style === "longStraight" || style === "headbandLong") {
        const backCurtain = new THREE.CylinderGeometry(0.092, 0.108, 0.34, 14, 1, true, Math.PI * 0.45, Math.PI * 1.1);
        backCurtain.translate(0, 1.495, -0.018);
        parts.push(finalizePart(backCurtain, NPC_UV_REGIONS.hair, 3));
        backCurtain.dispose();
    } else if (style === "bluntBob" || style === "bluntBobLong") {
        const len = style === "bluntBobLong" ? 0.24 : 0.175;
        const bobY = style === "bluntBobLong" ? 1.545 : 1.578;
        const bob = new THREE.CylinderGeometry(0.092, 0.096, len, 14, 1, true, Math.PI * 0.42, Math.PI * 1.16);
        bob.translate(0, bobY, -0.008);
        parts.push(finalizePart(bob, NPC_UV_REGIONS.hair, 3));
        bob.dispose();
    } else if (style === "lowBun") {
        const nape = new THREE.CylinderGeometry(0.086, 0.074, 0.105, 12, 1, true, Math.PI * 0.52, Math.PI * 0.96);
        nape.translate(0, 1.615, -0.008);
        parts.push(finalizePart(nape, NPC_UV_REGIONS.hair, 3));
        nape.dispose();

        const bun = new THREE.SphereGeometry(0.052, 12, 10);
        bun.scale(1.05, 0.92, 0.96);
        bun.translate(0, 1.592, -0.106);
        parts.push(finalizePart(bun, NPC_UV_REGIONS.hair, 3));
        bun.dispose();
    } else if (style === "ponytail") {
        const nape = new THREE.CylinderGeometry(0.086, 0.074, 0.105, 12, 1, true, Math.PI * 0.52, Math.PI * 0.96);
        nape.translate(0, 1.615, -0.008);
        parts.push(finalizePart(nape, NPC_UV_REGIONS.hair, 3));
        nape.dispose();

        const tail = new THREE.ConeGeometry(0.038, 0.16, 10);
        tail.rotateX(Math.PI + 0.24);
        tail.translate(0, 1.555, -0.114);
        parts.push(finalizePart(tail, NPC_UV_REGIONS.hair, 3));
        tail.dispose();
    }
    return parts;
}

function buildFemaleHandsAndShoes(spec, finalizePart) {
    const parts = [];
    const cs = spec.chestScale;
    const isBoot = spec.shoeStyle === "boot";
    const hasStrap = spec.shoeStyle === "ankleStrapHeel";

    for (const isLeft of [false, true]) {
        const s = isLeft ? 1 : -1;
        const handBone = isLeft ? 11 : 7;
        const footBone = isLeft ? 17 : 14;

        const palm = new THREE.CapsuleGeometry(0.023, 0.048, 3, 8);
        palm.scale(0.74, 1.0, 1.02);
        palm.translate(s * 0.27 * cs, 0.876, 0.022);
        parts.push(finalizePart(palm, NPC_UV_REGIONS.hand, handBone));
        palm.dispose();

        const fx = s * 0.098;
        if (isBoot) {
            const bootBody = new THREE.CapsuleGeometry(0.04, 0.132, 4, 10);
            bootBody.rotateX(Math.PI * 0.5);
            bootBody.scale(0.92, 0.62, 1.0);
            bootBody.translate(fx, 0.032, 0.042);
            parts.push(finalizePart(bootBody, NPC_UV_REGIONS.shoe, footBone));
            bootBody.dispose();

            const bootAnkle = new THREE.CylinderGeometry(0.04, 0.044, 0.058, 10);
            bootAnkle.translate(fx, 0.058, -0.006);
            parts.push(finalizePart(bootAnkle, NPC_UV_REGIONS.shoe, footBone));
            bootAnkle.dispose();
        } else {
            const vamp = new THREE.CapsuleGeometry(0.034, 0.116, 4, 10);
            vamp.rotateX(Math.PI * 0.5);
            vamp.scale(0.86, 0.54, 1.0);
            vamp.translate(fx, 0.024, 0.046);
            parts.push(finalizePart(vamp, NPC_UV_REGIONS.shoe, footBone));
            vamp.dispose();

            const heelStem = new THREE.CylinderGeometry(0.011, 0.008, 0.066, 8);
            heelStem.translate(fx, 0.035, -0.026);
            parts.push(finalizePart(heelStem, NPC_UV_REGIONS.shoe, footBone));
            heelStem.dispose();

            const heelCup = new THREE.CylinderGeometry(0.033, 0.03, 0.048, 10);
            heelCup.translate(fx, 0.068, -0.012);
            parts.push(finalizePart(heelCup, NPC_UV_REGIONS.shoe, footBone));
            heelCup.dispose();

            if (hasStrap) {
                const strap = new THREE.TorusGeometry(0.036, 0.0055, 6, 14);
                strap.rotateX(Math.PI * 0.5);
                strap.translate(fx, 0.104, -0.002);
                parts.push(finalizePart(strap, NPC_UV_REGIONS.shoe, footBone));
                strap.dispose();
            }
        }
    }
    return parts;
}

export function buildFemaleArchetypeParts(spec, createSkinnedLoft, finalizePart) {
    return [
        buildFemaleTorso(spec, createSkinnedLoft, finalizePart),
        ...buildFemaleNeckParts(spec, createSkinnedLoft, finalizePart),
        ...buildFemaleArm(spec, false, createSkinnedLoft, finalizePart),
        ...buildFemaleArm(spec, true, createSkinnedLoft, finalizePart),
        ...buildFemaleLegs(spec, createSkinnedLoft, finalizePart),
        ...buildFemaleHeadAndHair(spec, createSkinnedLoft, finalizePart),
        ...buildFemaleHandsAndShoes(spec, finalizePart)
    ];
}

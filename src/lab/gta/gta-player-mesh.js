import * as THREE from "three";
import { PLAYER_SKIN } from "./gta-player-specs.js";
import { createPlayerCharacterTextures } from "./gta-player-textures.js";

const BODY_BONE_INDEX = Object.freeze({ hips: 0, spine: 1, chest: 2, head: 3 });

function resolveRingBones(list, sideRoles = null) {
    return list.map(([role, w]) => [sideRoles && role in sideRoles ? sideRoles[role] : BODY_BONE_INDEX[role], w]);
}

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

function createSkinnedLoft(rings, radialSegs = 20, shapeFn = null) {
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
            if (ascendingY) {
                indices.push(a, b, d, b, e, d);
            } else {
                indices.push(a, d, b, b, d, e);
            }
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

function buildHoodCowlGeometry() {
    const rows = [
        { y: 1.39, cx: 0, cz: -0.004, rx: 0.16, rz: 0.128, gapHalf: 0.28, b: [[2, 0.85], [3, 0.15]] },
        { y: 1.45, cx: 0, cz: -0.005, rx: 0.155, rz: 0.136, gapHalf: 0.42, b: [[2, 0.55], [3, 0.45]] },
        { y: 1.52, cx: 0, cz: 0.0, rx: 0.148, rz: 0.142, gapHalf: 0.62, b: [[2, 0.2], [3, 0.8]] },
        { y: 1.60, cx: 0, cz: 0.008, rx: 0.144, rz: 0.146, gapHalf: 0.72, b: [[3, 1.0]] },
        { y: 1.685, cx: 0, cz: 0.015, rx: 0.14, rz: 0.15, gapHalf: 0.6, b: [[3, 1.0]] },
        { y: 1.758, cx: 0, cz: 0.014, rx: 0.122, rz: 0.148, gapHalf: 0.3, b: [[3, 1.0]] },
        { y: 1.798, cx: 0, cz: -0.014, rx: 0.072, rz: 0.108, gapHalf: 0.0, b: [[3, 1.0]] },
        { y: 1.815, cx: 0, cz: -0.048, rx: 0, rz: 0, gapHalf: 0.0, b: [[3, 1.0]] }
    ];

    const uSteps = 20;
    const vertsPerRow = uSteps + 1;
    const totalPerShell = rows.length * vertsPerRow;
    const positions = new Float32Array(totalPerShell * 2 * 3);
    const uvs = new Float32Array(totalPerShell * 2 * 2);
    const skinIdx = new Uint16Array(totalPerShell * 2 * 4);
    const skinW = new Float32Array(totalPerShell * 2 * 4);

    for (let layer = 0; layer < 2; layer += 1) {
        const baseOffset = layer * totalPerShell;
        for (let r = 0; r < rows.length; r += 1) {
            const row = rows[r];
            const { idx, w } = normalizeWeights(row.b);
            const span = Math.PI * 2 - row.gapHalf * 2;
            const startAng = Math.PI * 0.5 + row.gapHalf;
            for (let u = 0; u <= uSteps; u += 1) {
                const frac = u / uSteps;
                const ang = startAng + frac * span;
                const nx = Math.cos(ang);
                const nz = Math.sin(ang);
                const edgeBlend = Math.sin(frac * Math.PI);
                const inset = layer === 0 ? 0 : -0.015 * (0.25 + 0.75 * edgeBlend);
                const backRidge = Math.max(0, -nz) * 0.012 * Math.exp(-Math.pow(nx * 3.5, 2));
                const isApex = row.rx <= 0;
                const rx = isApex ? 0 : Math.max(0.004, row.rx + inset);
                const rz = isApex ? 0 : Math.max(0.004, row.rz + inset + backRidge);
                const dy = layer === 1 && r >= 5 ? -0.011 * (isApex ? 1 : edgeBlend) : 0;
                const vi = baseOffset + r * vertsPerRow + u;
                positions[vi * 3] = row.cx + nx * rx;
                positions[vi * 3 + 1] = row.y + dy;
                positions[vi * 3 + 2] = row.cz + nz * rz;
                uvs[vi * 2] = frac;
                uvs[vi * 2 + 1] = 0.28 + 0.64 * (r / (rows.length - 1));
                for (let k = 0; k < 4; k += 1) {
                    skinIdx[vi * 4 + k] = idx[k];
                    skinW[vi * 4 + k] = w[k];
                }
            }
        }
    }

    const outerIndices = [];
    const innerIndices = [];
    for (let r = 0; r < rows.length - 1; r += 1) {
        for (let u = 0; u < uSteps; u += 1) {
            const a = r * vertsPerRow + u;
            const b = a + 1;
            const d = (r + 1) * vertsPerRow + u;
            const e = d + 1;
            outerIndices.push(a, d, b, b, d, e);

            const ia = totalPerShell + a;
            const ib = totalPerShell + b;
            const id = totalPerShell + d;
            const ie = totalPerShell + e;
            innerIndices.push(ia, ib, id, ib, ie, id);
        }
    }

    for (let r = 0; r < rows.length - 1; r += 1) {
        const oL0 = r * vertsPerRow;
        const oL1 = (r + 1) * vertsPerRow;
        const iL0 = totalPerShell + oL0;
        const iL1 = totalPerShell + oL1;
        outerIndices.push(oL0, iL0, oL1, iL0, iL1, oL1);

        const oR0 = r * vertsPerRow + uSteps;
        const oR1 = (r + 1) * vertsPerRow + uSteps;
        const iR0 = totalPerShell + oR0;
        const iR1 = totalPerShell + oR1;
        outerIndices.push(oR0, oR1, iR0, iR0, oR1, iR1);
    }

    const buildPart = (tris) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(positions.slice(), 3));
        g.setAttribute("uv", new THREE.BufferAttribute(uvs.slice(), 2));
        g.setAttribute("skinIndex", new THREE.BufferAttribute(skinIdx.slice(), 4));
        g.setAttribute("skinWeight", new THREE.BufferAttribute(skinW.slice(), 4));
        g.setIndex(tris);
        g.computeVertexNormals();
        return g;
    };

    return { outerGeo: buildPart(outerIndices), innerGeo: buildPart(innerIndices) };
}

function buildSculptedHeadGeometry() {
    const rings = [
        { y: 1.46, x: 0, z: 0.005, rx: 0.06, rz: 0.062, bones: [[2, 0.45], [3, 0.55]] },
        { y: 1.52, x: 0, z: 0.01, rx: 0.056, rz: 0.06, bones: [[3, 1.0]] },
        { y: 1.545, x: 0, z: 0.022, rx: 0.068, rz: 0.082, bones: [[3, 1.0]] },
        { y: 1.585, x: 0, z: 0.02, rx: 0.084, rz: 0.094, bones: [[3, 1.0]] },
        { y: 1.625, x: 0, z: 0.018, rx: 0.09, rz: 0.1, bones: [[3, 1.0]] },
        { y: 1.665, x: 0, z: 0.014, rx: 0.092, rz: 0.102, bones: [[3, 1.0]] },
        { y: 1.71, x: 0, z: 0.008, rx: 0.085, rz: 0.095, bones: [[3, 1.0]] },
        { y: 1.745, x: 0, z: 0.0, rx: 0.052, rz: 0.064, bones: [[3, 1.0]] },
        { y: 1.755, x: 0, z: -0.005, rx: 0.006, rz: 0.008, bones: [[3, 1.0]] }
    ];

    const geo = createSkinnedLoft(rings, 24, (r, ring, sx, sz) => {
        if (r >= 2 && r <= 5 && sz > 0) {
            const centerFocus = Math.exp(-Math.pow(sx * 4.5, 2));
            if (r === 2) {
                return { rx: ring.rx * 0.86, rz: ring.rz + centerFocus * 0.01 };
            }
            if (r === 3) {
                return { rz: ring.rz + centerFocus * 0.01 };
            }
            if (r === 4) {
                const nose = Math.exp(-Math.pow(sx * 7.2, 2)) * 0.018;
                return { rz: ring.rz + nose };
            }
            if (r === 5) {
                return { rz: ring.rz + centerFocus * 0.006 };
            }
        }
        return null;
    });

    const uvAttr = geo.attributes.uv;
    const posAttr = geo.attributes.position;
    for (let i = 0; i < uvAttr.count; i += 1) {
        const py = posAttr.getY(i);
        const vNorm = Math.max(0.02, Math.min(0.98, (py - 1.46) / (1.755 - 1.46)));
        uvAttr.setY(i, vNorm);
    }
    uvAttr.needsUpdate = true;
    return geo;
}

function buildHandMesh(skinMat, isLeft) {
    const handGroup = new THREE.Group();
    const s = isLeft ? 1 : -1;

    const palmGeo = new THREE.CylinderGeometry(0.032, 0.026, 0.078, 10);
    palmGeo.scale(0.56, 1, 1.08);
    palmGeo.translate(s * 0.002, -0.04, 0.006);
    const palm = new THREE.Mesh(palmGeo, skinMat);
    palm.castShadow = true;
    handGroup.add(palm);

    const fingerOffsets = [-0.022, -0.007, 0.008, 0.022];
    for (let i = 0; i < fingerOffsets.length; i += 1) {
        const fz = fingerOffsets[i];
        const fl = i === 1 || i === 2 ? 0.062 : (i === 0 ? 0.056 : 0.048);
        const fGeo = new THREE.CapsuleGeometry(0.0085, fl, 3, 6);
        const finger = new THREE.Mesh(fGeo, skinMat);
        finger.position.set(s * -0.008, -0.092, 0.008 + fz);
        finger.rotation.z = s * 0.24;
        finger.castShadow = true;
        handGroup.add(finger);
    }

    const thumbGeo = new THREE.CapsuleGeometry(0.0095, 0.04, 3, 6);
    const thumb = new THREE.Mesh(thumbGeo, skinMat);
    thumb.position.set(s * -0.006, -0.048, 0.04);
    thumb.rotation.set(0.42, 0, s * 0.35);
    thumb.castShadow = true;
    handGroup.add(thumb);

    return handGroup;
}

function buildSneakerMesh(upperMat, soleMat) {
    const shoe = new THREE.Group();

    const soleGeo = new THREE.CapsuleGeometry(0.056, 0.145, 4, 10);
    soleGeo.rotateX(Math.PI * 0.5);
    soleGeo.scale(1.06, 0.44, 1.0);
    soleGeo.translate(0, -0.062, 0.048);
    const sole = new THREE.Mesh(soleGeo, soleMat);
    sole.castShadow = true;
    sole.receiveShadow = true;
    shoe.add(sole);

    const toeCapGeo = new THREE.SphereGeometry(0.058, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    toeCapGeo.scale(1.0, 0.65, 1.15);
    toeCapGeo.translate(0, -0.05, 0.115);
    const toeCap = new THREE.Mesh(toeCapGeo, soleMat);
    toeCap.castShadow = true;
    shoe.add(toeCap);

    const bodyGeo = new THREE.CapsuleGeometry(0.053, 0.125, 5, 10);
    bodyGeo.rotateX(Math.PI * 0.5);
    bodyGeo.scale(1.0, 0.72, 1.0);
    bodyGeo.translate(0, -0.032, 0.036);
    const body = new THREE.Mesh(bodyGeo, upperMat);
    body.castShadow = true;
    shoe.add(body);

    const collarGeo = new THREE.CylinderGeometry(0.052, 0.056, 0.075, 10);
    collarGeo.scale(1.0, 1, 1.16);
    collarGeo.translate(0, -0.008, -0.012);
    const collar = new THREE.Mesh(collarGeo, upperMat);
    collar.castShadow = true;
    shoe.add(collar);

    return shoe;
}

function buildSleeveRings(isLeft) {
    const s = isLeft ? 1 : -1;
    const armBone = isLeft ? 9 : 5;
    const foreBone = isLeft ? 10 : 6;
    const handBone = isLeft ? 11 : 7;
    const pts = [
        { x: s * 0.145, y: 1.385, z: -0.004, rx: 0.068, rz: 0.082, v: 0.9, b: [[2, 0.9], [armBone, 0.1]] },
        { x: s * 0.195, y: 1.365, z: -0.006, rx: 0.072, rz: 0.082, v: 0.8, b: [[2, 0.45], [armBone, 0.55]] },
        { x: s * 0.232, y: 1.3, z: -0.008, rx: 0.074, rz: 0.08, v: 0.66, b: [[armBone, 0.92], [2, 0.08]] },
        { x: s * 0.256, y: 1.215, z: -0.008, rx: 0.074, rz: 0.078, v: 0.52, b: [[armBone, 0.85], [foreBone, 0.15]] },
        { x: s * 0.27, y: 1.14, z: -0.005, rx: 0.072, rz: 0.076, v: 0.38, b: [[armBone, 0.48], [foreBone, 0.52]] },
        { x: s * 0.282, y: 1.045, z: 0.006, rx: 0.068, rz: 0.072, v: 0.22, b: [[foreBone, 0.9], [armBone, 0.1]] },
        { x: s * 0.292, y: 0.955, z: 0.015, rx: 0.06, rz: 0.062, v: 0.1, b: [[foreBone, 1.0]] },
        { x: s * 0.298, y: 0.912, z: 0.02, rx: 0.045, rz: 0.045, v: 0.02, b: [[foreBone, 0.8], [handBone, 0.2]] }
    ];
    return pts.map((p) => ({
        x: p.x,
        y: p.y,
        z: p.z,
        rx: p.rx,
        rz: p.rz,
        v: p.v,
        bones: p.b
    }));
}

function buildPantLegRings(isLeft) {
    const s = isLeft ? 1 : -1;
    const sideRoles = {
        thigh: isLeft ? 15 : 12,
        shin: isLeft ? 16 : 13,
        foot: isLeft ? 17 : 14
    };
    return PLAYER_SKIN.pantLegRings.map((ring) => ({
        x: s * PLAYER_SKIN.pantLegX * ring.xScale,
        y: ring.y,
        z: ring.z,
        rx: ring.rx,
        rz: ring.rz,
        v: ring.v,
        bones: resolveRingBones(ring.bones, sideRoles)
    }));
}

function buildBaseballCapMesh(crownMat, brimMat, ownedGeos) {
    const cap = PLAYER_SKIN.cap;
    const group = new THREE.Group();

    const crownGeo = new THREE.SphereGeometry(cap.crownRadius, 22, 12, 0, Math.PI * 2, 0, Math.PI * cap.crownThetaFraction);
    crownGeo.scale(cap.crownScale[0], cap.crownScale[1], cap.crownScale[2]);
    crownGeo.translate(cap.crownCenter[0], cap.crownCenter[1], cap.crownCenter[2]);

    const brimGeo = new THREE.CylinderGeometry(1, 1, cap.brimThickness, 24, 1, false, -Math.PI * 0.5, Math.PI);
    brimGeo.scale(cap.brimHalfWidth, 1, cap.brimLength);
    const brimPos = brimGeo.attributes.position;
    for (let i = 0; i < brimPos.count; i += 1) {
        const bx = brimPos.getX(i);
        brimPos.setY(i, brimPos.getY(i) - cap.brimCurve * bx * bx);
    }
    brimPos.needsUpdate = true;
    brimGeo.computeVertexNormals();
    brimGeo.rotateX(cap.brimTilt);
    brimGeo.translate(0, cap.brimY, cap.brimBackZ);
    ownedGeos.push(crownGeo, brimGeo);

    const crown = new THREE.Mesh(crownGeo, crownMat);
    crown.castShadow = true;
    const brim = new THREE.Mesh(brimGeo, brimMat);
    brim.castShadow = true;
    group.add(crown, brim);
    return group;
}

export function buildWmydrugCharacterRig() {
    const textures = createPlayerCharacterTextures();
    const palette = PLAYER_SKIN.palette;
    const ownedGeos = [];
    const ownedMats = [];
    const group = new THREE.Group();

    const hoodieMat = new THREE.MeshStandardMaterial({
        map: textures.hoodieMap,
        bumpMap: textures.bumpMap,
        bumpScale: 0.006,
        color: textures.hoodieMap ? 0xffffff : palette.hoodieMid,
        roughness: 0.86,
        metalness: 0.02
    });
    const sleeveHoodMat = new THREE.MeshStandardMaterial({
        map: textures.sleeveMap,
        bumpMap: textures.bumpMap,
        bumpScale: 0.006,
        color: textures.sleeveMap ? 0xffffff : palette.hoodieMid,
        roughness: 0.86,
        metalness: 0.02
    });
    const hoodMat = new THREE.MeshStandardMaterial({
        map: textures.hoodMap,
        bumpMap: textures.bumpMap,
        bumpScale: 0.006,
        color: textures.hoodMap ? 0xffffff : palette.hoodieMid,
        roughness: 0.86,
        metalness: 0.02
    });
    const hoodInnerMat = new THREE.MeshStandardMaterial({
        color: palette.hoodInner,
        roughness: 0.94,
        metalness: 0.0
    });
    const drawstringMat = new THREE.MeshStandardMaterial({
        color: palette.drawstring,
        roughness: 0.8,
        metalness: 0.0
    });
    const teeMat = new THREE.MeshStandardMaterial({
        color: palette.tee,
        roughness: 0.86,
        metalness: 0.0
    });
    const denimMat = new THREE.MeshStandardMaterial({
        map: textures.denimMap,
        bumpMap: textures.bumpMap,
        bumpScale: 0.008,
        color: textures.denimMap ? 0xffffff : palette.jeansMid,
        roughness: 0.88,
        metalness: 0.02
    });
    const pelvisDenimMat = new THREE.MeshStandardMaterial({
        map: textures.pelvisDenimMap,
        bumpMap: textures.bumpMap,
        bumpScale: 0.008,
        color: textures.pelvisDenimMap ? 0xffffff : palette.jeansMid,
        roughness: 0.88,
        metalness: 0.02
    });
    const capCrownMat = new THREE.MeshStandardMaterial({
        map: textures.capMap,
        bumpMap: textures.bumpMap,
        bumpScale: 0.006,
        color: textures.capMap ? 0xffffff : palette.capCrown,
        roughness: 0.82
    });
    const capBrimMat = new THREE.MeshStandardMaterial({
        color: palette.capBrim,
        roughness: 0.78
    });
    const skinMat = new THREE.MeshStandardMaterial({
        map: textures.faceMap,
        color: textures.faceMap ? 0xffffff : palette.skinMid,
        roughness: 0.68,
        metalness: 0.02
    });
    const handSkinMat = new THREE.MeshStandardMaterial({
        color: palette.hand,
        roughness: 0.7,
        metalness: 0.02
    });
    const shoeUpperMat = new THREE.MeshStandardMaterial({
        map: textures.sneakerMap,
        color: textures.sneakerMap ? 0xffffff : palette.sneakerUpper,
        roughness: 0.6
    });
    const shoeSoleMat = new THREE.MeshStandardMaterial({
        color: palette.sneakerSole,
        roughness: 0.56
    });
    ownedMats.push(
        hoodieMat, sleeveHoodMat, hoodMat, hoodInnerMat, drawstringMat, teeMat, denimMat, pelvisDenimMat,
        capCrownMat, capBrimMat, skinMat, handSkinMat, shoeUpperMat, shoeSoleMat
    );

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

    const rThigh = makeBone("rThigh", -0.118, -0.03, 0, hips);
    const rShin = makeBone("rShin", 0, -0.39, 0, rThigh);
    const rFoot = makeBone("rFoot", 0, -0.39, 0, rShin);

    const lThigh = makeBone("lThigh", 0.118, -0.03, 0, hips);
    const lShin = makeBone("lShin", 0, -0.39, 0, lThigh);
    const lFoot = makeBone("lFoot", 0, -0.39, 0, lShin);

    group.add(hips);
    group.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(bones);

    const addSkinned = (geo, mat) => {
        ownedGeos.push(geo);
        const mesh = new THREE.SkinnedMesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        group.add(mesh);
        mesh.updateMatrixWorld(true);
        mesh.bind(skeleton, mesh.matrixWorld);
        return mesh;
    };

    const torsoGeo = createSkinnedLoft([
        { x: 0, y: PLAYER_SKIN.hoodieHemY, z: 0.005, rx: 0.214, rz: 0.142, v: 0.02, bones: [[0, 0.85], [1, 0.15]] },
        { x: 0, y: 0.945, z: 0.012, rx: 0.232, rz: 0.154, v: 0.12, bones: [[0, 0.4], [1, 0.6]] },
        { x: 0, y: 1.06, z: 0.018, rx: 0.238, rz: 0.16, v: 0.32, bones: [[1, 0.72], [2, 0.28]] },
        { x: 0, y: 1.22, z: 0.014, rx: 0.242, rz: 0.154, v: 0.58, bones: [[1, 0.25], [2, 0.75]] },
        { x: 0, y: 1.335, z: 0.004, rx: 0.236, rz: 0.136, v: 0.78, bones: [[2, 1.0]] },
        { x: 0, y: 1.4, z: -0.002, rx: 0.198, rz: 0.124, v: 0.88, bones: [[2, 1.0]] },
        { x: 0, y: 1.46, z: -0.004, rx: 0.135, rz: 0.118, v: 0.98, bones: [[2, 0.85], [3, 0.15]] }
    ], 24, (r, ring, sx, sz) => {
        if (sz > 0 && r >= 1 && r <= 3) {
            return { rz: ring.rz + Math.exp(-Math.pow(sx * 2.2, 2)) * 0.012 };
        }
        return null;
    });
    addSkinned(torsoGeo, hoodieMat);

    const teeGeo = createSkinnedLoft(PLAYER_SKIN.teeRings.map((ring) => ({
        x: 0,
        y: ring.y,
        z: ring.z,
        rx: ring.rx,
        rz: ring.rz,
        bones: resolveRingBones(ring.bones)
    })), 24, (r, _ring, sx, sz) => (r === 0 ? { dy: Math.sin(sx * 10.0 + sz * 5.0) * 0.004 } : null));
    addSkinned(teeGeo, teeMat);

    const pelvisGeo = createSkinnedLoft([
        { x: 0, y: 0.745, z: -0.002, rx: 0.184, rz: 0.122, v: 0.8, bones: [[0, 1.0]] },
        { x: 0, y: 0.855, z: 0.002, rx: 0.194, rz: 0.124, v: 0.96, bones: [[0, 1.0]] }
    ], 20);
    addSkinned(pelvisGeo, pelvisDenimMat);

    addSkinned(createSkinnedLoft(buildPantLegRings(false), 18), denimMat);
    addSkinned(createSkinnedLoft(buildPantLegRings(true), 18), denimMat);
    addSkinned(createSkinnedLoft(buildSleeveRings(false), 16), sleeveHoodMat);
    addSkinned(createSkinnedLoft(buildSleeveRings(true), 16), sleeveHoodMat);

    const { outerGeo, innerGeo } = buildHoodCowlGeometry();
    addSkinned(outerGeo, hoodMat);
    addSkinned(innerGeo, hoodInnerMat);

    addSkinned(buildSculptedHeadGeometry(), skinMat);

    head.add(buildBaseballCapMesh(capCrownMat, capBrimMat, ownedGeos));

    for (const s of [-1, 1]) {
        const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(s * 0.056, 0.15, 0.118),
            new THREE.Vector3(s * 0.042, 0.06, 0.14),
            new THREE.Vector3(s * 0.036, 0.0, 0.158),
            new THREE.Vector3(s * 0.033, -0.07, 0.184),
            new THREE.Vector3(s * 0.032, -0.13, 0.196)
        ]);
        const cordGeo = new THREE.TubeGeometry(curve, 16, 0.0065, 6, false);
        ownedGeos.push(cordGeo);
        const cord = new THREE.Mesh(cordGeo, drawstringMat);
        cord.castShadow = true;
        chest.add(cord);
    }

    rHand.add(buildHandMesh(handSkinMat, false));
    lHand.add(buildHandMesh(handSkinMat, true));
    rFoot.add(buildSneakerMesh(shoeUpperMat, shoeSoleMat));
    lFoot.add(buildSneakerMesh(shoeUpperMat, shoeSoleMat));

    rArm.rotation.z = -0.16;
    lArm.rotation.z = 0.16;
    rForeArm.rotation.x = -0.18;
    lForeArm.rotation.x = -0.18;

    group.updateMatrixWorld(true);

    const dispose = () => {
        for (const g of ownedGeos) g.dispose();
        group.traverse((obj) => {
            if (obj.isMesh && obj.geometry && !ownedGeos.includes(obj.geometry)) {
                obj.geometry.dispose();
            }
        });
        for (const m of ownedMats) m.dispose();
        textures.dispose();
    };

    return {
        group,
        bones: {
            hips, spine, chest, head,
            rShoulder, rArm, rForeArm, rHand,
            lShoulder, lArm, lForeArm, lHand,
            rThigh, rShin, rFoot,
            lThigh, lShin, lFoot
        },
        dispose
    };
}

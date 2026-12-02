import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
    buildGlassCanopyGeometry,
    buildLoftedHullGeometry,
    buildSculptedWheelMesh,
    createContactShadowTexture
} from "./gta-car-sculpt.js";
import { VEHICLE_PRESETS } from "./gta-vehicle-specs.js";

const WHEEL_NAMES = ["wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"];
let sharedShadowTex = null;
let sharedSuvHull = null;
let sharedSuvGlass = null;
let sharedSedanHull = null;
let sharedSedanGlass = null;

function getShadowTex() {
    if (!sharedShadowTex) sharedShadowTex = createContactShadowTexture();
    return sharedShadowTex;
}

function getLoftedGeos(kind) {
    if (kind === "suv") {
        if (!sharedSuvHull) sharedSuvHull = buildLoftedHullGeometry("suv");
        if (!sharedSuvGlass) sharedSuvGlass = buildGlassCanopyGeometry("suv");
        return { hull: sharedSuvHull, glass: sharedSuvGlass };
    }
    if (!sharedSedanHull) sharedSedanHull = buildLoftedHullGeometry("sedan");
    if (!sharedSedanGlass) sharedSedanGlass = buildGlassCanopyGeometry("sedan");
    return { hull: sharedSedanHull, glass: sharedSedanGlass };
}

function normalizeGeoForMerge(geo, matrix, keepUv) {
    const raw = geo.index ? geo.toNonIndexed() : geo.clone();
    raw.applyMatrix4(matrix);
    if (!raw.attributes.normal) raw.computeVertexNormals();
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", raw.attributes.position);
    out.setAttribute("normal", raw.attributes.normal);
    if (keepUv && raw.attributes.uv) out.setAttribute("uv", raw.attributes.uv);
    raw.dispose();
    return out;
}

let sharedFerrariBodyGeos = null;
let sharedFerrariWheelGeos = null;
let sharedFerrariTrimMat = null;
let sharedFerrariChromeMat = null;
let sharedFerrariGlassMat = null;
let sharedFerrariHeadMat = null;
let sharedFerrariTireMat = null;
let sharedFerrariRimMat = null;

function ensureSharedFerrariMats() {
    if (!sharedFerrariTrimMat) {
        sharedFerrariTrimMat = new THREE.MeshLambertMaterial({ color: 0x1b2028 });
        sharedFerrariChromeMat = new THREE.MeshStandardMaterial({ color: 0xc9d2dc, metalness: 0.82, roughness: 0.22, envMapIntensity: 0.85 });
        sharedFerrariGlassMat = new THREE.MeshStandardMaterial({ color: 0x0b1524, metalness: 0.45, roughness: 0.1, envMapIntensity: 0.95 });
        sharedFerrariHeadMat = new THREE.MeshBasicMaterial({ color: 0xfff5dd });
        sharedFerrariTireMat = new THREE.MeshLambertMaterial({ color: 0x171a20 });
        sharedFerrariRimMat = new THREE.MeshStandardMaterial({ color: 0xc2ccd8, metalness: 0.82, roughness: 0.24, envMapIntensity: 0.85 });
    }
}

function mergeBucketList(parts) {
    if (!parts.length) return null;
    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    return merged;
}

function getSharedFerrariBodyGeos(ferrariGltf) {
    if (sharedFerrariBodyGeos) return sharedFerrariBodyGeos;
    const clone = ferrariGltf.scene.clone(true);
    for (const wn of WHEEL_NAMES) {
        const w = clone.getObjectByName(wn);
        if (w && w.parent) w.parent.remove(w);
    }
    clone.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(clone.matrixWorld).invert();
    const mLocal = new THREE.Matrix4();
    const buckets = { body: [], glass: [], trim: [], chrome: [], headlights: [], taillights: [] };
    clone.traverse((child) => {
        if (!child.isMesh || !child.geometry || Array.isArray(child.material)) return;
        const mName = child.material ? child.material.name || "" : "";
        const cName = child.name || "";
        mLocal.multiplyMatrices(invRoot, child.matrixWorld);
        const geo = normalizeGeoForMerge(child.geometry, mLocal, false);
        if (mName === "Body_Color" || cName === "body") buckets.body.push(geo);
        else if (mName === "Glass_Gray" || cName === "glass") buckets.glass.push(geo);
        else if (mName === "Taillight_Glass" || cName === "lights_red") buckets.taillights.push(geo);
        else if (mName === "Projector_Glass" || cName === "lights") buckets.headlights.push(geo);
        else if (/chrome|metal|silver|badge|exhaust|alu/i.test(mName)) buckets.chrome.push(geo);
        else buckets.trim.push(geo);
    });
    sharedFerrariBodyGeos = {
        body: mergeBucketList(buckets.body),
        glass: mergeBucketList(buckets.glass),
        trim: mergeBucketList(buckets.trim),
        chrome: mergeBucketList(buckets.chrome),
        headlights: mergeBucketList(buckets.headlights),
        taillights: mergeBucketList(buckets.taillights)
    };
    return sharedFerrariBodyGeos;
}

function extractFerrariWheelTemplate(ferrariGltf, wheelName) {
    if (!ferrariGltf || !ferrariGltf.scene) return null;
    ensureSharedFerrariMats();
    if (!sharedFerrariWheelGeos) sharedFerrariWheelGeos = {};
    if (!sharedFerrariWheelGeos[wheelName]) {
        const node = ferrariGltf.scene.getObjectByName(wheelName);
        if (!node) return null;
        const clone = node.clone(true);
        clone.position.set(0, 0, 0);
        clone.updateMatrixWorld(true);
        const invRoot = new THREE.Matrix4().copy(clone.matrixWorld).invert();
        const mLocal = new THREE.Matrix4();
        const tireParts = [];
        const rimParts = [];
        clone.traverse((child) => {
            if (!child.isMesh || !child.geometry || Array.isArray(child.material)) return;
            const mName = child.material ? child.material.name || "" : "";
            mLocal.multiplyMatrices(invRoot, child.matrixWorld);
            const geo = normalizeGeoForMerge(child.geometry, mLocal, false);
            if (/tire|rubber/i.test(mName)) tireParts.push(geo);
            else rimParts.push(geo);
        });
        sharedFerrariWheelGeos[wheelName] = {
            tire: mergeBucketList(tireParts),
            rim: mergeBucketList(rimParts)
        };
    }
    const wg = sharedFerrariWheelGeos[wheelName];
    const pivot = new THREE.Group();
    if (wg.tire) {
        const m = new THREE.Mesh(wg.tire, sharedFerrariTireMat);
        m.castShadow = false;
        m.receiveShadow = false;
        m.matrixAutoUpdate = false;
        m.updateMatrix();
        pivot.add(m);
    }
    if (wg.rim) {
        const m = new THREE.Mesh(wg.rim, sharedFerrariRimMat);
        m.castShadow = false;
        m.receiveShadow = false;
        m.matrixAutoUpdate = false;
        m.updateMatrix();
        pivot.add(m);
    }
    return pivot;
}

function buildWheelsForSpec(spec, assets, lightweight = false) {
    const ferrari = !lightweight && assets && assets.models ? assets.models.ferrari : null;
    const scaleR = spec.wheelRadius / 0.358;
    const scaleW = spec.wheelWidth / 0.28;
    const out = [];
    for (let i = 0; i < 4; i += 1) {
        const tmpl = extractFerrariWheelTemplate(ferrari, WHEEL_NAMES[i]);
        if (tmpl) {
            tmpl.scale.set(scaleW, scaleR, scaleR);
            out.push(tmpl);
        } else {
            out.push(buildSculptedWheelMesh(spec.wheelRadius, spec.wheelWidth, lightweight));
        }
    }
    return out;
}

function addContactShadow(parent, spec) {
    const mat = new THREE.MeshBasicMaterial({
        map: getShadowTex(),
        transparent: true,
        depthWrite: false,
        opacity: 0.72
    });
    const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(spec.halfExtents[0] * 2.55, spec.halfExtents[2] * 2.38),
        mat
    );
    plane.rotation.x = -Math.PI * 0.5;
    plane.position.y = -spec.restHeight + 0.04;
    plane.matrixAutoUpdate = false;
    plane.updateMatrix();
    parent.add(plane);
}

function buildFerrariBody(spec, ferrariGltf, paintHex, textures) {
    ensureSharedFerrariMats();
    const bodyRoot = new THREE.Group();
    const geos = getSharedFerrariBodyGeos(ferrariGltf);

    const paintMat = new THREE.MeshStandardMaterial({
        color: paintHex,
        metalness: 0.74,
        roughness: 0.2,
        envMapIntensity: 0.96
    });
    const tailMat = new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        emissive: 0xff1a1a,
        emissiveIntensity: 1.35,
        roughness: 0.2,
        metalness: 0.18
    });

    const mergedBody = new THREE.Group();
    const addPart = (geo, mat, cast = false) => {
        if (!geo) return;
        const m = new THREE.Mesh(geo, mat);
        m.castShadow = cast;
        m.receiveShadow = cast;
        m.matrixAutoUpdate = false;
        m.updateMatrix();
        mergedBody.add(m);
    };
    addPart(geos.body, paintMat, true);
    addPart(geos.glass, sharedFerrariGlassMat, false);
    addPart(geos.trim, sharedFerrariTrimMat, false);
    addPart(geos.chrome, sharedFerrariChromeMat, false);
    addPart(geos.headlights, sharedFerrariHeadMat, false);
    addPart(geos.taillights, tailMat, false);

    mergedBody.rotation.y = Math.PI;
    mergedBody.position.set(0, -spec.restHeight + 0.04, 0.17);
    mergedBody.matrixAutoUpdate = false;
    mergedBody.updateMatrix();
    bodyRoot.add(mergedBody);

    if (textures && textures.plate) {
        const plateMat = new THREE.MeshLambertMaterial({ map: textures.plate });
        const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.2), plateMat);
        plate.position.set(0, -spec.restHeight + 0.56, -2.14);
        plate.rotation.y = Math.PI;
        plate.matrixAutoUpdate = false;
        plate.updateMatrix();
        bodyRoot.add(plate);
    }

    return { bodyRoot, tailMat };
}

function buildSculptedBody(spec, paintHex, textures) {
    const bodyRoot = new THREE.Group();
    bodyRoot.position.y = -spec.restHeight + 0.02;

    const kind = spec.suv ? "suv" : "sedan";
    const { hull, glass } = getLoftedGeos(kind);

    const paintMat = new THREE.MeshStandardMaterial({
        color: paintHex,
        metalness: 0.72,
        roughness: 0.2,
        envMapIntensity: 0.96
    });
    const glassMat = new THREE.MeshStandardMaterial({
        color: 0x0a1320,
        metalness: 0.62,
        roughness: 0.1,
        envMapIntensity: 1.05
    });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd0d8e2, metalness: 0.86, roughness: 0.18, envMapIntensity: 0.95 });
    const headMat = new THREE.MeshStandardMaterial({
        color: 0xf4f6fa,
        emissive: 0xfff0cc,
        emissiveIntensity: 1.35
    });
    const tailMat = new THREE.MeshStandardMaterial({
        color: 0xb91c1c,
        emissive: 0xdc2626,
        emissiveIntensity: 1.25,
        roughness: 0.2
    });

    const hullMesh = new THREE.Mesh(hull, paintMat);
    hullMesh.castShadow = true;
    hullMesh.receiveShadow = true;
    bodyRoot.add(hullMesh);

    const glassParts = [glass.clone()];
    const tailZ = spec.suv ? -2.41 : -2.26;
    const headZ = spec.suv ? 2.48 : 2.3;
    const hw = spec.suv ? 0.8 : 0.68;

    const headParts = [];
    const tailParts = [];
    const chromeParts = [];

    for (const sx of [-hw, hw]) {
        const hl = new THREE.BoxGeometry(0.34, 0.12, 0.08);
        hl.translate(sx * 0.88, spec.suv ? 0.74 : 0.58, headZ);
        headParts.push(hl);

        const tl = spec.suv ? new THREE.BoxGeometry(0.09, 0.54, 0.12) : new THREE.BoxGeometry(0.42, 0.12, 0.08);
        tl.translate(sx * (spec.suv ? 1.02 : 0.98), spec.suv ? 0.86 : 0.68, tailZ);
        tailParts.push(tl);

        const pipe = new THREE.CylinderGeometry(0.044, 0.044, 0.2, 10);
        pipe.rotateX(Math.PI * 0.5);
        pipe.translate(sx * 0.78, 0.25, tailZ - 0.04);
        chromeParts.push(pipe);
    }

    const trim = new THREE.BoxGeometry(spec.suv ? 1.48 : 1.18, 0.045, 0.05);
    trim.translate(0, spec.suv ? 0.72 : 0.62, tailZ - 0.04);
    chromeParts.push(trim);

    if (spec.suv) {
        const rw = new THREE.PlaneGeometry(1.42, 0.52);
        rw.rotateY(Math.PI);
        rw.rotateX(-0.22);
        rw.translate(0, 1.24, tailZ + 0.04);
        glassParts.push(rw);
        for (const rx of [-0.72, 0.72]) {
            const rail = new THREE.CylinderGeometry(0.022, 0.022, 2.0, 6);
            rail.rotateX(Math.PI * 0.5);
            rail.translate(rx, 1.7, -0.4);
            chromeParts.push(rail);
        }
    }

    const glassMerged = mergeGeometries(
        glassParts.map((g) => normalizeGeoForMerge(g, new THREE.Matrix4(), false)),
        false
    );
    for (const g of glassParts) g.dispose();
    if (glassMerged) bodyRoot.add(new THREE.Mesh(glassMerged, glassMat));

    const headMerged = mergeGeometries(headParts, false);
    for (const g of headParts) g.dispose();
    if (headMerged) bodyRoot.add(new THREE.Mesh(headMerged, headMat));

    const tailMerged = mergeGeometries(tailParts, false);
    for (const g of tailParts) g.dispose();
    if (tailMerged) bodyRoot.add(new THREE.Mesh(tailMerged, tailMat));

    const chromeMerged = mergeGeometries(
        chromeParts.map((g) => normalizeGeoForMerge(g, new THREE.Matrix4(), false)),
        false
    );
    for (const g of chromeParts) g.dispose();
    if (chromeMerged) bodyRoot.add(new THREE.Mesh(chromeMerged, chromeMat));

    if (textures && textures.plate) {
        const plateMat = new THREE.MeshStandardMaterial({ map: textures.plate, roughness: 0.4, metalness: 0.12 });
        const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.2), plateMat);
        plate.position.set(0, spec.suv ? 0.56 : 0.5, tailZ - 0.06);
        plate.rotation.y = Math.PI;
        bodyRoot.add(plate);
    }

    return { bodyRoot, tailMat };
}

export function createVehicleVisual(presetKey, textures, colorOverride = null, attachWheels = false, assets = null) {
    const spec = VEHICLE_PRESETS[presetKey] || VEHICLE_PRESETS.elegy;
    const chassis = new THREE.Group();
    const paintHex = colorOverride ?? spec.paint;
    const ferrariGltf = !attachWheels && assets && assets.models ? assets.models.ferrari : null;
    const useFerrari = Boolean(ferrariGltf && !spec.suv);

    const built = useFerrari
        ? buildFerrariBody(spec, ferrariGltf, paintHex, textures)
        : buildSculptedBody(spec, paintHex, textures);
    chassis.add(built.bodyRoot);
    addContactShadow(chassis, spec);

    const wheels = buildWheelsForSpec(spec, assets, attachWheels);
    if (attachWheels) {
        const wy = -spec.restHeight + spec.wheelRadius;
        const offsets = [
            [-spec.halfTrack, wy, spec.halfWheelbase],
            [spec.halfTrack, wy, spec.halfWheelbase],
            [-spec.halfTrack, wy, -spec.halfWheelbase],
            [spec.halfTrack, wy, -spec.halfWheelbase]
        ];
        for (let i = 0; i < 4; i += 1) {
            wheels[i].position.set(offsets[i][0], offsets[i][1], offsets[i][2]);
            chassis.add(wheels[i]);
        }
    }

    const spinWheels = (distMeters) => {
        const dAngle = distMeters / Math.max(0.15, spec.wheelRadius);
        for (let i = 0; i < wheels.length; i += 1) {
            wheels[i].rotation.x += dAngle;
        }
    };

    const setBrakeGlow = (braking) => {
        if (built.tailMat) built.tailMat.emissiveIntensity = braking ? 2.8 : 1.25;
    };

    const dispose = (scene) => {
        if (scene) {
            scene.remove(chassis);
            if (!attachWheels) {
                for (const w of wheels) scene.remove(w);
            }
        }
    };

    return { chassis, wheels, restHeight: spec.restHeight, spinWheels, setBrakeGlow, dispose };
}

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { buildHydrantGeometry } from "./gta-building-meshes.js";
import {
    buildLoftedHullGeometry,
    buildSplitWheelGeometries,
    buildVehicleDetailGeometries,
    createContactShadowTexture
} from "./gta-car-sculpt.js";
import { NPC_ARCHETYPES } from "./gta-npc-specs.js";
import {
    animateNpcRig,
    createNpcPrototypeLibrary,
    createNpcRigInstance
} from "./gta-npc-meshes.js";
import { VEHICLE_PRESETS } from "./gta-vehicle-specs.js";

const FERRARI_WHEELS = new Set(["wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"]);

function normalizeGeo(geo, mat4 = null) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (mat4) g.applyMatrix4(mat4);
    if (!g.attributes.normal) g.computeVertexNormals();
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", g.attributes.position);
    out.setAttribute("normal", g.attributes.normal);
    g.dispose();
    return out;
}

function mergeList(parts) {
    if (!parts.length) return null;
    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    return merged;
}

function extractFerrariInstancedGeos(ferrariGltf) {
    if (!ferrariGltf || !ferrariGltf.scene) return null;
    const clone = ferrariGltf.scene.clone(true);
    for (const wn of FERRARI_WHEELS) {
        const w = clone.getObjectByName(wn);
        if (w && w.parent) w.parent.remove(w);
    }
    clone.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(clone.matrixWorld).invert();
    const align = new THREE.Matrix4()
        .makeTranslation(0, 0.04, 0.17)
        .multiply(new THREE.Matrix4().makeRotationY(Math.PI));
    const mLocal = new THREE.Matrix4();

    const buckets = { body: [], glass: [], trim: [], chrome: [], headlights: [], taillights: [] };
    clone.traverse((child) => {
        if (!child.isMesh || !child.geometry || Array.isArray(child.material)) return;
        const mName = child.material ? child.material.name || "" : "";
        const cName = child.name || "";
        mLocal.multiplyMatrices(invRoot, child.matrixWorld);
        mLocal.premultiply(align);
        const geo = normalizeGeo(child.geometry, mLocal);
        if (mName === "Body_Color" || cName === "body") buckets.body.push(geo);
        else if (mName === "Glass_Gray" || cName === "glass") buckets.glass.push(geo);
        else if (mName === "Taillight_Glass" || cName === "lights_red") buckets.taillights.push(geo);
        else if (mName === "Projector_Glass" || cName === "lights") buckets.headlights.push(geo);
        else if (/chrome|metal|silver|badge|exhaust|alu/i.test(mName)) buckets.chrome.push(geo);
        else buckets.trim.push(geo);
    });

    if (buckets.body.length === 0) return null;
    const plate = new THREE.PlaneGeometry(0.42, 0.2);
    plate.rotateY(Math.PI);
    plate.translate(0, 0.56, -2.14);

    return {
        hull: mergeList(buckets.body),
        glass: mergeList(buckets.glass),
        trim: mergeList(buckets.trim),
        chrome: mergeList(buckets.chrome),
        headlights: mergeList(buckets.headlights),
        taillights: mergeList(buckets.taillights),
        plate
    };
}

export function createTrafficRenderer(scene, traffic, propBodies, assets = null, textures = null) {
    const dummy = new THREE.Object3D();
    const wheelDummy = new THREE.Object3D();
    const col = new THREE.Color();
    const ownedGeos = [];
    const ownedMats = [];
    const ownedMeshes = [];

    const sedanCars = [];
    const suvCars = [];
    for (let i = 0; i < traffic.cars.length; i += 1) {
        const c = traffic.cars[i];
        const spec = VEHICLE_PRESETS[c.preset] || VEHICLE_PRESETS.elegy;
        const entry = { car: c, spec, spin: 0 };
        if (spec.suv) suvCars.push(entry);
        else sedanCars.push(entry);
    }

    const hullMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        metalness: 0.56,
        roughness: 0.28,
        envMapIntensity: 0.72
    });
    const glassMat = new THREE.MeshStandardMaterial({
        color: 0x0c1624,
        metalness: 0.58,
        roughness: 0.12,
        envMapIntensity: 0.92
    });
    const trimMat = new THREE.MeshStandardMaterial({
        color: 0x1b2028,
        metalness: 0.25,
        roughness: 0.72,
        envMapIntensity: 0.45
    });
    const chromeMat = new THREE.MeshStandardMaterial({
        color: 0xc9d2dc,
        metalness: 0.82,
        roughness: 0.22,
        envMapIntensity: 0.85
    });
    const headMat = new THREE.MeshStandardMaterial({
        color: 0xf4f6fa,
        emissive: 0xfff0cc,
        emissiveIntensity: 1.2,
        roughness: 0.18
    });
    const tailMat = new THREE.MeshStandardMaterial({
        color: 0xa81c1c,
        emissive: 0xdc2626,
        emissiveIntensity: 1.35,
        roughness: 0.2
    });
    const plateMat = new THREE.MeshStandardMaterial({
        map: textures ? textures.plate : null,
        color: textures ? 0xffffff : 0xdbe2ea,
        roughness: 0.48,
        metalness: 0.1
    });
    const tireMat = new THREE.MeshStandardMaterial({
        color: 0x171a20,
        roughness: 0.86,
        metalness: 0.08
    });
    const rimMat = new THREE.MeshStandardMaterial({
        color: 0xbcc6d2,
        roughness: 0.24,
        metalness: 0.84,
        envMapIntensity: 0.8
    });
    const shadowTex = createContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.6
    });
    ownedMats.push(hullMat, glassMat, trimMat, chromeMat, headMat, tailMat, plateMat, tireMat, rimMat, shadowMat);

    const makePool = (geo, mat, count, castShadow = false) => {
        if (!geo) return null;
        ownedGeos.push(geo);
        const inst = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
        inst.castShadow = castShadow;
        inst.receiveShadow = castShadow;
        inst.frustumCulled = false;
        if (count === 0) inst.visible = false;
        scene.add(inst);
        ownedMeshes.push(inst);
        return inst;
    };

    const buildCarPools = (geos, list) => {
        const n = list.length;
        const pools = {
            hull: makePool(geos.hull, hullMat, n, true),
            glass: makePool(geos.glass, glassMat, n, false),
            trim: makePool(geos.trim, trimMat, n, false),
            chrome: makePool(geos.chrome, chromeMat, n, false),
            headlights: makePool(geos.headlights, headMat, n, false),
            taillights: makePool(geos.taillights, tailMat, n, false),
            plate: makePool(geos.plate, plateMat, n, false)
        };
        if (pools.hull && n > 0) {
            for (let i = 0; i < n; i += 1) {
                col.setHex(list[i].car.color);
                pools.hull.setColorAt(i, col);
            }
            if (pools.hull.instanceColor) pools.hull.instanceColor.needsUpdate = true;
        }
        return pools;
    };

    const ferrariGeos = assets && assets.models ? extractFerrariInstancedGeos(assets.models.ferrari) : null;
    const sedanDetail = ferrariGeos ? null : buildVehicleDetailGeometries("sedan");
    const sedanGeos = ferrariGeos || {
        hull: buildLoftedHullGeometry("sedan"),
        ...sedanDetail
    };
    const suvDetail = buildVehicleDetailGeometries("suv");
    const suvGeos = {
        hull: buildLoftedHullGeometry("suv"),
        ...suvDetail
    };

    const sedanPools = buildCarPools(sedanGeos, sedanCars);
    const suvPools = buildCarPools(suvGeos, suvCars);

    const totalCars = sedanCars.length + suvCars.length;
    const { tireGeo, rimGeo } = buildSplitWheelGeometries();
    const allTires = makePool(tireGeo, tireMat, totalCars * 4, false);
    const allRims = makePool(rimGeo, rimMat, totalCars * 4, false);
    const shadowGeo = new THREE.PlaneGeometry(2.35, 4.95);
    shadowGeo.rotateX(-Math.PI * 0.5);
    const allShadows = makePool(shadowGeo, shadowMat, totalCars, false);

    const pedCount = traffic.peds.length;
    const pedShadowGeo = new THREE.PlaneGeometry(0.75, 0.75);
    pedShadowGeo.rotateX(-Math.PI * 0.5);
    const pedShadows = makePool(pedShadowGeo, shadowMat, pedCount, false);

    const npcLib = pedCount > 0 ? createNpcPrototypeLibrary() : null;
    const SLOTS_PER_ARCHETYPE = 2;
    const MAX_ACTIVE_NPCS = 12;
    const slotsByArchetype = {};
    const allNpcSlots = [];
    if (npcLib) {
        for (let a = 0; a < NPC_ARCHETYPES.length; a += 1) {
            const key = NPC_ARCHETYPES[a];
            const proto = npcLib.prototypes[key];
            const bucket = [];
            for (let s = 0; s < SLOTS_PER_ARCHETYPE; s += 1) {
                const slot = createNpcRigInstance(proto);
                slot.root.visible = false;
                scene.add(slot.root);
                ownedMeshes.push(slot.root);
                bucket.push(slot);
                allNpcSlots.push(slot);
            }
            slotsByArchetype[key] = bucket;
        }
    }

    const hydrants = [];
    const bins = [];
    const cones = [];
    for (let i = 0; i < propBodies.length; i += 1) {
        const pb = propBodies[i];
        if (pb.kind === "hydrant") hydrants.push(pb.body);
        else if (pb.kind === "bollard") bins.push(pb.body);
        else cones.push(pb.body);
    }

    const hydrantMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.42, metalness: 0.48 });
    const binMat = new THREE.MeshStandardMaterial({ color: 0x525a66, roughness: 0.46, metalness: 0.62 });
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.48, metalness: 0.08 });
    ownedMats.push(hydrantMat, binMat, coneMat);

    const hydrantsInst = makePool(buildHydrantGeometry(), hydrantMat, hydrants.length, false);
    const binsInst = makePool(new THREE.CylinderGeometry(0.24, 0.2, 0.86, 10), binMat, bins.length, false);
    const conesInst = makePool(new THREE.ConeGeometry(0.22, 0.68, 10), coneMat, cones.length, false);

    const syncPropPool = (bodies, inst, forceAll) => {
        if (!inst || bodies.length === 0) return;
        let dirty = false;
        for (let i = 0; i < bodies.length; i += 1) {
            const b = bodies[i];
            if (!forceAll && !b.IsActive()) continue;
            const p = b.GetPosition();
            const q = b.GetRotation();
            dummy.position.set(p.GetX(), p.GetY() - 0.5, p.GetZ());
            dummy.quaternion.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW());
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            inst.setMatrixAt(i, dummy.matrix);
            dirty = true;
        }
        if (dirty) inst.instanceMatrix.needsUpdate = true;
    };

    syncPropPool(hydrants, hydrantsInst, true);
    syncPropPool(bins, binsInst, true);
    syncPropPool(cones, conesInst, true);

    const slopeEuler = new THREE.Euler(0, 0, 0, "YXZ");
    const slopeQuat = new THREE.Quaternion();
    const spinQuat = new THREE.Quaternion();
    const spinAxis = new THREE.Vector3(1, 0, 0);
    const wheelLocal = new THREE.Vector3();

    const writeCarGroup = (list, pools, dt, wheelBaseIdx, shadowBaseIdx) => {
        const poolList = [pools.hull, pools.glass, pools.trim, pools.chrome, pools.headlights, pools.taillights, pools.plate].filter(Boolean);
        let wi = wheelBaseIdx;
        let si = shadowBaseIdx;
        for (let i = 0; i < list.length; i += 1) {
            const item = list[i];
            const c = item.car;
            const spec = item.spec;
            const pitch = c.pitch || 0;
            item.spin += (c.speed * dt) / Math.max(0.2, spec.wheelRadius);

            slopeEuler.set(pitch, c.yaw, 0, "YXZ");
            slopeQuat.setFromEuler(slopeEuler);

            dummy.position.set(c.pos.x, c.pos.y + 0.02, c.pos.z);
            dummy.quaternion.copy(slopeQuat);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            for (let p = 0; p < poolList.length; p += 1) {
                poolList[p].setMatrixAt(i, dummy.matrix);
            }

            dummy.position.set(c.pos.x, c.pos.y + 0.05, c.pos.z);
            dummy.quaternion.copy(slopeQuat);
            dummy.updateMatrix();
            allShadows.setMatrixAt(si, dummy.matrix);
            si += 1;

            const ht = spec.halfTrack;
            const hw = spec.halfWheelbase;
            const wy = spec.wheelRadius;
            const offsets = [
                [-ht, hw],
                [ht, hw],
                [-ht, -hw],
                [ht, -hw]
            ];
            spinQuat.setFromAxisAngle(spinAxis, item.spin);
            for (let w = 0; w < 4; w += 1) {
                wheelLocal.set(offsets[w][0], wy, offsets[w][1]).applyQuaternion(slopeQuat);
                wheelDummy.position.set(c.pos.x + wheelLocal.x, c.pos.y + wheelLocal.y, c.pos.z + wheelLocal.z);
                wheelDummy.quaternion.copy(slopeQuat).multiply(spinQuat);
                wheelDummy.scale.set(1, spec.wheelRadius / 0.37, spec.wheelRadius / 0.37);
                wheelDummy.updateMatrix();
                allTires.setMatrixAt(wi, wheelDummy.matrix);
                allRims.setMatrixAt(wi, wheelDummy.matrix);
                wi += 1;
            }
        }
        if (list.length > 0) {
            for (let p = 0; p < poolList.length; p += 1) {
                poolList[p].instanceMatrix.needsUpdate = true;
            }
        }
        return { wheelIdx: wi, shadowIdx: si };
    };

    const pedOrder = Array.from({ length: pedCount }, (_, i) => ({ idx: i, d2: 0 }));

    const update = (dt, focusPos = null) => {
        const r1 = writeCarGroup(sedanCars, sedanPools, dt, 0, 0);
        writeCarGroup(suvCars, suvPools, dt, r1.wheelIdx, r1.shadowIdx);
        if (totalCars > 0) {
            allTires.instanceMatrix.needsUpdate = true;
            allRims.instanceMatrix.needsUpdate = true;
            allShadows.instanceMatrix.needsUpdate = true;
        }

        if (allNpcSlots.length > 0) {
            const fx = focusPos ? focusPos.x : 0;
            const fz = focusPos ? focusPos.z : 0;
            for (let i = 0; i < pedCount; i += 1) {
                const p = traffic.peds[i];
                const dx = p.x - fx;
                const dz = p.z - fz;
                pedOrder[i].idx = i;
                pedOrder[i].d2 = dx * dx + dz * dz;
            }
            pedOrder.sort((a, b) => a.d2 - b.d2);

            const maxDist2 = 125 * 125;
            const activeByKey = {};
            for (let a = 0; a < NPC_ARCHETYPES.length; a += 1) {
                activeByKey[NPC_ARCHETYPES[a]] = [];
            }
            let activeCount = 0;
            for (let i = 0; i < pedCount; i += 1) {
                if (activeCount >= MAX_ACTIVE_NPCS || pedOrder[i].d2 > maxDist2) break;
                const pedIdx = pedOrder[i].idx;
                const key = traffic.peds[pedIdx].archetype || NPC_ARCHETYPES[pedIdx % NPC_ARCHETYPES.length];
                const list = activeByKey[key];
                if (list && list.length < SLOTS_PER_ARCHETYPE) {
                    list.push(pedIdx);
                    activeCount += 1;
                }
            }

            for (let a = 0; a < NPC_ARCHETYPES.length; a += 1) {
                const key = NPC_ARCHETYPES[a];
                const bucket = slotsByArchetype[key];
                const activeSet = new Set(activeByKey[key]);
                const assigned = new Set();
                for (let s = 0; s < bucket.length; s += 1) {
                    const slot = bucket[s];
                    if (slot.pedIdx >= 0 && activeSet.has(slot.pedIdx)) assigned.add(slot.pedIdx);
                    else slot.pedIdx = -1;
                }
                let cursor = 0;
                for (const pedIdx of activeSet) {
                    if (assigned.has(pedIdx)) continue;
                    while (cursor < bucket.length && bucket[cursor].pedIdx >= 0) cursor += 1;
                    if (cursor < bucket.length) {
                        bucket[cursor].pedIdx = pedIdx;
                        assigned.add(pedIdx);
                    }
                }
                for (let s = 0; s < bucket.length; s += 1) {
                    const slot = bucket[s];
                    if (slot.pedIdx >= 0) {
                        const p = traffic.peds[slot.pedIdx];
                        const yaw = p.alongX ? (p.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : p.dir > 0 ? 0 : Math.PI;
                        slot.root.visible = true;
                        slot.root.position.set(p.x, p.y, p.z);
                        slot.root.rotation.set(0, yaw, 0);
                        animateNpcRig(slot, p.phase, p.currentSpeed || p.speed, p.fleeing);
                    } else {
                        slot.root.visible = false;
                    }
                }
            }

            for (let i = 0; i < pedCount; i += 1) {
                const p = traffic.peds[i];
                dummy.position.set(p.x, p.y + 0.08, p.z);
                dummy.rotation.set(0, 0, 0);
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                pedShadows.setMatrixAt(i, dummy.matrix);
            }
            if (pedShadows) pedShadows.instanceMatrix.needsUpdate = true;
        }

        syncPropPool(hydrants, hydrantsInst, false);
        syncPropPool(bins, binsInst, false);
        syncPropPool(cones, conesInst, false);
    };

    const dispose = () => {
        for (const m of ownedMeshes) scene.remove(m);
        for (const g of ownedGeos) g.dispose();
        for (const mat of ownedMats) mat.dispose();
        if (npcLib) npcLib.dispose();
        shadowTex.dispose();
    };

    return { update, dispose };
}

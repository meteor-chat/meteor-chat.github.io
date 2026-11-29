import * as THREE from "three";
import { SURFACE_LIFT, WORLD_HALF, roadSurfaceYAt } from "./gta-road-graph.js";

export const LAYER_NON_MOVING = 0;
export const LAYER_MOVING = 1;

export const WORLD_DEFAULTS = {
    fixedDt: 1 / 60,
    maxSteps: 4,
    collisionSteps: 1,
    staticFriction: 0.78,
    groundFriction: 1.0,
    boxCacheMax: 512,
    maxRayLength: 600
};

export function createJoltWorld(Jolt, options = {}) {
    const o = { ...WORLD_DEFAULTS, ...options };
    const settings = new Jolt.JoltSettings();
    const objectFilter = new Jolt.ObjectLayerPairFilterTable(2);
    objectFilter.EnableCollision(LAYER_NON_MOVING, LAYER_MOVING);
    objectFilter.EnableCollision(LAYER_MOVING, LAYER_MOVING);
    const bpStatic = new Jolt.BroadPhaseLayer(0);
    const bpMoving = new Jolt.BroadPhaseLayer(1);
    const bpInterface = new Jolt.BroadPhaseLayerInterfaceTable(2, 2);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_NON_MOVING, bpStatic);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_MOVING, bpMoving);
    settings.mObjectLayerPairFilter = objectFilter;
    settings.mBroadPhaseLayerInterface = bpInterface;
    settings.mObjectVsBroadPhaseLayerFilter = new Jolt.ObjectVsBroadPhaseLayerFilterTable(
        settings.mBroadPhaseLayerInterface,
        2,
        settings.mObjectLayerPairFilter,
        2
    );

    const jolt = new Jolt.JoltInterface(settings);
    const physicsSystem = jolt.GetPhysicsSystem();
    const bodyInterface = physicsSystem.GetBodyInterface();

    const sPos = new Jolt.RVec3(0, 0, 0);
    const sRot = new Jolt.Quat(0, 0, 0, 1);
    const sHalf = new Jolt.Vec3(0, 0, 0);
    const setRot = (q) => (q ? sRot.Set(q.x, q.y, q.z, q.w) : sRot.Set(0, 0, 0, 1));

    const trackedBodies = new Set();
    const addBody = (bcs, activate) => {
        const body = bodyInterface.CreateBody(bcs);
        bodyInterface.AddBody(body.GetID(), activate ? Jolt.EActivation_Activate : Jolt.EActivation_DontActivate);
        Jolt.destroy(bcs);
        trackedBodies.add(body);
        return body;
    };

    let accumulator = 0;
    const step = (frameDt, beforeEachStep = null) => {
        accumulator += Math.min(Math.max(frameDt, 0), o.fixedDt * o.maxSteps);
        let n = 0;
        while (accumulator >= o.fixedDt && n < o.maxSteps) {
            if (beforeEachStep) beforeEachStep(o.fixedDt);
            jolt.Step(o.fixedDt, o.collisionSteps);
            accumulator -= o.fixedDt;
            n += 1;
        }
        if (n === o.maxSteps) accumulator = 0;
        return accumulator / o.fixedDt;
    };

    const boxShapes = new Map();
    const boxShape = (hx, hy, hz) => {
        const key = `${hx.toFixed(2)},${hy.toFixed(2)},${hz.toFixed(2)}`;
        let shape = boxShapes.get(key);
        if (shape) return shape;
        sHalf.Set(hx, hy, hz);
        const bs = new Jolt.BoxShapeSettings(sHalf);
        shape = bs.Create().Get();
        Jolt.destroy(bs);
        shape.AddRef();
        boxShapes.set(key, shape);
        if (boxShapes.size > o.boxCacheMax) {
            const oldest = boxShapes.keys().next().value;
            boxShapes.get(oldest).Release();
            boxShapes.delete(oldest);
        }
        return shape;
    };

    const createDynamicShape = (shape, cfg) => {
        sPos.Set(cfg.position.x, cfg.position.y, cfg.position.z);
        setRot(cfg.rotation);
        const bcs = new Jolt.BodyCreationSettings(shape, sPos, sRot, Jolt.EMotionType_Dynamic, LAYER_MOVING);
        bcs.mOverrideMassProperties = Jolt.EOverrideMassProperties_CalculateInertia;
        bcs.mMassPropertiesOverride.mMass = cfg.mass;
        bcs.mFriction = cfg.friction ?? 0.8;
        bcs.mRestitution = cfg.restitution ?? 0.1;
        if (cfg.angularDamping != null) bcs.mAngularDamping = cfg.angularDamping;
        bcs.mAllowSleeping = cfg.allowSleeping !== false;
        return addBody(bcs, Boolean(cfg.activate));
    };

    const createDynamicBox = ({ x, y, z, hx, hy, hz, mass, rotation = null, friction = 0.75, activate = false }) => {
        sHalf.Set(hx, hy, hz);
        const bs = new Jolt.BoxShapeSettings(sHalf);
        const body = createDynamicShape(bs.Create().Get(), {
            position: { x, y, z },
            rotation,
            mass,
            friction,
            restitution: 0.14,
            activate
        });
        Jolt.destroy(bs);
        return body;
    };

    const createStaticBox = ({ x, y, z, hx, hy, hz, rotation = null, friction = o.staticFriction }) => {
        sPos.Set(x, y, z);
        setRot(rotation);
        const bcs = new Jolt.BodyCreationSettings(boxShape(hx, hy, hz), sPos, sRot, Jolt.EMotionType_Static, LAYER_NON_MOVING);
        bcs.mFriction = friction;
        return addBody(bcs, false);
    };

    const kQuat = new THREE.Quaternion();
    const kEuler = new THREE.Euler(0, 0, 0, "YXZ");
    const setYawPitchRot = (yaw, pitch = 0) => {
        if (!pitch) {
            sRot.Set(0, Math.sin(yaw * 0.5), 0, Math.cos(yaw * 0.5));
            return;
        }
        kEuler.set(pitch, yaw, 0, "YXZ");
        kQuat.setFromEuler(kEuler);
        sRot.Set(kQuat.x, kQuat.y, kQuat.z, kQuat.w);
    };

    const createKinematicBox = ({ x, y, z, hx, hy, hz, yaw = 0, pitch = 0, friction = 0.55 }) => {
        sPos.Set(x, y, z);
        setYawPitchRot(yaw, pitch);
        const bcs = new Jolt.BodyCreationSettings(boxShape(hx, hy, hz), sPos, sRot, Jolt.EMotionType_Kinematic, LAYER_MOVING);
        bcs.mFriction = friction;
        bcs.mRestitution = 0.15;
        return addBody(bcs, true);
    };

    const moveKinematic = (body, x, y, z, yaw, dt, pitch = 0) => {
        if (!body || !trackedBodies.has(body)) return;
        sPos.Set(x, y, z);
        setYawPitchRot(yaw, pitch);
        bodyInterface.MoveKinematic(body.GetID(), sPos, sRot, Math.max(0.004, dt));
    };

    const teleportBody = (body, x, y, z, yaw = 0) => {
        if (!body || !trackedBodies.has(body)) return;
        sPos.Set(x, y, z);
        sRot.Set(0, Math.sin(yaw * 0.5), 0, Math.cos(yaw * 0.5));
        bodyInterface.SetPositionAndRotation(body.GetID(), sPos, sRot, Jolt.EActivation_Activate);
    };

    const createStaticCompound = (boxes, ox = 0, oz = 0, friction = o.staticFriction) => {
        if (!boxes.length) return null;
        const cs = new Jolt.StaticCompoundShapeSettings();
        const p = new Jolt.Vec3(0, 0, 0);
        const q = new Jolt.Quat(0, 0, 0, 1);
        for (const b of boxes) {
            p.Set(b.x - ox, b.y, b.z - oz);
            if (b.rotation) q.Set(b.rotation.x, b.rotation.y, b.rotation.z, b.rotation.w);
            else q.Set(0, 0, 0, 1);
            cs.AddShapeShape(p, q, boxShape(b.hx, b.hy, b.hz), 0);
        }
        const res = cs.Create();
        const shape = res.HasError() ? null : res.Get();
        if (shape) shape.AddRef();
        Jolt.destroy(cs);
        Jolt.destroy(p);
        Jolt.destroy(q);
        if (!shape) return null;
        sPos.Set(ox, 0, oz);
        sRot.Set(0, 0, 0, 1);
        const bcs = new Jolt.BodyCreationSettings(shape, sPos, sRot, Jolt.EMotionType_Static, LAYER_NON_MOVING);
        bcs.mFriction = friction;
        const body = addBody(bcs, false);
        shape.Release();
        return body;
    };

    const createHeightfieldChunk = ({ x, z, size, cells, heights, friction = o.groundFriction }) => {
        const n = cells + 1;
        const cell = size / cells;
        const hf = new Jolt.HeightFieldShapeSettings();
        hf.mOffset.Set(x, 0, z);
        hf.mScale.Set(cell, 1, cell);
        hf.mSampleCount = n;
        hf.mHeightSamples.resize(n * n);
        new Float32Array(Jolt.HEAPF32.buffer, Jolt.getPointer(hf.mHeightSamples.data()), n * n).set(heights);
        const res = hf.Create();
        const shape = res && res.HasError && res.HasError() ? null : res.Get();
        if (shape) shape.AddRef();
        Jolt.destroy(hf);
        if (!shape) return null;
        sPos.Set(0, 0, 0);
        sRot.Set(0, 0, 0, 1);
        const bcs = new Jolt.BodyCreationSettings(shape, sPos, sRot, Jolt.EMotionType_Static, LAYER_NON_MOVING);
        bcs.mFriction = friction;
        const body = addBody(bcs, false);
        shape.Release();
        return body;
    };

    const createStaticMesh = ({ positions, indices, friction = o.staticFriction, activeEdgeCos = 0.996 }) => {
        if (!positions || !indices || positions.length < 9 || indices.length < 3 || indices.length % 3 !== 0) {
            return null;
        }
        const nv = positions.length / 3;
        for (let i = 0; i < positions.length; i += 1) {
            if (!Number.isFinite(positions[i])) return null;
        }
        for (let i = 0; i < indices.length; i += 1) {
            if (!(indices[i] >= 0 && indices[i] < nv)) return null;
        }
        const verts = new Jolt.VertexList();
        for (let i = 0; i < positions.length; i += 3) {
            const v = new Jolt.Float3(positions[i], positions[i + 1], positions[i + 2]);
            verts.push_back(v);
            Jolt.destroy(v);
        }

        const tris = new Jolt.IndexedTriangleList();
        for (let i = 0; i < indices.length; i += 3) {
            const t = new Jolt.IndexedTriangle(indices[i], indices[i + 1], indices[i + 2], 0);
            tris.push_back(t);
            Jolt.destroy(t);
        }

        const mats = new Jolt.PhysicsMaterialList();
        const ms = new Jolt.MeshShapeSettings(verts, tris, mats);
        if ("mActiveEdgeCosThresholdAngle" in ms) ms.mActiveEdgeCosThresholdAngle = activeEdgeCos;
        if (Jolt.MeshShapeSettings_EBuildQuality_FavorRuntimePerformance !== undefined && "mBuildQuality" in ms) {
            ms.mBuildQuality = Jolt.MeshShapeSettings_EBuildQuality_FavorRuntimePerformance;
        }
        if (typeof ms.Sanitize === "function") ms.Sanitize();
        const res = ms.Create();
        const ok = !(res && res.HasError && res.HasError());
        const shape = ok ? res.Get() : null;
        if (shape) shape.AddRef();
        Jolt.destroy(ms);
        Jolt.destroy(mats);
        Jolt.destroy(tris);
        Jolt.destroy(verts);
        if (!shape) return null;

        sPos.Set(0, 0, 0);
        sRot.Set(0, 0, 0, 1);
        const bcs = new Jolt.BodyCreationSettings(shape, sPos, sRot, Jolt.EMotionType_Static, LAYER_NON_MOVING);
        bcs.mFriction = friction;
        const body = addBody(bcs, false);
        shape.Release();
        return body;
    };

    const removeBody = (body) => {
        if (!body || !trackedBodies.has(body)) return;
        trackedBodies.delete(body);
        const id = body.GetID();
        bodyInterface.RemoveBody(id);
        bodyInterface.DestroyBody(id);
    };

    const ray = {
        bp: new Jolt.DefaultBroadPhaseLayerFilter(jolt.GetObjectVsBroadPhaseLayerFilter(), LAYER_MOVING),
        obj: new Jolt.DefaultObjectLayerFilter(jolt.GetObjectLayerPairFilter(), LAYER_MOVING),
        anyBody: new Jolt.BodyFilter(),
        ignore: new Map(),
        shape: new Jolt.ShapeFilter(),
        settings: new Jolt.RayCastSettings(),
        origin: new Jolt.RVec3(0, 0, 0),
        dir: new Jolt.Vec3(0, 0, 1),
        collector: new Jolt.CastRayClosestHitCollisionCollector()
    };
    ray.ray = new Jolt.RRayCast(ray.origin, ray.dir);

    const castRay = (from, dir, maxDist, { ignoreBody = null } = {}) => {
        if (!Number.isFinite(from.x + from.y + from.z + dir.x + dir.y + dir.z + maxDist)) return null;
        const len = Math.hypot(dir.x, dir.y, dir.z);
        if (len < 1e-9 || maxDist <= 0 || maxDist > o.maxRayLength) return null;
        const k = maxDist / len;
        ray.origin.Set(from.x, from.y, from.z);
        ray.dir.Set(dir.x * k, dir.y * k, dir.z * k);
        ray.ray.mOrigin = ray.origin;
        ray.ray.mDirection = ray.dir;
        let bodyFilter = ray.anyBody;
        if (ignoreBody) {
            const key = ignoreBody.GetID().GetIndexAndSequenceNumber();
            bodyFilter = ray.ignore.get(key);
            if (!bodyFilter) {
                bodyFilter = new Jolt.IgnoreSingleBodyFilter(ignoreBody.GetID());
                ray.ignore.set(key, bodyFilter);
            }
        }
        ray.collector.Reset();
        physicsSystem.GetNarrowPhaseQuery().CastRay(ray.ray, ray.settings, ray.collector, ray.bp, ray.obj, bodyFilter, ray.shape);
        if (!ray.collector.HadHit()) return null;
        const f = ray.collector.mHit.mFraction;
        const d = f * maxDist;
        return {
            fraction: f,
            distance: d,
            point: {
                x: from.x + (dir.x / len) * d,
                y: from.y + (dir.y / len) * d,
                z: from.z + (dir.z / len) * d
            },
            bodyId: ray.collector.mHit.mBodyID
        };
    };

    const sampleGroundY = (x, z, refY = 60, maxDrop = 120, ignoreBody = null) => {
        const fallback = roadSurfaceYAt(x, z);
        const startY = Number.isFinite(refY) ? refY : fallback + 4;
        const hit = castRay({ x, y: startY, z }, { x: 0, y: -1, z: 0 }, maxDrop, { ignoreBody });
        if (hit && Number.isFinite(hit.point.y)) {
            return { y: hit.point.y, hit: true };
        }
        return { y: fallback, hit: false };
    };

    const charControllers = new Set();
    const createCharacterController = (opts = {}) => {
        if (typeof Jolt.CharacterVirtual !== "function" || typeof jolt.GetTempAllocator !== "function") {
            return null;
        }
        const radius = opts.radius ?? 0.28;
        const cylHalf = opts.cylHalfHeight ?? 0.56;
        const spawn = opts.spawn || { x: 0, y: 12.6, z: -304 };
        const stepUp = opts.stepUp ?? 0.28;
        const maxSlopeRad = ((opts.maxSlopeDeg ?? 50) * Math.PI) / 180;

        const off = new Jolt.Vec3(0, cylHalf + radius, 0);
        const idRot = new Jolt.Quat(0, 0, 0, 1);
        const capSet = new Jolt.CapsuleShapeSettings(cylHalf, radius);
        const transSet = new Jolt.RotatedTranslatedShapeSettings(off, idRot, capSet);
        const shapeRes = transSet.Create();
        const charShape = shapeRes && shapeRes.Get ? shapeRes.Get() : null;
        if (charShape) charShape.AddRef();
        Jolt.destroy(transSet);
        Jolt.destroy(off);
        if (!charShape) {
            Jolt.destroy(idRot);
            return null;
        }

        const cvSet = new Jolt.CharacterVirtualSettings();
        cvSet.mMass = opts.mass ?? 75;
        cvSet.mMaxStrength = opts.maxStrength ?? 120;
        cvSet.mShape = charShape;
        const upVec = new Jolt.Vec3(0, 1, 0);
        cvSet.mUp = upVec;
        let supPlane = null;
        if (typeof Jolt.Plane === "function") {
            supPlane = new Jolt.Plane(upVec, -radius);
            cvSet.mSupportingVolume = supPlane;
        }
        cvSet.mMaxSlopeAngle = maxSlopeRad;
        if ("mEnhancedInternalEdgeRemoval" in cvSet) cvSet.mEnhancedInternalEdgeRemoval = true;
        if ("mCharacterPadding" in cvSet) cvSet.mCharacterPadding = 0.02;
        if ("mPredictiveContactDistance" in cvSet) cvSet.mPredictiveContactDistance = 0.1;
        if (Jolt.EBackFaceMode_CollideWithBackFaces !== undefined && "mBackFaceMode" in cvSet) {
            cvSet.mBackFaceMode = Jolt.EBackFaceMode_CollideWithBackFaces;
        }

        const initPos = new Jolt.RVec3(spawn.x, spawn.y, spawn.z);
        const cv = Jolt.CharacterVirtual.length >= 5
            ? new Jolt.CharacterVirtual(cvSet, initPos, idRot, 0, physicsSystem)
            : new Jolt.CharacterVirtual(cvSet, initPos, idRot, physicsSystem);
        Jolt.destroy(initPos);
        Jolt.destroy(idRot);
        if (supPlane) Jolt.destroy(supPlane);
        Jolt.destroy(upVec);
        Jolt.destroy(cvSet);

        const extSettings = new Jolt.ExtendedUpdateSettings();
        extSettings.mWalkStairsStepUp.Set(0, stepUp, 0);
        if ("mWalkStairsMinStepForward" in extSettings) extSettings.mWalkStairsMinStepForward = 0.02;
        if ("mWalkStairsStepForwardTest" in extSettings) extSettings.mWalkStairsStepForwardTest = 0.15;

        const bpFilter = new Jolt.DefaultBroadPhaseLayerFilter(jolt.GetObjectVsBroadPhaseLayerFilter(), LAYER_MOVING);
        const objFilter = new Jolt.DefaultObjectLayerFilter(jolt.GetObjectLayerPairFilter(), LAYER_MOVING);
        const bodyFilter = new Jolt.BodyFilter();
        const shapeFilter = new Jolt.ShapeFilter();
        const velVec = new Jolt.Vec3(0, 0, 0);
        const gravVec = new Jolt.Vec3(0, -19.6, 0);
        const posTmp = new Jolt.RVec3(spawn.x, spawn.y, spawn.z);
        const onGroundState = Jolt.EGroundState_OnGround ?? 0;
        let disposed = false;

        const stepChar = (dt, wishVx, wishVz, jumpPressed) => {
            if (disposed) return null;
            const stepDt = Math.min(1 / 30, Math.max(0.001, dt));
            cv.UpdateGroundVelocity();
            const gState = cv.GetGroundState();
            const wasGrounded = gState === onGroundState;
            const curVel = cv.GetLinearVelocity();
            let vy = curVel.GetY();

            let jumped = false;
            if (wasGrounded) {
                if (jumpPressed) {
                    vy = 7.0;
                    jumped = true;
                } else {
                    vy = wishVx === 0 && wishVz === 0 ? -0.04 : -0.25;
                }
            } else {
                vy = Math.max(-42, vy - 19.6 * stepDt);
            }

            if (wasGrounded && !jumped) {
                extSettings.mStickToFloorStepDown.Set(0, -0.45, 0);
            } else {
                extSettings.mStickToFloorStepDown.Set(0, 0, 0);
            }

            velVec.Set(wishVx, vy, wishVz);
            cv.SetLinearVelocity(velVec);
            cv.ExtendedUpdate(stepDt, gravVec, extSettings, bpFilter, objFilter, bodyFilter, shapeFilter, jolt.GetTempAllocator());

            const p = cv.GetPosition();
            const v = cv.GetLinearVelocity();
            const gn = cv.GetGroundNormal();
            const grounded = cv.GetGroundState() === onGroundState;
            return {
                x: p.GetX(),
                y: p.GetY(),
                z: p.GetZ(),
                vy: v.GetY(),
                grounded,
                normal: { x: gn.GetX(), y: gn.GetY(), z: gn.GetZ() }
            };
        };

        const teleport = (x, y, z) => {
            if (disposed) return;
            posTmp.Set(x, y, z);
            cv.SetPosition(posTmp);
            velVec.Set(0, 0, 0);
            cv.SetLinearVelocity(velVec);
        };

        const getPos = () => {
            const p = cv.GetPosition();
            return { x: p.GetX(), y: p.GetY(), z: p.GetZ() };
        };

        const disposeCtrl = () => {
            if (disposed) return;
            disposed = true;
            charControllers.delete(ctrl);
            Jolt.destroy(cv);
            Jolt.destroy(extSettings);
            Jolt.destroy(bpFilter);
            Jolt.destroy(objFilter);
            Jolt.destroy(bodyFilter);
            Jolt.destroy(shapeFilter);
            Jolt.destroy(velVec);
            Jolt.destroy(gravVec);
            Jolt.destroy(posTmp);
            charShape.Release();
        };

        const ctrl = { step: stepChar, teleport, getPos, dispose: disposeCtrl };
        charControllers.add(ctrl);
        return ctrl;
    };

    const populateCityColliders = (cityData, heightAtFn, collisionSectors = []) => {
        const chunkSize = (WORLD_HALF * 2) / 3;
        for (let cz = 0; cz < 3; cz += 1) {
            const z0 = -WORLD_HALF + cz * chunkSize;
            const cells = cz === 1 ? 64 : 128;
            const n = cells + 1;
            const stepM = chunkSize / cells;
            for (let cx = 0; cx < 3; cx += 1) {
                const x0 = -WORLD_HALF + cx * chunkSize;
                const heights = new Float32Array(n * n);
                for (let j = 0; j < n; j += 1) {
                    const wz = z0 + j * stepM;
                    for (let i = 0; i < n; i += 1) {
                        const wx = x0 + i * stepM;
                        heights[j * n + i] = heightAtFn(wx, wz) + SURFACE_LIFT.terrainOffset;
                    }
                }
                createHeightfieldChunk({ x: x0, z: z0, size: chunkSize, cells, heights });
            }
        }

        for (const sec of collisionSectors) {
            createStaticMesh({ positions: sec.positions, indices: sec.indices, friction: 0.92 });
        }

        const compound = createStaticCompound(cityData.staticBoxes, 0, 0);
        if (!compound) {
            for (const b of cityData.staticBoxes) createStaticBox(b);
        }

        const sh = cityData.safehouse;
        createStaticBox({ x: sh.x, y: sh.y - 0.55, z: sh.z, hx: 17, hy: 0.6, hz: 11 });
        createStaticBox({ x: 0, y: 0.2, z: 322, hx: 7, hy: 0.7, hz: 36 });

        if (!collisionSectors || collisionSectors.length === 0) {
            const qTmp = new THREE.Quaternion();
            const eTmp = new THREE.Euler();
            for (const r of cityData.ramps) {
                eTmp.set(-Math.atan2(r.h, r.l), r.yaw, 0, "YXZ");
                qTmp.setFromEuler(eTmp);
                createStaticBox({
                    x: r.x,
                    y: r.y + r.h * 0.5,
                    z: r.z,
                    hx: r.w * 0.5,
                    hy: 0.24,
                    hz: r.l * 0.5,
                    rotation: { x: qTmp.x, y: qTmp.y, z: qTmp.z, w: qTmp.w },
                    friction: 1.0
                });
            }
        }

        const propBodies = [];
        for (const p of cityData.dynamicProps) {
            const body = createDynamicBox({
                x: p.x,
                y: p.y,
                z: p.z,
                hx: 0.28,
                hy: 0.52,
                hz: 0.28,
                mass: p.kind === "cone" ? 12 : 45,
                activate: false
            });
            propBodies.push({ body, kind: p.kind });
        }
        return propBodies;
    };

    const dispose = () => {
        for (const ctrl of Array.from(charControllers)) ctrl.dispose();
        for (const body of Array.from(trackedBodies)) removeBody(body);
        for (const shape of boxShapes.values()) shape.Release();
        boxShapes.clear();
        for (const bf of ray.ignore.values()) Jolt.destroy(bf);
        ray.ignore.clear();
        Jolt.destroy(ray.ray);
        Jolt.destroy(ray.collector);
        Jolt.destroy(ray.dir);
        Jolt.destroy(ray.origin);
        Jolt.destroy(ray.settings);
        Jolt.destroy(ray.shape);
        Jolt.destroy(ray.anyBody);
        Jolt.destroy(ray.obj);
        Jolt.destroy(ray.bp);
        Jolt.destroy(sPos);
        Jolt.destroy(sRot);
        Jolt.destroy(sHalf);
        Jolt.destroy(jolt);
    };

    return {
        Jolt,
        jolt,
        physicsSystem,
        bodyInterface,
        layers: { NON_MOVING: LAYER_NON_MOVING, MOVING: LAYER_MOVING },
        get fixedDt() {
            return o.fixedDt;
        },
        step,
        boxShape,
        createDynamicShape,
        createDynamicBox,
        createStaticBox,
        createKinematicBox,
        moveKinematic,
        teleportBody,
        createStaticCompound,
        createStaticMesh,
        createHeightfieldChunk,
        createCharacterController,
        sampleGroundY,
        populateCityColliders,
        removeBody,
        castRay,
        dispose
    };
}

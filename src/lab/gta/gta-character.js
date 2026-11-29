import * as THREE from "three";
import { computeCameraRelativeMove, dampAngle } from "./gta-camera-math.js";
import { WORLD_HALF, heightAt } from "./gta-road-graph.js";
import { buildStreetwearCharacterRig } from "./gta-player-mesh.js";

function canMoveStep(world, pos, dx, dz) {
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.0005 || !world) return true;
    const ux = dx / dist;
    const uz = dz / dist;
    const px = -uz * 0.28;
    const pz = ux * 0.28;
    const reach = dist + 0.42;
    const probes = [
        [0, 0.55, 0],
        [0, 1.25, 0],
        [px, 0.85, pz],
        [-px, 0.85, -pz]
    ];
    for (let i = 0; i < probes.length; i += 1) {
        const [ox, oy, oz] = probes[i];
        const hit = world.castRay(
            { x: pos.x + ox, y: pos.y + oy, z: pos.z + oz },
            { x: ux, y: 0, z: uz },
            reach
        );
        if (hit) return false;
    }
    return true;
}

function animateStreetwearRig(rig, dt, moveMag, sprint, grounded, state) {
    const b = rig.bones;
    state.idlePhase = (state.idlePhase || 0) + dt * 1.8;

    if (!grounded) {
        const lerpRate = 1 - Math.exp(-12 * dt);
        b.hips.position.y += (0.94 - b.hips.position.y) * lerpRate;
        b.spine.rotation.x += (0.08 - b.spine.rotation.x) * lerpRate;
        b.rThigh.rotation.x += (-0.42 - b.rThigh.rotation.x) * lerpRate;
        b.rShin.rotation.x += (0.68 - b.rShin.rotation.x) * lerpRate;
        b.lThigh.rotation.x += (0.18 - b.lThigh.rotation.x) * lerpRate;
        b.lShin.rotation.x += (0.35 - b.lShin.rotation.x) * lerpRate;
        b.rArm.rotation.x += (-0.35 - b.rArm.rotation.x) * lerpRate;
        b.lArm.rotation.x += (-0.45 - b.lArm.rotation.x) * lerpRate;
        b.rArm.rotation.z += (-0.28 - b.rArm.rotation.z) * lerpRate;
        b.lArm.rotation.z += (0.28 - b.lArm.rotation.z) * lerpRate;
        return;
    }

    if (moveMag > 0.05) {
        const rate = sprint ? 12.6 : 8.4;
        state.walkPhase += dt * rate;
        const p = state.walkPhase;
        const legAmp = sprint ? 0.68 : 0.42;
        const armAmp = sprint ? 0.72 : 0.36;
        const rSwing = Math.sin(p) * legAmp;
        const lSwing = -rSwing;

        const rKnee = Math.max(0.06, Math.sin(p - 0.55) * (sprint ? 0.92 : 0.52) + (sprint ? 0.35 : 0.14));
        const lKnee = Math.max(0.06, Math.sin(p + Math.PI - 0.55) * (sprint ? 0.92 : 0.52) + (sprint ? 0.35 : 0.14));

        b.rThigh.rotation.x = rSwing;
        b.lThigh.rotation.x = lSwing;
        b.rShin.rotation.x = rKnee;
        b.lShin.rotation.x = lKnee;
        b.rFoot.rotation.x = Math.sin(p + 0.7) * (sprint ? 0.32 : 0.18);
        b.lFoot.rotation.x = Math.sin(p + Math.PI + 0.7) * (sprint ? 0.32 : 0.18);

        b.rArm.rotation.x = -Math.sin(p) * armAmp;
        b.lArm.rotation.x = Math.sin(p) * armAmp;
        b.rArm.rotation.z = -0.16;
        b.lArm.rotation.z = 0.16;
        b.rForeArm.rotation.x = -(sprint ? 0.92 : 0.32) - Math.max(0, Math.sin(p)) * (sprint ? 0.25 : 0.14);
        b.lForeArm.rotation.x = -(sprint ? 0.92 : 0.32) - Math.max(0, -Math.sin(p)) * (sprint ? 0.25 : 0.14);

        const bounce = Math.abs(Math.cos(p)) * (sprint ? 0.048 : 0.024);
        b.hips.position.y = 0.9 - (sprint ? 0.025 : 0.01) + bounce;
        b.hips.rotation.y = Math.cos(p) * (sprint ? 0.07 : 0.04);
        b.chest.rotation.y = -Math.cos(p) * (sprint ? 0.11 : 0.06);
        b.spine.rotation.x = sprint ? 0.16 : 0.04;
        b.head.rotation.x = sprint ? -0.1 : -0.02;
        b.head.rotation.y = Math.sin(p * 0.5) * 0.02;
        return;
    }

    const damp = Math.exp(-10 * dt);
    const breath = Math.sin(state.idlePhase);
    b.hips.position.y = 0.9 + breath * 0.004;
    b.hips.rotation.y *= damp;
    b.spine.rotation.x = b.spine.rotation.x * damp + 0.015 * (1 - damp);
    b.chest.rotation.x = breath * 0.018;
    b.chest.rotation.y *= damp;
    b.head.rotation.x = -0.015 + breath * 0.012;
    b.head.rotation.y = Math.sin(state.idlePhase * 0.45) * 0.05;

    b.rThigh.rotation.x *= damp;
    b.lThigh.rotation.x *= damp;
    b.rShin.rotation.x = b.rShin.rotation.x * damp + 0.04 * (1 - damp);
    b.lShin.rotation.x = b.lShin.rotation.x * damp + 0.04 * (1 - damp);
    b.rFoot.rotation.x *= damp;
    b.lFoot.rotation.x *= damp;

    b.rArm.rotation.x = b.rArm.rotation.x * damp + 0.02 * (1 - damp);
    b.lArm.rotation.x = b.lArm.rotation.x * damp + 0.02 * (1 - damp);
    b.rArm.rotation.z = b.rArm.rotation.z * damp + (-0.16 - breath * 0.012) * (1 - damp);
    b.lArm.rotation.z = b.lArm.rotation.z * damp + (0.16 + breath * 0.012) * (1 - damp);
    b.rForeArm.rotation.x = b.rForeArm.rotation.x * damp + (-0.18 + breath * 0.02) * (1 - damp);
    b.lForeArm.rotation.x = b.lForeArm.rotation.x * damp + (-0.18 + breath * 0.02) * (1 - damp);
}

export function createGtaCharacter(scene, spawn = { x: 0, y: 12.6, z: -304 }) {
    const root = new THREE.Group();
    root.position.set(spawn.x, spawn.y, spawn.z);

    const rig = buildStreetwearCharacterRig();
    root.add(rig.group);
    scene.add(root);

    const state = {
        pos: new THREE.Vector3(spawn.x, spawn.y, spawn.z),
        vel: new THREE.Vector3(),
        yaw: 0,
        grounded: true,
        walkPhase: 0,
        idlePhase: 0,
        visible: true
    };

    const setVisible = (v) => {
        state.visible = v;
        root.visible = v;
    };

    const place = (x, y, z, yaw = 0) => {
        state.pos.set(x, y, z);
        state.vel.set(0, 0, 0);
        state.yaw = yaw;
        state.grounded = true;
        root.position.copy(state.pos);
        root.rotation.y = yaw;
    };

    const update = (dt, input, cameraYaw, world) => {
        if (!state.visible) return;
        const fwd = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
        const side = (input.right ? 1 : 0) - (input.left ? 1 : 0);
        const sprint = Boolean(input.sprint);
        const speed = sprint ? 9.8 : 4.9;
        const mv = computeCameraRelativeMove(fwd, side, cameraYaw, speed);
        const moveMag = mv.moveMag;
        const mx = mv.mx;
        const mz = mv.mz;
        if (mv.desiredYaw !== null) {
            state.yaw = dampAngle(state.yaw, mv.desiredYaw, 14, dt);
        }

        const stepX = mx * dt;
        const stepZ = mz * dt;
        if (canMoveStep(world, state.pos, stepX, stepZ)) {
            state.pos.x += stepX;
            state.pos.z += stepZ;
        } else {
            if (Math.abs(stepX) > 0.0005 && canMoveStep(world, state.pos, stepX, 0)) {
                state.pos.x += stepX;
            }
            if (Math.abs(stepZ) > 0.0005 && canMoveStep(world, state.pos, 0, stepZ)) {
                state.pos.z += stepZ;
            }
        }

        state.pos.x = Math.max(-WORLD_HALF + 8, Math.min(WORLD_HALF - 8, state.pos.x));
        state.pos.z = Math.max(-WORLD_HALF + 8, Math.min(WORLD_HALF - 8, state.pos.z));

        if (input.jump && state.grounded) {
            state.vel.y = 6.8;
            state.grounded = false;
        }
        state.vel.y -= 19.6 * dt;
        state.pos.y += state.vel.y * dt;

        let groundY = heightAt(state.pos.x, state.pos.z);
        if (world) {
            const downHit = world.castRay(
                { x: state.pos.x, y: state.pos.y + 1.4, z: state.pos.z },
                { x: 0, y: -1, z: 0 },
                4.2
            );
            if (downHit && downHit.point.y > groundY - 0.5) {
                groundY = Math.max(groundY, downHit.point.y);
            }
        }
        if (state.pos.y <= groundY + 0.02) {
            state.pos.y = groundY + 0.02;
            state.vel.y = 0;
            state.grounded = true;
        }

        root.position.copy(state.pos);
        root.rotation.y = state.yaw;
        animateStreetwearRig(rig, dt, moveMag, sprint, state.grounded, state);
    };

    const dispose = () => {
        rig.dispose();
        scene.remove(root);
    };

    return { root, state, setVisible, place, update, dispose };
}

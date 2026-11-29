export const DEFAULT_LEAD_MS = 18;
export const DEFAULT_MAX_SPEED = 4200;
export const DEFAULT_DECAY_TAU_MS = 14;
const MIN_SPEED_PX = 35;
const MAX_LEAD_AGE_MS = 90;
const IDLE_GRACE_MS = 22;

function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
}

export function createMotionTracker(options = {}) {
    const maxSpeed = options.maxSpeed ?? DEFAULT_MAX_SPEED;
    const decayTauMs = options.decayTauMs ?? DEFAULT_DECAY_TAU_MS;
    const minSpeed = options.minSpeed ?? MIN_SPEED_PX;
    let lastX = null;
    let lastY = null;
    let lastMoveMs = 0;
    let lastSampleMs = 0;
    let vx = 0;
    let vy = 0;

    const sample = (x, y, nowMs = Date.now()) => {
        if (lastX === null || lastY === null) {
            lastX = x;
            lastY = y;
            lastSampleMs = nowMs;
            lastMoveMs = nowMs;
            return { vx: 0, vy: 0, at: nowMs, moving: false };
        }
        const dx = x - lastX;
        const dy = y - lastY;
        const stepDist = Math.abs(dx) + Math.abs(dy);
        if (stepDist >= 2) {
            const dtMove = clamp(nowMs - (lastMoveMs || lastSampleMs), 6, 80);
            const rawVx = clamp((dx * 1000) / dtMove, -maxSpeed, maxSpeed);
            const rawVy = clamp((dy * 1000) / dtMove, -maxSpeed, maxSpeed);
            vx = vx * 0.35 + rawVx * 0.65;
            vy = vy * 0.35 + rawVy * 0.65;
            lastX = x;
            lastY = y;
            lastMoveMs = nowMs;
            lastSampleMs = nowMs;
        } else {
            lastX = x;
            lastY = y;
            const sinceMove = nowMs - lastMoveMs;
            if (sinceMove > IDLE_GRACE_MS) {
                const dtIdle = Math.max(1, nowMs - lastSampleMs);
                const decay = Math.exp(-dtIdle / decayTauMs);
                vx *= decay;
                vy *= decay;
                if (Math.hypot(vx, vy) < minSpeed) {
                    vx = 0;
                    vy = 0;
                }
            }
            lastSampleMs = nowMs;
        }
        return {
            vx: Math.round(vx),
            vy: Math.round(vy),
            at: lastMoveMs,
            moving: vx !== 0 || vy !== 0
        };
    };

    const getMotion = () => ({
        vx: Math.round(vx),
        vy: Math.round(vy),
        at: lastMoveMs
    });

    const reset = () => {
        lastX = null;
        lastY = null;
        vx = 0;
        vy = 0;
        lastMoveMs = 0;
        lastSampleMs = 0;
    };

    return {
        sample,
        getMotion,
        isMoving: () => vx !== 0 || vy !== 0,
        reset
    };
}

export function projectShape(shape, motion, nowEpochMs = Date.now(), leadMs = DEFAULT_LEAD_MS) {
    if (!shape || !motion || leadMs <= 0) return shape;
    if (!motion.vx && !motion.vy) return shape;
    const age = nowEpochMs - (motion.at || 0);
    if (age < 0 || age > MAX_LEAD_AGE_MS) return shape;
    const scale = (leadMs / 1000) * Math.exp(-age / 24);
    const ox = motion.vx * scale;
    const oy = motion.vy * scale;
    const cx = (typeof shape.cx === "number" ? shape.cx : shape.x + shape.w * 0.5) + ox;
    const cy = (typeof shape.cy === "number" ? shape.cy : shape.y + shape.h * 0.5) + oy;
    return {
        ...shape,
        x: shape.x + ox,
        y: shape.y + oy,
        cx,
        cy
    };
}

export function buildPredictedScene(windows, selfId, selfShape, selfMotion, nowEpochMs = Date.now(), leadMs = DEFAULT_LEAD_MS) {
    const predSelf = projectShape(selfShape, selfMotion, nowEpochMs, leadMs);
    const sceneOffset = { x: -predSelf.x, y: -predSelf.y };
    const predictedWindows = new Array(windows.length);
    for (let i = 0; i < windows.length; i += 1) {
        const w = windows[i];
        if (!w || !w.shape) {
            predictedWindows[i] = w;
            continue;
        }
        const m = w.id === selfId ? selfMotion : w.motion;
        predictedWindows[i] = m ? { ...w, shape: projectShape(w.shape, m, nowEpochMs, leadMs) } : w;
    }
    return { sceneOffset, windows: predictedWindows };
}

let cachedMidnightMs = 0;

export function getProceduralTime() {
    const nowMs = Date.now();
    const elapsed = nowMs - cachedMidnightMs;
    if (cachedMidnightMs === 0 || elapsed < 0 || elapsed >= 86400000) {
        const now = new Date(nowMs);
        cachedMidnightMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    }
    return (nowMs - cachedMidnightMs) / 1000.0;
}

export function createOrthoMatrix(w, h, near = -2000, far = 2000) {
    const width = Math.max(1, w);
    const height = Math.max(1, h);
    const out = new Float32Array(16);
    out[0] = 2 / width;
    out[5] = -2 / height;
    out[10] = -2 / (far - near);
    out[12] = -1;
    out[13] = 1;
    out[14] = -(far + near) / (far - near);
    out[15] = 1;
    return out;
}

export function multiplyMatrix(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c += 1) {
        for (let r = 0; r < 4; r += 1) {
            out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
        }
    }
    return out;
}

export function createTransformMatrix(tx, ty, tz, rx, ry, rz, sx = 1, sy = 1, sz = 1) {
    const cx = Math.cos(rx);
    const sx_ = Math.sin(rx);
    const cy = Math.cos(ry);
    const sy_ = Math.sin(ry);
    const cz = Math.cos(rz);
    const sz_ = Math.sin(rz);
    const m = new Float32Array(16);
    m[0] = (cy * cz) * sx;
    m[1] = (cy * sz_) * sx;
    m[2] = (-sy_) * sx;
    m[4] = (sx_ * sy_ * cz - cx * sz_) * sy;
    m[5] = (sx_ * sy_ * sz_ + cx * cz) * sy;
    m[6] = (sx_ * cy) * sy;
    m[8] = (cx * sy_ * cz + sx_ * sz_) * sz;
    m[9] = (cx * sy_ * sz_ - sx_ * cz) * sz;
    m[10] = (cx * cy) * sz;
    m[12] = tx;
    m[13] = ty;
    m[14] = tz;
    m[15] = 1;
    return m;
}

export function getWindowColors(index, theme = "staal") {
    const palettes = {
        staal: [
            { outer: [0.0, 0.95, 0.46], core: [1.0, 0.09, 0.28] },
            { outer: [1.0, 0.09, 0.28], core: [0.0, 0.95, 0.46] },
            { outer: [0.08, 0.85, 1.0], core: [1.0, 0.55, 0.0] },
            { outer: [1.0, 0.55, 0.0], core: [0.08, 0.85, 1.0] }
        ],
        cyberpunk: [
            { outer: [0.1, 0.88, 1.0], core: [0.95, 0.15, 0.85] },
            { outer: [0.95, 0.15, 0.85], core: [0.1, 0.88, 1.0] },
            { outer: [1.0, 0.85, 0.1], core: [0.2, 0.4, 1.0] },
            { outer: [0.2, 0.4, 1.0], core: [1.0, 0.85, 0.1] }
        ],
        solar: [
            { outer: [1.0, 0.72, 0.12], core: [1.0, 0.18, 0.1] },
            { outer: [1.0, 0.18, 0.1], core: [1.0, 0.72, 0.12] }
        ],
        emerald: [
            { outer: [0.0, 0.98, 0.6], core: [0.2, 0.6, 1.0] },
            { outer: [0.2, 0.6, 1.0], core: [0.0, 0.98, 0.6] }
        ]
    };
    const list = palettes[theme] || palettes.staal;
    return list[index % list.length];
}

export function getWindowColor(index, theme = "staal") {
    return getWindowColors(index, theme).outer;
}

export function buildCubeVertices(s = 100) {
    const h = s * 0.5;
    const v = [
        [-h, -h, -h], [h, -h, -h], [h, -h, -h], [h, h, -h], [h, h, -h], [-h, h, -h], [-h, h, -h], [-h, -h, -h],
        [-h, -h, h], [h, -h, h], [h, -h, h], [h, h, h], [h, h, h], [-h, h, h], [-h, h, h], [-h, -h, h],
        [-h, -h, -h], [-h, -h, h], [h, -h, -h], [h, -h, h], [h, h, -h], [h, h, h], [-h, h, -h], [-h, h, h]
    ];
    return new Float32Array(v.flat());
}

export function buildIcosahedronVertices(r = 75) {
    const t = (1.0 + Math.sqrt(5.0)) / 2.0;
    const pts = [
        [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
        [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
        [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]
    ];
    const len = Math.hypot(1, t);
    const normPts = pts.map(([x, y, z]) => [(x / len) * r, (y / len) * r, (z / len) * r]);
    const edges = [
        [0, 11], [0, 5], [0, 1], [0, 7], [0, 10], [1, 5], [5, 11], [11, 10], [10, 7], [7, 1],
        [3, 9], [3, 4], [3, 2], [3, 6], [3, 8], [4, 9], [9, 8], [8, 6], [6, 2], [2, 4],
        [1, 9], [5, 4], [11, 2], [10, 6], [7, 8], [1, 8], [5, 9], [11, 4], [10, 2], [7, 6]
    ];
    const out = [];
    for (const [a, b] of edges) out.push(...normPts[a], ...normPts[b]);
    return new Float32Array(out);
}

export function buildTorusKnotVertices(r = 65, tube = 22, p = 2, q = 3, seg = 120) {
    const pts = [];
    for (let i = 0; i < seg; i += 1) {
        const phi = (i / seg) * Math.PI * 2;
        const r_ = r + tube * Math.cos(q * phi);
        pts.push([r_ * Math.cos(p * phi), r_ * Math.sin(p * phi), tube * Math.sin(q * phi)]);
    }
    const out = [];
    for (let i = 0; i < seg; i += 1) out.push(...pts[i], ...pts[(i + 1) % seg]);
    return new Float32Array(out);
}

export function buildSphereVertices(r = 75, latCount = 8, lonCount = 12) {
    const out = [];
    for (let i = 1; i < latCount; i += 1) {
        const phi = (i / latCount) * Math.PI;
        const rad = r * Math.sin(phi);
        const y = r * Math.cos(phi);
        for (let j = 0; j < lonCount; j += 1) {
            const th1 = (j / lonCount) * Math.PI * 2;
            const th2 = ((j + 1) / lonCount) * Math.PI * 2;
            out.push(rad * Math.cos(th1), y, rad * Math.sin(th1), rad * Math.cos(th2), y, rad * Math.sin(th2));
        }
    }
    return new Float32Array(out);
}

export function buildCoreVertices(r = 55, h = 110, seg = 16) {
    const out = [];
    const hh = h * 0.5;
    for (let i = 0; i < seg; i += 1) {
        const th1 = (i / seg) * Math.PI * 2;
        const th2 = ((i + 1) / seg) * Math.PI * 2;
        out.push(r * Math.cos(th1), -hh, r * Math.sin(th1), r * Math.cos(th2), -hh, r * Math.sin(th2));
        out.push(r * Math.cos(th1), 0, r * Math.sin(th1), r * Math.cos(th2), 0, r * Math.sin(th2));
        out.push(r * Math.cos(th1), hh, r * Math.sin(th1), r * Math.cos(th2), hh, r * Math.sin(th2));
    }
    return new Float32Array(out);
}

export function getGeometryVertices(type, size = 110) {
    switch (type) {
    case "icosahedron": return buildIcosahedronVertices(size * 0.72);
    case "torusknot": return buildTorusKnotVertices(size * 0.65, size * 0.22);
    case "sphere": return buildSphereVertices(size * 0.72);
    case "core": return buildCoreVertices(size * 0.55, size * 1.1);
    case "box":
    default:
        return buildCubeVertices(size);
    }
}

function setPt(out, p, x, y, z, r, g, b, sz) {
    out[p] = x;
    out[p + 1] = y;
    out[p + 2] = z;
    out[p + 3] = r;
    out[p + 4] = g;
    out[p + 5] = b;
    out[p + 6] = sz;
    return p + 7;
}

export function appendOrbParticles(out, cx, cy, radius, count, time, colOuter, colCore, ptr = out.length) {
    const phiGold = Math.PI * (3 - Math.sqrt(5));
    const outerCount = Math.floor(count * 0.7);
    const outerDenom = Math.max(1, outerCount - 1);
    let p = ptr;
    for (let i = 0; i < outerCount; i += 1) {
        const y = 1 - (i / outerDenom) * 2;
        const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = phiGold * i + time * 0.4;
        const volFrac = 0.55 + 0.45 * Math.sqrt(((i * 1.3247) % 1));
        const r = radius * volFrac * (1 + 0.15 * Math.sin(3 * theta + time * 1.5) * Math.cos(4 * y - time));
        p = setPt(out, p, cx + Math.cos(theta) * radiusAtY * r, cy + y * r, Math.sin(theta) * radiusAtY * r, colOuter[0], colOuter[1], colOuter[2], 5.0 + 3.0 * Math.sin(i * 1.7 + time * 2));
    }
    const coreCount = count - outerCount;
    const coreDenom = Math.max(1, coreCount - 1);
    const coreR = radius * 0.44;
    for (let i = 0; i < coreCount; i += 1) {
        const y = 1 - (i / coreDenom) * 2;
        const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = phiGold * i - time * 0.7;
        const volFrac = 0.3 + 0.7 * Math.sqrt(((i * 1.4142) % 1));
        const r = coreR * volFrac * (1 + 0.12 * Math.sin(5 * theta - time * 2));
        p = setPt(out, p, cx + Math.cos(theta) * radiusAtY * r, cy + y * r, Math.sin(theta) * radiusAtY * r, colCore[0], colCore[1], colCore[2], 5.5 + 3.0 * Math.cos(i * 2.3 + time * 3));
    }
    return p;
}

export function appendBridgeParticles(out, ax, ay, bx, by, count, time, colA, colB, radius = 140, ptr = out.length) {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 10) return ptr;
    const nx = -dy / len;
    const ny = dx / len;
    const streamCount = 24;
    const laneDenom = Math.max(1, Math.ceil(count / streamCount));
    let p = ptr;
    for (let i = 0; i < count; i += 1) {
        const s = i % streamCount;
        const dir = s % 2 === 0 ? 1 : -1;
        const lanePos = Math.floor(i / streamCount) / laneDenom;
        const uRaw = (lanePos + s * 0.041 + time * dir * 0.095) % 1.0;
        const u = uRaw < 0 ? uRaw + 1.0 : uRaw;
        const dCenter = (u - 0.5) * 2.0;
        const phase = (s * Math.PI * 2) / streamCount;
        const radialTier = 0.24 + 0.76 * Math.sqrt(((s * 0.6180339887) % 1));
        const r = radius * 0.94 * (0.24 + 0.76 * dCenter * dCenter) * radialTier * (1.0 + 0.035 * Math.sin(u * Math.PI * 2.0 - time * 1.1 * dir + phase));
        const angle = phase + u * Math.PI * 2.0 * (0.24 + (s % 3) * 0.14) * dir + time * 0.34 * dir;
        const off = Math.cos(angle) * r;
        const sz = (3.2 + (1.0 - radialTier) * 2.0) + 1.6 * Math.sin(u * Math.PI);
        const invU = 1.0 - u;
        p = setPt(out, p, ax + dx * u + nx * off, ay + dy * u + ny * off, Math.sin(angle) * r, colA[0] * invU + colB[0] * u, colA[1] * invU + colB[1] * u, colA[2] * invU + colB[2] * u, sz);
    }
    return p;
}

export function generateWormholeSceneData(windows, sceneOffset, time, theme = "staal", includeBridge = true, scratch = null) {
    if (!Array.isArray(windows) || windows.length === 0) return new Float32Array(0);
    const sorted = windows.length > 1 ? [...windows].sort((a, b) => a.id - b.id) : windows;
    const n = sorted.length;
    const pairCount = includeBridge && n > 1 ? (n * (n - 1)) / 2 : 0;
    const needed = (n * 1400 + pairCount * 2200) * 7;
    const buf = scratch && scratch.buf && scratch.buf.length >= needed ? scratch.buf : new Float32Array(needed);
    if (scratch) scratch.buf = buf;
    let ptr = 0;
    for (let i = 0; i < n; i += 1) {
        const win = sorted[i];
        const cx = (typeof win.shape.cx === "number" ? win.shape.cx : win.shape.x + win.shape.w * 0.5) + sceneOffset.x;
        const cy = (typeof win.shape.cy === "number" ? win.shape.cy : win.shape.y + win.shape.h * 0.5) + sceneOffset.y;
        const cols = getWindowColors(i, theme);
        ptr = appendOrbParticles(buf, cx, cy, 140, 1400, time + i * 2, cols.outer, cols.core, ptr);
    }
    if (includeBridge && n > 1) {
        for (let i = 0; i < n; i += 1) {
            for (let j = i + 1; j < n; j += 1) {
                const wa = sorted[i].shape;
                const wb = sorted[j].shape;
                const ax = (typeof wa.cx === "number" ? wa.cx : wa.x + wa.w * 0.5) + sceneOffset.x;
                const ay = (typeof wa.cy === "number" ? wa.cy : wa.y + wa.h * 0.5) + sceneOffset.y;
                const bx = (typeof wb.cx === "number" ? wb.cx : wb.x + wb.w * 0.5) + sceneOffset.x;
                const by = (typeof wb.cy === "number" ? wb.cy : wb.y + wb.h * 0.5) + sceneOffset.y;
                const colA = getWindowColors(i, theme).outer;
                const colB = getWindowColors(j, theme).outer;
                ptr = appendBridgeParticles(buf, ax, ay, bx, by, 2200, time, colA, colB, 140, ptr);
            }
        }
    }
    return ptr === buf.length ? buf : buf.subarray(0, ptr);
}

export function createParticleSwarm(count = 64) {
    const out = new Float32Array(count * 6);
    for (let i = 0; i < count; i += 1) {
        out[i * 6] = (Math.random() - 0.5) * 800;
        out[i * 6 + 1] = (Math.random() - 0.5) * 600;
        out[i * 6 + 2] = (Math.random() - 0.5) * 200;
        out[i * 6 + 3] = (Math.random() - 0.5) * 40;
        out[i * 6 + 4] = (Math.random() - 0.5) * 40;
        out[i * 6 + 5] = (Math.random() - 0.5) * 20;
    }
    return out;
}

export function updateParticleSwarm(particles, windows, time) {
    if (!particles) return;
    const count = particles.length / 6;
    for (let i = 0; i < count; i += 1) {
        particles[i * 6] += Math.sin(time + i) * 0.6;
        particles[i * 6 + 1] += Math.cos(time + i * 1.3) * 0.6;
    }
}

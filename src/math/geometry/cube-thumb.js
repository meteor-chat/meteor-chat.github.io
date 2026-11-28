const VERTICES = [
    [-1, -1, -1],
    [ 1, -1, -1],
    [ 1,  1, -1],
    [-1,  1, -1],
    [-1, -1,  1],
    [ 1, -1,  1],
    [ 1,  1,  1],
    [-1,  1,  1]
];

const EDGES = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7]
];

const FACES = [
    [0, 1, 2, 3],
    [5, 4, 7, 6],
    [4, 0, 3, 7],
    [1, 5, 6, 2],
    [3, 2, 6, 7],
    [4, 5, 1, 0]
];

const PITCH = -0.42;
const ROLL = 0.1;
const COS_P = Math.cos(PITCH);
const SIN_P = Math.sin(PITCH);
const COS_R = Math.cos(ROLL);
const SIN_R = Math.sin(ROLL);
const SCALE = 33;
const DIST = 4.5;
const SPEED = 0.02;

let currentCanvas = null;
let currentCtx = null;
let animId = null;
let isVisible = false;
let angleY = 0;
let lastFrameTs = 0;

const rotVerts = VERTICES.map(() => ({ px: 0, py: 0, z: 0 }));
const sortedFaces = FACES.map((face) => ({ face, z: 0 }));

function renderFrame() {
    if (!currentCtx || !currentCanvas) return;
    const w = currentCanvas.width;
    const h = currentCanvas.height;
    const cx = w / 2;
    const cy = h / 2;

    currentCtx.clearRect(0, 0, w, h);

    const cosY = Math.cos(angleY);
    const sinY = Math.sin(angleY);

    for (let i = 0; i < VERTICES.length; i += 1) {
        const v = VERTICES[i];
        const x1 = v[0] * cosY + v[2] * sinY;
        const y1 = v[1];
        const z1 = -v[0] * sinY + v[2] * cosY;

        const y2 = y1 * COS_P - z1 * SIN_P;
        const z2 = y1 * SIN_P + z1 * COS_P;

        const x3 = x1 * COS_R - y2 * SIN_R;
        const y3 = x1 * SIN_R + y2 * COS_R;

        const k = DIST / (DIST - z2);
        rotVerts[i].px = cx + x3 * SCALE * k;
        rotVerts[i].py = cy + y3 * SCALE * k;
        rotVerts[i].z = z2;
    }

    for (let i = 0; i < FACES.length; i += 1) {
        const f = FACES[i];
        sortedFaces[i].face = f;
        sortedFaces[i].z = (rotVerts[f[0]].z + rotVerts[f[1]].z + rotVerts[f[2]].z + rotVerts[f[3]].z) * 0.25;
    }
    sortedFaces.sort((a, b) => a.z - b.z);

    for (let i = 0; i < sortedFaces.length; i += 1) {
        const sf = sortedFaces[i];
        const f = sf.face;
        currentCtx.beginPath();
        currentCtx.moveTo(rotVerts[f[0]].px, rotVerts[f[0]].py);
        currentCtx.lineTo(rotVerts[f[1]].px, rotVerts[f[1]].py);
        currentCtx.lineTo(rotVerts[f[2]].px, rotVerts[f[2]].py);
        currentCtx.lineTo(rotVerts[f[3]].px, rotVerts[f[3]].py);
        currentCtx.closePath();
        currentCtx.fillStyle = sf.z > 0 ? "rgba(56, 189, 248, 0.22)" : "rgba(30, 64, 175, 0.12)";
        currentCtx.fill();
    }

    currentCtx.strokeStyle = "#38bdf8";
    currentCtx.lineWidth = 3;
    currentCtx.lineCap = "round";
    currentCtx.lineJoin = "round";

    currentCtx.beginPath();
    for (let k = 0; k < EDGES.length; k += 1) {
        const e = EDGES[k];
        currentCtx.moveTo(rotVerts[e[0]].px, rotVerts[e[0]].py);
        currentCtx.lineTo(rotVerts[e[1]].px, rotVerts[e[1]].py);
    }
    currentCtx.stroke();
}

function loop(ts) {
    if (!isVisible || document.hidden) {
        animId = null;
        return;
    }
    const now = typeof ts === "number" ? ts : performance.now();
    if (!lastFrameTs || now - lastFrameTs >= 40) {
        lastFrameTs = now;
        angleY += SPEED * 2;
        if (angleY > Math.PI * 2) angleY -= Math.PI * 2;
        renderFrame();
    }
    animId = requestAnimationFrame(loop);
}

export function initCubeThumbnail() {
    const canvas = document.getElementById("cube-card-thumb");
    if (!canvas) return;
    currentCanvas = canvas;
    currentCtx = canvas.getContext("2d", { willReadFrequently: true });
    if (!currentCtx) return;

    const card = canvas.closest(".math-card") || canvas;
    const reducedMotion = typeof window.matchMedia === "function"
        && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (typeof window !== "undefined" && "IntersectionObserver" in window) {
        const observer = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                const nowVisible = entry.isIntersecting && !card.classList.contains("math-hidden");
                if (nowVisible && !isVisible) {
                    isVisible = true;
                    renderFrame();
                    if (!reducedMotion && !animId) {
                        lastFrameTs = 0;
                        animId = requestAnimationFrame(loop);
                    }
                } else if (!nowVisible && isVisible) {
                    isVisible = false;
                }
            });
        }, { threshold: 0.05 });
        observer.observe(card);

        const mutObserver = new MutationObserver(() => {
            const isHidden = card.classList.contains("math-hidden") || card.style.display === "none";
            if (isHidden && isVisible) {
                isVisible = false;
            }
        });
        mutObserver.observe(card, { attributes: true, attributeFilter: ["class", "style"] });
    } else {
        isVisible = true;
        renderFrame();
        if (!reducedMotion) animId = requestAnimationFrame(loop);
    }
}

import * as THREE from "three";
import { PLAYER_SKIN } from "./gta-player-specs.js";

function createCanvas(w, h) {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
}

function finalizeMap(canvas, srgb = true) {
    if (!canvas) return null;
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 4;
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
}

function rgba(hex, alpha) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function softSpot(ctx, x, y, radius, color, alpha) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, rgba(color, alpha));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function drawHeatherHoodieTexture(variant = "torso") {
    const c = createCanvas(512, 512);
    if (!c) return null;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const p = PLAYER_SKIN.palette;

    const bg = ctx.createLinearGradient(0, 0, 0, 512);
    bg.addColorStop(0, p.hoodieLight);
    bg.addColorStop(0.55, p.hoodieMid);
    bg.addColorStop(1, p.hoodieShadow);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 20000; i += 1) {
        const x = (i * 97 + ((i >> 4) * 53)) % 512;
        const y = (i * 193 + ((i >> 3) * 29)) % 512;
        const shade = (i % 3 === 0) ? 206 : (i % 3 === 1 ? 142 : 176);
        ctx.fillStyle = `rgba(${shade},${shade},${shade},0.16)`;
        ctx.fillRect(x, y, 2, 1);
    }

    for (const sx of [128, 384]) {
        const side = ctx.createLinearGradient(sx - 84, 0, sx + 84, 0);
        side.addColorStop(0, rgba(p.hoodieShadow, 0));
        side.addColorStop(0.5, rgba(p.hoodieShadow, 0.6));
        side.addColorStop(1, rgba(p.hoodieShadow, 0));
        ctx.fillStyle = side;
        ctx.fillRect(sx - 84, 0, 168, 512);
    }

    const foldPositions = [95, 178, 256, 334, 417];
    for (let i = 0; i < foldPositions.length; i += 1) {
        const fx = foldPositions[i];
        const fg = ctx.createLinearGradient(fx - 30, 0, fx + 30, 0);
        fg.addColorStop(0, "rgba(64,64,64,0)");
        fg.addColorStop(0.5, "rgba(58,58,58,0.1)");
        fg.addColorStop(1, "rgba(64,64,64,0)");
        ctx.fillStyle = fg;
        ctx.fillRect(fx - 30, 0, 60, 452);
    }

    if (variant === "torso") {
        const chestHighlight = ctx.createRadialGradient(256, 200, 25, 256, 205, 195);
        chestHighlight.addColorStop(0, "rgba(228,228,228,0.24)");
        chestHighlight.addColorStop(0.65, "rgba(170,170,170,0)");
        chestHighlight.addColorStop(1, "rgba(70,70,70,0.16)");
        ctx.fillStyle = chestHighlight;
        ctx.fillRect(0, 0, 512, 455);
        for (const bx of [0, 512]) softSpot(ctx, bx, 160, 120, "#dedede", 0.16);
        softSpot(ctx, 214, 400, 70, p.hoodieShadow, 0.22);
        softSpot(ctx, 300, 410, 64, p.hoodieShadow, 0.2);
    } else if (variant === "sleeve") {
        softSpot(ctx, 256, 318, 58, p.hoodieShadow, 0.34);
        softSpot(ctx, 236, 300, 26, "#dcdcdc", 0.12);
        const shoulder = ctx.createLinearGradient(0, 0, 0, 90);
        shoulder.addColorStop(0, "rgba(226,226,226,0.16)");
        shoulder.addColorStop(1, "rgba(226,226,226,0)");
        ctx.fillStyle = shoulder;
        ctx.fillRect(0, 0, 512, 90);
    } else {
        for (const ex of [0, 512]) {
            const edge = ctx.createLinearGradient(ex, 0, ex === 0 ? 70 : 442, 0);
            edge.addColorStop(0, rgba(p.hoodieShadow, 0.55));
            edge.addColorStop(1, rgba(p.hoodieShadow, 0));
            ctx.fillStyle = edge;
            ctx.fillRect(ex === 0 ? 0 : 442, 0, 70, 512);
        }
        softSpot(ctx, 256, 330, 120, p.hoodieShadow, 0.3);
        softSpot(ctx, 256, 120, 110, "#dcdcdc", 0.14);
        return finalizeMap(c, true);
    }

    const waistGrad = ctx.createLinearGradient(0, 442, 0, 512);
    waistGrad.addColorStop(0, "rgba(70,70,70,0)");
    waistGrad.addColorStop(0.3, "rgba(76,76,76,0.26)");
    waistGrad.addColorStop(1, "rgba(60,60,60,0.32)");
    ctx.fillStyle = waistGrad;
    ctx.fillRect(0, 442, 512, 70);
    ctx.fillStyle = "rgba(54,54,54,0.22)";
    for (let x = 0; x < 512; x += 8) {
        ctx.fillRect(x, 456, 3, 56);
    }

    return finalizeMap(c, true);
}

function drawBackPocket(ctx, cx, p) {
    ctx.beginPath();
    ctx.moveTo(cx - 46, 44);
    ctx.lineTo(cx + 46, 44);
    ctx.lineTo(cx + 41, 114);
    ctx.lineTo(cx, 128);
    ctx.lineTo(cx - 41, 114);
    ctx.closePath();
    ctx.fillStyle = rgba(p.jeansDark, 0.24);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = rgba(p.jeansDark, 0.85);
    ctx.stroke();

    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = rgba(p.jeansStitch, 0.75);
    ctx.beginPath();
    ctx.moveTo(cx - 42, 49);
    ctx.lineTo(cx - 37, 110);
    ctx.lineTo(cx, 123);
    ctx.lineTo(cx + 37, 110);
    ctx.lineTo(cx + 42, 49);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = rgba(p.jeansLight, 0.4);
    ctx.fillRect(cx - 46, 44, 92, 3);
}

function drawDenimPantsTexture(includeBackPockets = true) {
    const c = createCanvas(512, 512);
    if (!c) return null;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const p = PLAYER_SKIN.palette;

    ctx.fillStyle = p.jeansMid;
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 16000; i += 1) {
        const x = (i * 113 + ((i >> 5) * 41)) % 512;
        const y = (i * 227 + ((i >> 3) * 31)) % 512;
        ctx.fillStyle = (i % 2 === 0) ? rgba(p.jeansLight, 0.22) : rgba(p.jeansDark, 0.3);
        ctx.fillRect(x, y, 2, 2);
    }

    ctx.strokeStyle = rgba(p.jeansDark, 0.12);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = -512; k < 512; k += 5) {
        ctx.moveTo(k, 0);
        ctx.lineTo(k + 512, 512);
    }
    ctx.stroke();

    if (includeBackPockets) {
        softSpot(ctx, 256, 160, 170, p.jeansLight, 0.4);
        softSpot(ctx, 256, 268, 95, p.jeansLight, 0.32);
        for (const bx of [0, 512]) softSpot(ctx, bx, 120, 110, p.jeansLight, 0.18);

        ctx.lineCap = "round";
        ctx.strokeStyle = rgba(p.jeansLight, 0.16);
        ctx.lineWidth = 2.5;
        for (let i = 0; i < 4; i += 1) {
            const y = 56 + i * 15;
            ctx.beginPath();
            ctx.moveTo(206 - i * 2, y);
            ctx.quadraticCurveTo(230, y + 5, 246, y + 10);
            ctx.moveTo(306 + i * 2, y);
            ctx.quadraticCurveTo(282, y + 5, 266, y + 10);
            ctx.stroke();
        }
    }

    for (const sx of [128, 384]) {
        const seamShade = ctx.createLinearGradient(sx - 40, 0, sx + 40, 0);
        seamShade.addColorStop(0, rgba(p.jeansDark, 0));
        seamShade.addColorStop(0.5, rgba(p.jeansDark, 0.45));
        seamShade.addColorStop(1, rgba(p.jeansDark, 0));
        ctx.fillStyle = seamShade;
        ctx.fillRect(sx - 40, 0, 80, 512);

        ctx.strokeStyle = rgba(p.jeansDark, 0.85);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, 512);
        ctx.stroke();

        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = rgba(p.jeansStitch, 0.55);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx + 4, 0);
        ctx.lineTo(sx + 4, 512);
        ctx.stroke();
        ctx.setLineDash([]);
    }

    ctx.strokeStyle = rgba(p.jeansDark, 0.24);
    ctx.lineWidth = 3;
    for (const bx of [0, 512]) {
        for (let i = 0; i < 3; i += 1) {
            const y = 282 + i * 11;
            ctx.beginPath();
            ctx.moveTo(bx - 34 + i * 4, y);
            ctx.quadraticCurveTo(bx, y + 7, bx + 34 - i * 4, y);
            ctx.stroke();
        }
    }

    if (includeBackPockets) {
        for (const cx of [0, 512]) drawBackPocket(ctx, cx, p);
    } else {
        ctx.strokeStyle = rgba(p.jeansDark, 0.85);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(256, 0);
        ctx.lineTo(256, 112);
        ctx.moveTo(1, 0);
        ctx.lineTo(1, 512);
        ctx.moveTo(511, 0);
        ctx.lineTo(511, 512);
        ctx.moveTo(0, 46);
        ctx.lineTo(96, 46);
        ctx.moveTo(416, 46);
        ctx.lineTo(512, 46);
        ctx.stroke();

        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = rgba(p.jeansStitch, 0.7);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(270, 0);
        ctx.lineTo(270, 82);
        ctx.quadraticCurveTo(270, 102, 256, 108);
        ctx.moveTo(0, 51);
        ctx.lineTo(96, 51);
        ctx.moveTo(416, 51);
        ctx.lineTo(512, 51);
        ctx.stroke();
        ctx.setLineDash([]);
    }

    for (let k = 0; k < 5; k += 1) {
        const y = 420 + k * 16;
        ctx.strokeStyle = rgba(p.jeansDark, 0.3);
        ctx.lineWidth = 4;
        ctx.beginPath();
        for (let x = 0; x <= 512; x += 8) {
            const wy = y + Math.sin(x * 0.049 + k * 1.7) * 3;
            if (x === 0) ctx.moveTo(x, wy);
            else ctx.lineTo(x, wy);
        }
        ctx.stroke();
        ctx.strokeStyle = rgba(p.jeansLight, 0.14);
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let x = 0; x <= 512; x += 8) {
            const wy = y - 4 + Math.sin(x * 0.049 + k * 1.7) * 3;
            if (x === 0) ctx.moveTo(x, wy);
            else ctx.lineTo(x, wy);
        }
        ctx.stroke();
    }
    ctx.fillStyle = rgba(p.jeansDark, 0.6);
    ctx.fillRect(0, 500, 512, 12);

    return finalizeMap(c, true);
}

function drawClothBumpTexture() {
    const c = createCanvas(256, 256);
    if (!c) return null;
    const ctx = c.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 4) {
        for (let x = 0; x < 256; x += 4) {
            const checker = ((x >> 2) + (y >> 2)) % 2;
            const n = ((x * 31 + y * 57) % 24) - 12;
            const v = Math.max(40, Math.min(220, (checker ? 142 : 114) + n));
            ctx.fillStyle = `rgb(${v},${v},${v})`;
            ctx.fillRect(x, y, 4, 4);
        }
    }
    return finalizeMap(c, false);
}

function drawBaseballCapTexture() {
    const c = createCanvas(256, 256);
    if (!c) return null;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const p = PLAYER_SKIN.palette;

    ctx.fillStyle = p.capCrown;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5000; i += 1) {
        const x = (i * 89 + ((i >> 4) * 37)) % 256;
        const y = (i * 151 + ((i >> 3) * 23)) % 256;
        ctx.fillStyle = (i % 2 === 0) ? "rgba(62,64,72,0.2)" : "rgba(0,0,0,0.25)";
        ctx.fillRect(x, y, 2, 1);
    }
    ctx.strokeStyle = "rgba(0,0,0,0.18)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = -256; k < 256; k += 4) {
        ctx.moveTo(k, 0);
        ctx.lineTo(k + 256, 256);
    }
    ctx.stroke();

    for (let k = 0; k <= 6; k += 1) {
        const x = (k * 256) / 6;
        ctx.strokeStyle = "rgba(0,0,0,0.4)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 256);
        ctx.stroke();
    }
    const frontPanel = ctx.createRadialGradient(64, 150, 6, 64, 150, 60);
    frontPanel.addColorStop(0, "rgba(70,72,80,0.22)");
    frontPanel.addColorStop(1, "rgba(70,72,80,0)");
    ctx.fillStyle = frontPanel;
    ctx.fillRect(0, 80, 128, 140);

    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(0, 0, 256, 8);
    const band = ctx.createLinearGradient(0, 214, 0, 256);
    band.addColorStop(0, "rgba(0,0,0,0)");
    band.addColorStop(1, "rgba(0,0,0,0.45)");
    ctx.fillStyle = band;
    ctx.fillRect(0, 214, 256, 42);
    return finalizeMap(c, true);
}

function drawFaceTexture() {
    const c = createCanvas(512, 512);
    if (!c) return null;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const p = PLAYER_SKIN.palette;

    const skinGrad = ctx.createLinearGradient(0, 60, 0, 490);
    skinGrad.addColorStop(0, p.skinMid);
    skinGrad.addColorStop(0.45, p.skinLight);
    skinGrad.addColorStop(0.75, p.skinMid);
    skinGrad.addColorStop(1, p.skinShadow);
    ctx.fillStyle = skinGrad;
    ctx.fillRect(0, 0, 512, 512);

    const browShade = ctx.createLinearGradient(0, 120, 0, 206);
    browShade.addColorStop(0, "rgba(46,28,18,0.45)");
    browShade.addColorStop(1, "rgba(46,28,18,0)");
    ctx.fillStyle = browShade;
    ctx.fillRect(160, 120, 192, 86);

    ctx.fillStyle = "rgba(44,30,22,0.92)";
    ctx.beginPath();
    ctx.ellipse(226, 178, 19, 4.6, -0.06, 0, Math.PI * 2);
    ctx.ellipse(286, 178, 19, 4.6, 0.06, 0, Math.PI * 2);
    ctx.fill();

    for (const ex of [227, 285]) {
        ctx.fillStyle = "rgba(70,42,30,0.46)";
        ctx.beginPath();
        ctx.ellipse(ex, 203, 16, 8.5, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#efeae4";
        ctx.beginPath();
        ctx.ellipse(ex, 202, 12, 5.4, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#5a3b24";
        ctx.beginPath();
        ctx.arc(ex, 202, 4.9, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#0e0f12";
        ctx.beginPath();
        ctx.arc(ex, 202, 2.4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "rgba(255,255,255,0.68)";
        ctx.beginPath();
        ctx.arc(ex - 1.8, 200, 1.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = "rgba(38,24,18,0.8)";
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(ex - 12, 201);
        ctx.quadraticCurveTo(ex, 195, ex + 12, 201);
        ctx.stroke();
    }

    const noseShade = ctx.createLinearGradient(256, 198, 256, 258);
    noseShade.addColorStop(0, "rgba(180,126,95,0)");
    noseShade.addColorStop(0.7, "rgba(145,94,68,0.28)");
    noseShade.addColorStop(1, "rgba(85,48,34,0.46)");
    ctx.fillStyle = noseShade;
    ctx.fillRect(243, 198, 26, 60);

    ctx.fillStyle = rgba(p.stubble, 0.45);
    for (const sx of [150, 362]) {
        ctx.beginPath();
        ctx.ellipse(sx, 196, 9, 32, 0, 0, Math.PI * 2);
        ctx.fill();
    }

    const jawGlow = ctx.createRadialGradient(256, 322, 20, 256, 322, 104);
    jawGlow.addColorStop(0, rgba(p.stubble, 0.18));
    jawGlow.addColorStop(0.7, rgba(p.stubble, 0.12));
    jawGlow.addColorStop(1, rgba(p.stubble, 0));
    ctx.fillStyle = jawGlow;
    ctx.fillRect(150, 258, 212, 170);

    ctx.fillStyle = rgba(p.stubble, 0.16);
    for (let i = 0; i < 3200; i += 1) {
        const h1 = Math.sin(i * 12.9898) * 43758.5453;
        const h2 = Math.sin(i * 78.233) * 43758.5453;
        const sx = 154 + (h1 - Math.floor(h1)) * 204;
        const sy = 242 + (h2 - Math.floor(h2)) * 160;
        const dx = (sx - 256) / 102;
        const dy = (sy - 322) / 80;
        if (dx * dx + dy * dy < 1.0 && sy > 262) {
            ctx.fillRect(sx, sy, 1.5, 1.5);
        }
    }

    ctx.fillStyle = rgba(p.stubble, 0.34);
    ctx.beginPath();
    ctx.ellipse(256, 277, 27, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = rgba(p.stubble, 0.2);
    ctx.beginPath();
    ctx.ellipse(256, 334, 24, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#9d6656";
    ctx.beginPath();
    ctx.ellipse(256, 293, 19, 5.0, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(58,28,22,0.75)";
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(237, 292);
    ctx.quadraticCurveTo(256, 296, 275, 292);
    ctx.stroke();

    const chinShadow = ctx.createLinearGradient(0, 358, 0, 460);
    chinShadow.addColorStop(0, "rgba(48,28,18,0.28)");
    chinShadow.addColorStop(1, "rgba(48,28,18,0)");
    ctx.fillStyle = chinShadow;
    ctx.fillRect(150, 358, 212, 102);

    const neckShadow = ctx.createLinearGradient(0, 410, 0, 512);
    neckShadow.addColorStop(0, "rgba(40,24,16,0)");
    neckShadow.addColorStop(1, "rgba(40,24,16,0.42)");
    ctx.fillStyle = neckShadow;
    ctx.fillRect(0, 410, 512, 102);

    return finalizeMap(c, true);
}

function drawSneakerUpperTexture() {
    const c = createCanvas(256, 256);
    if (!c) return null;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const p = PLAYER_SKIN.palette;

    ctx.fillStyle = p.sneakerUpper;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4500; i += 1) {
        const x = (i * 89) % 256;
        const y = (i * 151) % 256;
        ctx.fillStyle = rgba(p.sneakerShade, 0.25);
        ctx.fillRect(x, y, 2, 2);
    }

    const toe = ctx.createLinearGradient(0, 0, 0, 62);
    toe.addColorStop(0, rgba(p.sneakerShade, 0.5));
    toe.addColorStop(1, rgba(p.sneakerShade, 0));
    ctx.fillStyle = toe;
    ctx.fillRect(0, 0, 256, 62);
    ctx.fillStyle = rgba(p.sneakerShade, 0.9);
    for (let y = 14; y <= 44; y += 8) {
        for (let x = 178; x <= 206; x += 7) {
            ctx.fillRect(x, y, 2, 2);
        }
    }

    ctx.fillStyle = rgba(p.sneakerShade, 0.55);
    ctx.fillRect(0, 192, 256, 64);
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = rgba(p.sneakerShade, 0.95);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 64);
    ctx.lineTo(256, 64);
    ctx.moveTo(0, 188);
    ctx.lineTo(256, 188);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.lineCap = "round";
    ctx.strokeStyle = p.sneakerAccent;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(108, 174);
    ctx.quadraticCurveTo(128, 140, 150, 102);
    ctx.moveTo(20, 174);
    ctx.quadraticCurveTo(0, 140, -22, 102);
    ctx.moveTo(276, 174);
    ctx.quadraticCurveTo(256, 140, 234, 102);
    ctx.stroke();

    ctx.fillStyle = rgba(p.sneakerShade, 0.6);
    ctx.fillRect(168, 80, 48, 82);
    ctx.fillStyle = p.sneakerUpper;
    for (let y = 86; y <= 152; y += 13) {
        ctx.fillRect(174, y, 36, 4);
    }
    ctx.fillStyle = rgba(p.sneakerAccent, 0.6);
    for (let y = 86; y <= 152; y += 13) {
        ctx.fillRect(170, y, 3, 4);
        ctx.fillRect(211, y, 3, 4);
    }

    ctx.fillStyle = rgba(p.sneakerShade, 0.6);
    ctx.fillRect(40, 0, 48, 256);

    return finalizeMap(c, true);
}

export function createPlayerCharacterTextures() {
    const hoodieMap = drawHeatherHoodieTexture("torso");
    const sleeveMap = drawHeatherHoodieTexture("sleeve");
    const hoodMap = drawHeatherHoodieTexture("hood");
    const denimMap = drawDenimPantsTexture(true);
    const pelvisDenimMap = drawDenimPantsTexture(false);
    const bumpMap = drawClothBumpTexture();
    const capMap = drawBaseballCapTexture();
    const faceMap = drawFaceTexture();
    const sneakerMap = drawSneakerUpperTexture();
    const all = [hoodieMap, sleeveMap, hoodMap, denimMap, pelvisDenimMap, bumpMap, capMap, faceMap, sneakerMap];

    const dispose = () => {
        for (const t of all) {
            if (t && t.dispose) t.dispose();
        }
    };

    return {
        hoodieMap,
        sleeveMap,
        hoodMap,
        denimMap,
        pelvisDenimMap,
        bumpMap,
        capMap,
        faceMap,
        sneakerMap,
        dispose
    };
}

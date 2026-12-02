import * as THREE from "three";
import { NPC_ARCHETYPES, NPC_SPECS } from "./gta-npc-specs.js";
import { drawFemaleAtlasRegions } from "./gta-npc-female-textures.js";

export { NPC_ARCHETYPES, NPC_SPECS };

function createCanvas(w, h) {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
}

function finalizeAtlas(canvas, srgb = true) {
    if (!canvas) return null;
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 4;
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
}

function addFabricNoise(ctx, x0, y0, w, h, count, baseR, baseG, baseB, spread, alpha) {
    for (let i = 0; i < count; i += 1) {
        const px = x0 + ((i * 97 + ((i >> 4) * 53)) % w);
        const py = y0 + ((i * 193 + ((i >> 3) * 29)) % h);
        const delta = ((i * 31) % (spread * 2 + 1)) - spread;
        const r = Math.max(0, Math.min(255, baseR + delta));
        const g = Math.max(0, Math.min(255, baseG + delta));
        const b = Math.max(0, Math.min(255, baseB + delta));
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
        ctx.fillRect(px, py, 2, 1);
    }
}

function drawTorsoRegion(ctx, key) {
    const x0 = 0;
    const y0 = 0;
    const w = 256;
    const h = 256;

    if (key === "forelli") {
        const bg = ctx.createLinearGradient(0, y0, 0, y0 + h);
        bg.addColorStop(0, "#3d2b20");
        bg.addColorStop(0.55, "#312219");
        bg.addColorStop(1, "#241812");
        ctx.fillStyle = bg;
        ctx.fillRect(x0, y0, w, h);
        addFabricNoise(ctx, x0, y0, w, h, 3600, 56, 39, 29, 14, 0.22);

        ctx.fillStyle = "#52575e";
        ctx.fillRect(102, 14, 52, 232);
        for (let y = 18; y < 246; y += 12) {
            ctx.fillStyle = (y % 24 === 18) ? "#343940" : "#6f767f";
            ctx.fillRect(102, y, 52, 6);
        }
        const sweaterShade = ctx.createLinearGradient(102, 0, 154, 0);
        sweaterShade.addColorStop(0, "rgba(12,10,8,0.45)");
        sweaterShade.addColorStop(0.5, "rgba(255,255,255,0.06)");
        sweaterShade.addColorStop(1, "rgba(12,10,8,0.45)");
        ctx.fillStyle = sweaterShade;
        ctx.fillRect(102, 14, 52, 232);

        ctx.fillStyle = "#d8ccb6";
        ctx.fillRect(88, 0, 80, 22);
        ctx.fillStyle = "#3a281d";
        ctx.fillRect(106, 0, 44, 14);

        ctx.strokeStyle = "rgba(18,11,8,0.65)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(100, 14);
        ctx.lineTo(100, 248);
        ctx.moveTo(156, 14);
        ctx.lineTo(156, 248);
        ctx.moveTo(0, 62);
        ctx.lineTo(54, 62);
        ctx.moveTo(202, 62);
        ctx.lineTo(256, 62);
        ctx.moveTo(28, 62);
        ctx.lineTo(28, 248);
        ctx.moveTo(228, 62);
        ctx.lineTo(228, 248);
        ctx.stroke();

        ctx.strokeStyle = "rgba(86,62,48,0.45)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(74, 150);
        ctx.lineTo(84, 212);
        ctx.moveTo(182, 150);
        ctx.lineTo(172, 212);
        ctx.stroke();
        return;
    }

    if (key === "swmycr") {
        const bg = ctx.createLinearGradient(0, y0, 0, y0 + h);
        bg.addColorStop(0, "#667052");
        bg.addColorStop(0.55, "#596346");
        bg.addColorStop(1, "#485038");
        ctx.fillStyle = bg;
        ctx.fillRect(x0, y0, w, h);
        addFabricNoise(ctx, x0, y0, w, h, 3800, 96, 106, 76, 16, 0.2);

        const folds = [44, 96, 128, 160, 212];
        for (let i = 0; i < folds.length; i += 1) {
            const fx = folds[i];
            const fg = ctx.createLinearGradient(fx - 18, 0, fx + 18, 0);
            fg.addColorStop(0, "rgba(32,38,24,0)");
            fg.addColorStop(0.5, "rgba(28,34,20,0.18)");
            fg.addColorStop(1, "rgba(32,38,24,0)");
            ctx.fillStyle = fg;
            ctx.fillRect(fx - 18, 18, 36, 224);
        }

        ctx.fillStyle = "#414a32";
        ctx.fillRect(0, 0, w, 16);
        ctx.fillStyle = "#191c20";
        ctx.fillRect(0, 244, w, 12);
        return;
    }

    if (key === "swmyri") {
        ctx.fillStyle = "#1d2025";
        ctx.fillRect(x0, y0, w, h);
        addFabricNoise(ctx, x0, y0, w, h, 2600, 32, 36, 42, 10, 0.22);

        ctx.fillStyle = "rgba(116,124,136,0.44)";
        for (let x = 4; x < w; x += 8) {
            ctx.fillRect(x, 0, 1.5, h);
        }

        ctx.fillStyle = "#eeece6";
        ctx.beginPath();
        ctx.moveTo(92, 0);
        ctx.lineTo(164, 0);
        ctx.lineTo(128, 102);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "rgba(190,192,196,0.32)";
        for (let x = 96; x <= 160; x += 6) {
            ctx.fillRect(x, 0, 1.5, 92);
        }
        ctx.fillStyle = "#d9a98b";
        ctx.beginPath();
        ctx.moveTo(116, 0);
        ctx.lineTo(140, 0);
        ctx.lineTo(128, 38);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "rgba(10,12,15,0.75)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(92, 0);
        ctx.lineTo(128, 104);
        ctx.lineTo(164, 0);
        ctx.moveTo(128, 104);
        ctx.lineTo(128, 248);
        ctx.stroke();

        ctx.fillStyle = "#0e1014";
        for (const by of [126, 158, 190, 222]) {
            ctx.beginPath();
            ctx.arc(128, by, 3.2, 0, Math.PI * 2);
            ctx.fill();
        }
        return;
    }

    if (key === "torino") {
        const blazerGrad = ctx.createLinearGradient(0, y0, 0, y0 + h);
        blazerGrad.addColorStop(0, "#1a202b");
        blazerGrad.addColorStop(0.6, "#131720");
        blazerGrad.addColorStop(1, "#0d1017");
        ctx.fillStyle = blazerGrad;
        ctx.fillRect(x0, y0, w, h);
        addFabricNoise(ctx, x0, y0, w, h, 2800, 24, 30, 40, 9, 0.2);

        ctx.fillStyle = "#6e89ac";
        ctx.beginPath();
        ctx.moveTo(96, 0);
        ctx.lineTo(160, 0);
        ctx.lineTo(128, 122);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#7a171e";
        ctx.beginPath();
        ctx.moveTo(122, 6);
        ctx.lineTo(134, 6);
        ctx.lineTo(138, 104);
        ctx.lineTo(128, 124);
        ctx.lineTo(118, 104);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "#152034";
        ctx.lineWidth = 3;
        for (let ty = 18; ty <= 108; ty += 14) {
            ctx.beginPath();
            ctx.moveTo(119, ty);
            ctx.lineTo(137, ty + 8);
            ctx.stroke();
        }

        ctx.fillStyle = "#0f131b";
        ctx.beginPath();
        ctx.moveTo(92, 0);
        ctx.lineTo(72, 54);
        ctx.lineTo(128, 130);
        ctx.lineTo(98, 0);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(164, 0);
        ctx.lineTo(184, 54);
        ctx.lineTo(128, 130);
        ctx.lineTo(158, 0);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "rgba(8,10,14,0.78)";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(128, 126);
        ctx.lineTo(128, 252);
        ctx.moveTo(148, 84);
        ctx.lineTo(176, 80);
        ctx.moveTo(74, 190);
        ctx.lineTo(108, 190);
        ctx.moveTo(148, 190);
        ctx.lineTo(182, 190);
        ctx.moveTo(2, 16);
        ctx.lineTo(2, 252);
        ctx.moveTo(254, 16);
        ctx.lineTo(254, 252);
        ctx.stroke();

        ctx.fillStyle = "#c8a750";
        for (const by of [146, 188]) {
            ctx.beginPath();
            ctx.arc(128, by, 3.8, 0, Math.PI * 2);
            ctx.fill();
        }
        return;
    }

    if (key === "claude") {
        const leatherGrad = ctx.createLinearGradient(0, y0, 0, y0 + h);
        leatherGrad.addColorStop(0, "#1f2227");
        leatherGrad.addColorStop(0.55, "#15171b");
        leatherGrad.addColorStop(1, "#0f1114");
        ctx.fillStyle = leatherGrad;
        ctx.fillRect(x0, y0, w, h);
        addFabricNoise(ctx, x0, y0, w, h, 3200, 34, 37, 42, 12, 0.22);

        const sheenFolds = [36, 76, 180, 220];
        for (let i = 0; i < sheenFolds.length; i += 1) {
            const fx = sheenFolds[i];
            const sg = ctx.createLinearGradient(fx - 12, 0, fx + 12, 0);
            sg.addColorStop(0, "rgba(255,255,255,0)");
            sg.addColorStop(0.5, "rgba(130,138,148,0.16)");
            sg.addColorStop(1, "rgba(255,255,255,0)");
            ctx.fillStyle = sg;
            ctx.fillRect(fx - 12, 24, 24, 212);
        }

        ctx.fillStyle = "#0b0c0e";
        ctx.fillRect(96, 10, 64, 244);

        ctx.fillStyle = "#252930";
        ctx.beginPath();
        ctx.moveTo(96, 0);
        ctx.lineTo(66, 48);
        ctx.lineTo(96, 114);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(160, 0);
        ctx.lineTo(190, 48);
        ctx.lineTo(160, 114);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "#b8bec8";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(168, 92);
        ctx.lineTo(188, 124);
        ctx.stroke();

        ctx.fillStyle = "#cfd5dd";
        for (const [sx, sy] of [[74, 46], [182, 46], [88, 232], [168, 232]]) {
            ctx.beginPath();
            ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.strokeStyle = "rgba(8,9,11,0.82)";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(96, 10);
        ctx.lineTo(96, 254);
        ctx.moveTo(160, 10);
        ctx.lineTo(160, 254);
        ctx.moveTo(0, 56);
        ctx.lineTo(58, 56);
        ctx.moveTo(198, 56);
        ctx.lineTo(256, 56);
        ctx.moveTo(0, 226);
        ctx.lineTo(64, 226);
        ctx.moveTo(192, 226);
        ctx.lineTo(256, 226);
        ctx.stroke();
        return;
    }

    const suitGrad = ctx.createLinearGradient(0, y0, 0, y0 + h);
    suitGrad.addColorStop(0, "#3b3e3b");
    suitGrad.addColorStop(0.6, "#323532");
    suitGrad.addColorStop(1, "#272a27");
    ctx.fillStyle = suitGrad;
    ctx.fillRect(x0, y0, w, h);
    addFabricNoise(ctx, x0, y0, w, h, 3200, 56, 60, 56, 12, 0.2);

    ctx.fillStyle = "#cfd4d8";
    ctx.beginPath();
    ctx.moveTo(98, 0);
    ctx.lineTo(158, 0);
    ctx.lineTo(128, 118);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#141619";
    ctx.beginPath();
    ctx.moveTo(123, 8);
    ctx.lineTo(133, 8);
    ctx.lineTo(136, 104);
    ctx.lineTo(128, 120);
    ctx.lineTo(120, 104);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#2b2e2b";
    ctx.beginPath();
    ctx.moveTo(94, 0);
    ctx.lineTo(74, 52);
    ctx.lineTo(128, 126);
    ctx.lineTo(98, 0);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(162, 0);
    ctx.lineTo(182, 52);
    ctx.lineTo(128, 126);
    ctx.lineTo(158, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "rgba(16,18,16,0.72)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(128, 122);
    ctx.lineTo(128, 252);
    ctx.moveTo(148, 86);
    ctx.lineTo(176, 82);
    ctx.moveTo(76, 188);
    ctx.lineTo(110, 188);
    ctx.moveTo(146, 188);
    ctx.lineTo(180, 188);
    ctx.moveTo(2, 14);
    ctx.lineTo(2, 252);
    ctx.moveTo(254, 14);
    ctx.lineTo(254, 252);
    ctx.stroke();

    ctx.fillStyle = "#121412";
    for (const by of [146, 186]) {
        ctx.beginPath();
        ctx.arc(128, by, 3.4, 0, Math.PI * 2);
        ctx.fill();
    }
}

function drawPantsRegion(ctx, key) {
    const x0 = 256;
    const y0 = 0;
    const w = 256;
    const h = 256;

    if (key === "forelli") {
        const bg = ctx.createLinearGradient(0, y0, 0, y0 + h);
        bg.addColorStop(0, "#8f866c");
        bg.addColorStop(0.6, "#847b62");
        bg.addColorStop(1, "#6f6752");
        ctx.fillStyle = bg;
        ctx.fillRect(x0, y0, w, h);
        addFabricNoise(ctx, x0, y0, w, h, 3000, 134, 126, 100, 14, 0.22);

        ctx.fillStyle = "#362216";
        ctx.fillRect(x0, y0, w, 24);
        ctx.fillStyle = "#c8cfd6";
        ctx.fillRect(x0 + 116, y0 + 4, 24, 16);
        ctx.fillStyle = "#362216";
        ctx.fillRect(x0 + 121, y0 + 8, 14, 8);
    } else if (key === "swmycr") {
        ctx.fillStyle = "#34373c";
        ctx.fillRect(x0, y0, w, h);
        addFabricNoise(ctx, x0, y0, w, h, 3800, 56, 60, 66, 16, 0.28);

        const wash = ctx.createRadialGradient(x0 + 128, 124, 16, x0 + 128, 124, 90);
        wash.addColorStop(0, "rgba(104,110,118,0.34)");
        wash.addColorStop(1, "rgba(52,55,60,0)");
        ctx.fillStyle = wash;
        ctx.fillRect(x0, y0, w, h);

        ctx.fillStyle = "#1c1e22";
        ctx.fillRect(x0, y0, w, 18);
        ctx.strokeStyle = "rgba(96,102,110,0.45)";
        ctx.lineWidth = 2;
        ctx.strokeRect(x0 + 12, y0 + 38, 42, 48);
        ctx.strokeRect(x0 + 202, y0 + 38, 42, 48);
    } else if (key === "swmyri") {
        ctx.fillStyle = "#17191d";
        ctx.fillRect(x0, y0, w, h);
        addFabricNoise(ctx, x0, y0, w, h, 2200, 26, 29, 34, 8, 0.2);

        ctx.fillStyle = "#0c0e11";
        ctx.fillRect(x0, y0, w, 24);
        ctx.fillStyle = "rgba(255,255,255,0.14)";
        ctx.fillRect(x0, y0 + 3, w, 4);
        ctx.fillStyle = "#cfd5dc";
        ctx.fillRect(x0 + 116, y0 + 4, 24, 16);
        ctx.fillStyle = "#0c0e11";
        ctx.fillRect(x0 + 121, y0 + 8, 14, 8);
    } else if (key === "torino") {
        const bg = ctx.createLinearGradient(0, y0, 0, y0 + h);
        bg.addColorStop(0, "#5e6268");
        bg.addColorStop(0.6, "#52565c");
        bg.addColorStop(1, "#44484e");
        ctx.fillStyle = bg;
        ctx.fillRect(x0, y0, w, h);
        addFabricNoise(ctx, x0, y0, w, h, 2400, 86, 90, 96, 10, 0.2);

        ctx.strokeStyle = "rgba(130,136,144,0.34)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x0 + 128, y0 + 16);
        ctx.lineTo(x0 + 128, y0 + h);
        ctx.stroke();
    } else if (key === "claude") {
        const bg = ctx.createLinearGradient(0, y0, 0, y0 + h);
        bg.addColorStop(0, "#636546");
        bg.addColorStop(0.55, "#55573a");
        bg.addColorStop(1, "#45472f");
        ctx.fillStyle = bg;
        ctx.fillRect(x0, y0, w, h);
        addFabricNoise(ctx, x0, y0, w, h, 3600, 92, 94, 64, 16, 0.24);

        ctx.fillStyle = "#16171a";
        ctx.fillRect(x0, y0, w, 22);
        ctx.fillStyle = "#cfd5dc";
        ctx.fillRect(x0 + 116, y0 + 4, 24, 15);
        ctx.fillStyle = "#16171a";
        ctx.fillRect(x0 + 121, y0 + 8, 14, 7);

        ctx.fillStyle = "rgba(44,46,28,0.35)";
        ctx.fillRect(x0 + 14, y0 + 96, 44, 52);
        ctx.fillRect(x0 + 198, y0 + 96, 44, 52);
        ctx.strokeStyle = "rgba(30,32,20,0.6)";
        ctx.lineWidth = 2;
        ctx.strokeRect(x0 + 14, y0 + 96, 44, 52);
        ctx.strokeRect(x0 + 198, y0 + 96, 44, 52);
        ctx.beginPath();
        ctx.moveTo(x0 + 14, y0 + 110);
        ctx.lineTo(x0 + 58, y0 + 110);
        ctx.moveTo(x0 + 198, y0 + 110);
        ctx.lineTo(x0 + 242, y0 + 110);
        ctx.stroke();
    } else {
        ctx.fillStyle = "#1d1f21";
        ctx.fillRect(x0, y0, w, h);
        addFabricNoise(ctx, x0, y0, w, h, 2400, 32, 34, 36, 9, 0.2);

        ctx.strokeStyle = "rgba(72,76,80,0.28)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x0 + 128, y0 + 16);
        ctx.lineTo(x0 + 128, y0 + h);
        ctx.stroke();
    }

    ctx.strokeStyle = "rgba(10,12,14,0.36)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0 + 64, y0 + 22);
    ctx.lineTo(x0 + 64, y0 + h);
    ctx.moveTo(x0 + 192, y0 + 22);
    ctx.lineTo(x0 + 192, y0 + h);
    ctx.stroke();

    for (let y = y0 + 224; y < y0 + h; y += 10) {
        ctx.fillStyle = "rgba(10,12,14,0.22)";
        ctx.fillRect(x0, y, w, 3);
    }
}

function drawSleeveRegion(ctx, key, spec) {
    const x0 = 0;
    const y0 = 256;
    const w = 170;
    const h = 128;

    if (key === "forelli") {
        ctx.fillStyle = "#312219";
        ctx.fillRect(x0, y0, w, h);
        addFabricNoise(ctx, x0, y0, w, h, 1400, 52, 36, 27, 12, 0.22);
        ctx.fillStyle = "#d8ccb6";
        ctx.fillRect(x0, y0 + h - 14, w, 14);
        return;
    }

    if (key === "swmycr") {
        ctx.fillStyle = "#596346";
        ctx.fillRect(x0, y0, w, 62);
        addFabricNoise(ctx, x0, y0, w, 62, 900, 92, 102, 74, 14, 0.2);
        ctx.fillStyle = "rgba(24,28,18,0.45)";
        ctx.fillRect(x0, y0 + 58, w, 6);
        ctx.fillStyle = "#16181c";
        ctx.fillRect(x0, y0 + 64, w, h - 64);
        addFabricNoise(ctx, x0, y0 + 64, w, h - 64, 700, 26, 28, 32, 8, 0.2);
        return;
    }

    if (key === "swmyri") {
        ctx.fillStyle = "#eeece6";
        ctx.fillRect(x0, y0, w, 78);
        ctx.fillStyle = "rgba(182,184,188,0.34)";
        for (let x = x0; x < x0 + w; x += 6) ctx.fillRect(x, y0, 1.5, 78);
        ctx.fillStyle = "#d8d5ce";
        ctx.fillRect(x0, y0 + 70, w, 12);
        ctx.fillStyle = spec.skinHex;
        ctx.fillRect(x0, y0 + 82, w, h - 82);
        const armShade = ctx.createLinearGradient(0, y0 + 82, 0, y0 + h);
        armShade.addColorStop(0, "rgba(80,48,30,0.22)");
        armShade.addColorStop(1, "rgba(80,48,30,0.06)");
        ctx.fillStyle = armShade;
        ctx.fillRect(x0, y0 + 82, w, h - 82);
        return;
    }

    if (key === "torino") {
        ctx.fillStyle = "#141923";
        ctx.fillRect(x0, y0, w, h - 10);
        addFabricNoise(ctx, x0, y0, w, h - 10, 1200, 24, 30, 40, 8, 0.2);
        ctx.fillStyle = "#c8a750";
        for (let cy = y0 + h - 42; cy <= y0 + h - 18; cy += 8) {
            ctx.beginPath();
            ctx.arc(x0 + 26, cy, 2.2, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.fillStyle = "#7691b4";
        ctx.fillRect(x0, y0 + h - 10, w, 10);
        return;
    }

    if (key === "claude") {
        ctx.fillStyle = "#15171b";
        ctx.fillRect(x0, y0, w, h);
        addFabricNoise(ctx, x0, y0, w, h, 1400, 34, 37, 42, 12, 0.22);
        const fold = ctx.createLinearGradient(x0 + 48, 0, x0 + 118, 0);
        fold.addColorStop(0, "rgba(255,255,255,0)");
        fold.addColorStop(0.5, "rgba(130,138,148,0.18)");
        fold.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = fold;
        ctx.fillRect(x0 + 48, y0, 70, h);
        ctx.fillStyle = "#b8bec8";
        ctx.fillRect(x0 + 24, y0 + h - 34, 3, 28);
        return;
    }

    ctx.fillStyle = "#323532";
    ctx.fillRect(x0, y0, w, h - 12);
    addFabricNoise(ctx, x0, y0, w, h - 12, 1200, 52, 56, 52, 10, 0.2);
    ctx.fillStyle = "#d2d7db";
    ctx.fillRect(x0, y0 + h - 12, w, 12);
}

function drawFaceRegion(ctx, key, spec) {
    const x0 = 170;
    const y0 = 256;
    const w = 170;
    const h = 256;
    const cx = x0 + w * 0.5;

    const skinGrad = ctx.createLinearGradient(0, y0, 0, y0 + h);
    skinGrad.addColorStop(0, spec.skinDarkHex);
    skinGrad.addColorStop(0.45, spec.skinHex);
    skinGrad.addColorStop(0.8, spec.skinDarkHex);
    skinGrad.addColorStop(1, spec.skinDarkHex);
    ctx.fillStyle = skinGrad;
    ctx.fillRect(x0, y0, w, h);

    ctx.fillStyle = spec.hairHex;
    ctx.fillRect(x0, y0, w, 46);
    if (key === "forelli") {
        ctx.beginPath();
        ctx.moveTo(cx - 20, y0 + 46);
        ctx.lineTo(cx, y0 + 58);
        ctx.lineTo(cx + 20, y0 + 46);
        ctx.closePath();
        ctx.fill();
    }

    ctx.fillStyle = spec.hairHex;
    ctx.beginPath();
    ctx.ellipse(cx - 12, y0 + 86, 8, 2.4, -0.06, 0, Math.PI * 2);
    ctx.ellipse(cx + 12, y0 + 86, 8, 2.4, 0.06, 0, Math.PI * 2);
    ctx.fill();

    for (const dx of [-12, 12]) {
        const ex = cx + dx;
        ctx.fillStyle = "rgba(62,36,24,0.38)";
        ctx.beginPath();
        ctx.ellipse(ex, y0 + 98, 7, 3.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#efeae4";
        ctx.beginPath();
        ctx.ellipse(ex, y0 + 98, 5, 2.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#2d2118";
        ctx.beginPath();
        ctx.arc(ex, y0 + 98, 2.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#0c0d10";
        ctx.beginPath();
        ctx.arc(ex, y0 + 98, 1.0, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.fillStyle = "rgba(95,56,38,0.34)";
    ctx.fillRect(cx - 4, y0 + 100, 8, 22);

    if (key === "forelli") {
        ctx.fillStyle = "rgba(44,36,30,0.3)";
        ctx.beginPath();
        ctx.ellipse(cx, y0 + 144, 24, 20, 0, 0, Math.PI * 2);
        ctx.fill();
    } else if (key === "swmycr") {
        ctx.fillStyle = "rgba(56,42,32,0.32)";
        ctx.beginPath();
        ctx.ellipse(cx, y0 + 148, 26, 22, 0, 0, Math.PI * 2);
        ctx.fill();
    } else if (key === "wmybu") {
        ctx.fillStyle = "rgba(46,35,26,0.68)";
        ctx.beginPath();
        ctx.ellipse(cx, y0 + 131, 13, 3.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(cx, y0 + 148, 15, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(130,124,116,0.32)";
        ctx.fillRect(cx - 10, y0 + 142, 20, 12);
    }

    ctx.fillStyle = "#9b6454";
    ctx.beginPath();
    ctx.ellipse(cx, y0 + 136, 8, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(52,26,20,0.72)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - 8, y0 + 136);
    ctx.lineTo(cx + 8, y0 + 136);
    ctx.stroke();

    const neckShade = ctx.createLinearGradient(0, y0 + 178, 0, y0 + h);
    neckShade.addColorStop(0, "rgba(45,26,16,0.32)");
    neckShade.addColorStop(1, "rgba(45,26,16,0.08)");
    ctx.fillStyle = neckShade;
    ctx.fillRect(x0, y0 + 178, w, h - 178);
}

function drawHairAndTrimRegion(ctx, key, spec) {
    const x0 = 340;
    const y0 = 256;
    const w = 172;
    const h = 100;

    ctx.fillStyle = spec.hairHex;
    ctx.fillRect(x0, y0, w, h);

    for (let i = 0; i < 650; i += 1) {
        const sx = x0 + ((i * 37) % w);
        const sy = y0 + ((i * 53) % h);
        ctx.fillStyle = (i % 4 === 0) ? spec.hairAccentHex : "rgba(0,0,0,0.22)";
        ctx.fillRect(sx, sy, 2, 12);
    }

    if (key === "forelli") {
        ctx.fillStyle = "rgba(150,152,154,0.32)";
        ctx.fillRect(x0, y0 + 64, 34, 32);
        ctx.fillRect(x0 + w - 34, y0 + 64, 34, 32);
    } else if (key === "wmybu") {
        ctx.fillStyle = "rgba(156,122,72,0.34)";
        for (let x = x0 + 12; x < x0 + w - 12; x += 14) {
            ctx.fillRect(x, y0 + 10, 4, 72);
        }
    }

    ctx.fillStyle = spec.trimHex;
    ctx.fillRect(x0, y0 + 100, w, 28);
    addFabricNoise(ctx, x0, y0 + 100, w, 28, 300, 120, 118, 114, 18, 0.14);
}

function drawHandRegion(ctx, spec) {
    const x0 = 0;
    const y0 = 384;
    const w = 170;
    const h = 128;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + h);
    g.addColorStop(0, spec.skinHex);
    g.addColorStop(1, spec.skinDarkHex);
    ctx.fillStyle = g;
    ctx.fillRect(x0, y0, w, h);
    ctx.strokeStyle = "rgba(72,44,30,0.22)";
    ctx.lineWidth = 2;
    for (let x = x0 + 34; x < x0 + w; x += 34) {
        ctx.beginPath();
        ctx.moveTo(x, y0 + 64);
        ctx.lineTo(x, y0 + h);
        ctx.stroke();
    }
}

function drawShoeRegion(ctx, key) {
    const x0 = 340;
    const y0 = 384;
    const w = 172;

    if (key === "claude") {
        ctx.fillStyle = "#181a1e";
        ctx.fillRect(x0, y0, w, 86);
        ctx.fillStyle = "#e6e9ee";
        ctx.fillRect(x0 + 54, y0 + 54, 64, 32);
        for (let y = y0 + 14; y <= y0 + 50; y += 11) {
            ctx.fillRect(x0 + 66, y, 40, 4);
        }
        ctx.fillStyle = "#dfe3e8";
        ctx.fillRect(x0, y0 + 86, w, 30);
        ctx.fillStyle = "#24272c";
        ctx.fillRect(x0, y0 + 116, w, 12);
        return;
    }

    if (key === "swmycr") {
        ctx.fillStyle = "#22252b";
        ctx.fillRect(x0, y0, w, 86);
        ctx.fillStyle = "#777c84";
        ctx.beginPath();
        ctx.moveTo(x0, y0 + 52);
        ctx.quadraticCurveTo(x0 + 86, y0 + 26, x0 + w, y0 + 58);
        ctx.lineTo(x0 + w, y0 + 86);
        ctx.lineTo(x0, y0 + 86);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#a6acb4";
        for (let y = y0 + 16; y <= y0 + 54; y += 12) {
            ctx.fillRect(x0 + 66, y, 40, 4);
        }
        ctx.fillStyle = "#8a9098";
        ctx.fillRect(x0, y0 + 86, w, 42);
        ctx.fillStyle = "#52575e";
        for (let x = x0; x < x0 + w; x += 10) {
            ctx.fillRect(x, y0 + 104, 5, 24);
        }
        return;
    }

    const base = key === "swmyri" ? "#3b2316" : (key === "forelli" ? "#1e2024" : "#15171b");
    const sole = key === "swmyri" ? "#21140d" : "#101215";
    ctx.fillStyle = base;
    ctx.fillRect(x0, y0, w, 92);
    const sheen = ctx.createLinearGradient(0, y0, 0, y0 + 88);
    sheen.addColorStop(0, "rgba(255,255,255,0.16)");
    sheen.addColorStop(0.55, "rgba(255,255,255,0)");
    sheen.addColorStop(1, "rgba(0,0,0,0.28)");
    ctx.fillStyle = sheen;
    ctx.fillRect(x0, y0, w, 92);
    ctx.fillStyle = "#0b0c0e";
    for (let y = y0 + 20; y <= y0 + 48; y += 12) {
        ctx.fillRect(x0 + 70, y, 32, 3);
    }
    ctx.fillStyle = sole;
    ctx.fillRect(x0, y0 + 92, w, 36);
}

function buildArchetypeAtlas(key) {
    const spec = NPC_SPECS[key];
    const c = createCanvas(512, 512);
    if (!c) return null;
    const ctx = c.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#202226";
    ctx.fillRect(0, 0, 512, 512);
    if (spec.gender === "female") {
        drawFemaleAtlasRegions(ctx, key, spec, drawHandRegion);
        return finalizeAtlas(c, true);
    }
    drawTorsoRegion(ctx, key);
    drawPantsRegion(ctx, key);
    drawSleeveRegion(ctx, key, spec);
    drawFaceRegion(ctx, key, spec);
    drawHairAndTrimRegion(ctx, key, spec);
    drawHandRegion(ctx, spec);
    drawShoeRegion(ctx, key);
    return finalizeAtlas(c, true);
}

function buildNpcBumpTexture() {
    const c = createCanvas(256, 256);
    if (!c) return null;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 4) {
        for (let x = 0; x < 256; x += 4) {
            const checker = ((x >> 2) + (y >> 2)) % 2;
            const n = ((x * 29 + y * 53) % 20) - 10;
            const v = Math.max(48, Math.min(212, (checker ? 140 : 116) + n));
            ctx.fillStyle = `rgb(${v},${v},${v})`;
            ctx.fillRect(x, y, 4, 4);
        }
    }
    return finalizeAtlas(c, false);
}

export function createNpcTextureLibrary() {
    const atlases = {};
    const bumpMap = buildNpcBumpTexture();
    for (let i = 0; i < NPC_ARCHETYPES.length; i += 1) {
        const key = NPC_ARCHETYPES[i];
        atlases[key] = buildArchetypeAtlas(key);
    }

    const dispose = () => {
        for (const key of NPC_ARCHETYPES) {
            if (atlases[key]) atlases[key].dispose();
        }
        if (bumpMap) bumpMap.dispose();
    };

    return { atlases, bumpMap, dispose };
}

import * as THREE from "three";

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

function drawHeatherHoodieTexture(includePocket = true) {
    const c = createCanvas(512, 512);
    if (!c) return null;
    const ctx = c.getContext("2d");
    if (!ctx) return null;

    const bg = ctx.createLinearGradient(0, 0, 0, 512);
    bg.addColorStop(0, "#b8bec6");
    bg.addColorStop(0.5, "#aab0b9");
    bg.addColorStop(1, "#90969f");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 20000; i += 1) {
        const x = (i * 97 + ((i >> 4) * 53)) % 512;
        const y = (i * 193 + ((i >> 3) * 29)) % 512;
        const shade = (i % 3 === 0) ? 210 : (i % 3 === 1 ? 146 : 178);
        ctx.fillStyle = `rgba(${shade},${shade + 2},${shade + 5},0.16)`;
        ctx.fillRect(x, y, 2, 1);
    }

    const foldPositions = [95, 178, 256, 334, 417];
    for (let i = 0; i < foldPositions.length; i += 1) {
        const fx = foldPositions[i];
        const fg = ctx.createLinearGradient(fx - 30, 0, fx + 30, 0);
        fg.addColorStop(0, "rgba(65,70,78,0)");
        fg.addColorStop(0.5, "rgba(56,62,70,0.13)");
        fg.addColorStop(1, "rgba(65,70,78,0)");
        ctx.fillStyle = fg;
        ctx.fillRect(fx - 30, 0, 60, 452);
    }

    const chestHighlight = ctx.createRadialGradient(256, 195, 25, 256, 200, 195);
    chestHighlight.addColorStop(0, "rgba(226,232,238,0.22)");
    chestHighlight.addColorStop(0.65, "rgba(165,172,180,0)");
    chestHighlight.addColorStop(1, "rgba(68,74,82,0.18)");
    ctx.fillStyle = chestHighlight;
    ctx.fillRect(0, 0, 512, 455);

    if (includePocket) {
        ctx.strokeStyle = "rgba(62,68,76,0.34)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(186, 444);
        ctx.lineTo(202, 338);
        ctx.lineTo(310, 338);
        ctx.lineTo(326, 444);
        ctx.stroke();
    }

    const waistGrad = ctx.createLinearGradient(0, 442, 0, 512);
    waistGrad.addColorStop(0, "rgba(68,74,82,0)");
    waistGrad.addColorStop(0.3, "rgba(75,80,88,0.28)");
    waistGrad.addColorStop(1, "rgba(58,63,70,0.34)");
    ctx.fillStyle = waistGrad;
    ctx.fillRect(0, 442, 512, 70);
    ctx.fillStyle = "rgba(52,57,64,0.24)";
    for (let x = 0; x < 512; x += 8) {
        ctx.fillRect(x, 456, 3, 56);
    }

    return finalizeMap(c, true);
}

function drawDenimPantsTexture() {
    const c = createCanvas(512, 512);
    if (!c) return null;
    const ctx = c.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#232730";
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 16000; i += 1) {
        const x = (i * 113 + ((i >> 5) * 41)) % 512;
        const y = (i * 227 + ((i >> 3) * 31)) % 512;
        const v = 30 + ((i * 19) % 28);
        ctx.fillStyle = `rgba(${v},${v + 3},${v + 7},0.28)`;
        ctx.fillRect(x, y, 2, 2);
    }

    const thighHighlight = ctx.createRadialGradient(256, 175, 16, 256, 195, 145);
    thighHighlight.addColorStop(0, "rgba(76,84,96,0.34)");
    thighHighlight.addColorStop(1, "rgba(35,39,48,0)");
    ctx.fillStyle = thighHighlight;
    ctx.fillRect(0, 0, 512, 512);

    const kneeGlow = ctx.createRadialGradient(256, 275, 14, 256, 275, 120);
    kneeGlow.addColorStop(0, "rgba(72,80,92,0.3)");
    kneeGlow.addColorStop(1, "rgba(35,39,48,0)");
    ctx.fillStyle = kneeGlow;
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = "rgba(12,14,18,0.65)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(128, 0);
    ctx.lineTo(128, 512);
    ctx.moveTo(384, 0);
    ctx.lineTo(384, 512);
    ctx.stroke();

    ctx.strokeStyle = "rgba(82,90,104,0.34)";
    ctx.lineWidth = 2;
    ctx.strokeRect(144, 155, 86, 102);
    ctx.fillStyle = "rgba(14,16,22,0.48)";
    ctx.fillRect(144, 155, 86, 22);

    for (let y = 435; y < 508; y += 16) {
        ctx.fillStyle = "rgba(12,14,18,0.42)";
        ctx.fillRect(0, y, 512, 5);
    }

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

function drawBeanieTexture() {
    const c = createCanvas(256, 256);
    if (!c) return null;
    const ctx = c.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#14161b";
    ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 6) {
        ctx.fillStyle = "rgba(42,46,54,0.48)";
        ctx.fillRect(x, 0, 2, 256);
        ctx.fillStyle = "rgba(6,8,10,0.52)";
        ctx.fillRect(x + 3, 0, 2, 256);
    }
    const brim = ctx.createLinearGradient(0, 190, 0, 256);
    brim.addColorStop(0, "rgba(0,0,0,0)");
    brim.addColorStop(1, "rgba(0,0,0,0.48)");
    ctx.fillStyle = brim;
    ctx.fillRect(0, 190, 256, 66);
    return finalizeMap(c, true);
}

function drawFaceTexture() {
    const c = createCanvas(512, 512);
    if (!c) return null;
    const ctx = c.getContext("2d");
    if (!ctx) return null;

    const skinGrad = ctx.createLinearGradient(0, 60, 0, 490);
    skinGrad.addColorStop(0, "#cb9977");
    skinGrad.addColorStop(0.45, "#d6a685");
    skinGrad.addColorStop(0.75, "#c59272");
    skinGrad.addColorStop(1, "#b48265");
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

        ctx.fillStyle = "#3c2b1e";
        ctx.beginPath();
        ctx.arc(ex, 202, 4.9, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#0e0f12";
        ctx.beginPath();
        ctx.arc(ex, 202, 2.5, 0, Math.PI * 2);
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

    const stubbleGlow = ctx.createRadialGradient(256, 314, 14, 256, 314, 62);
    stubbleGlow.addColorStop(0, "rgba(44,32,26,0.26)");
    stubbleGlow.addColorStop(0.65, "rgba(50,36,28,0.16)");
    stubbleGlow.addColorStop(1, "rgba(50,36,28,0)");
    ctx.fillStyle = stubbleGlow;
    ctx.fillRect(190, 252, 132, 124);

    for (let i = 0; i < 1800; i += 1) {
        const h1 = Math.sin(i * 12.9898) * 43758.5453;
        const h2 = Math.sin(i * 78.233) * 43758.5453;
        const rx = h1 - Math.floor(h1);
        const ry = h2 - Math.floor(h2);
        const sx = 204 + rx * 104;
        const sy = 266 + ry * 96;
        const dx = (sx - 256) / 52;
        const dy = (sy - 314) / 48;
        if (dx * dx + dy * dy < 1.0) {
            ctx.fillStyle = "rgba(42,30,24,0.18)";
            ctx.fillRect(sx, sy, 1.5, 1.5);
        }
    }

    ctx.fillStyle = "rgba(44,32,26,0.44)";
    ctx.beginPath();
    ctx.ellipse(256, 275, 25, 5.5, 0, 0, Math.PI * 2);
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

    return finalizeMap(c, true);
}

function drawSneakerUpperTexture() {
    const c = createCanvas(256, 256);
    if (!c) return null;
    const ctx = c.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#181b21";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4500; i += 1) {
        const x = (i * 89) % 256;
        const y = (i * 151) % 256;
        ctx.fillStyle = "rgba(54,60,68,0.22)";
        ctx.fillRect(x, y, 2, 2);
    }

    ctx.fillStyle = "#e6eaef";
    for (let y = 78; y <= 156; y += 16) {
        ctx.fillRect(96, y, 64, 5);
    }

    ctx.strokeStyle = "rgba(220,228,236,0.68)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(24, 150);
    ctx.quadraticCurveTo(64, 178, 92, 198);
    ctx.moveTo(232, 150);
    ctx.quadraticCurveTo(192, 178, 164, 198);
    ctx.stroke();

    return finalizeMap(c, true);
}

export function createPlayerCharacterTextures() {
    const hoodieMap = drawHeatherHoodieTexture(true);
    const sleeveMap = drawHeatherHoodieTexture(false);
    const denimMap = drawDenimPantsTexture();
    const bumpMap = drawClothBumpTexture();
    const beanieMap = drawBeanieTexture();
    const faceMap = drawFaceTexture();
    const sneakerMap = drawSneakerUpperTexture();

    const dispose = () => {
        for (const t of [hoodieMap, sleeveMap, denimMap, bumpMap, beanieMap, faceMap, sneakerMap]) {
            if (t && t.dispose) t.dispose();
        }
    };

    return {
        hoodieMap,
        sleeveMap,
        denimMap,
        bumpMap,
        beanieMap,
        faceMap,
        sneakerMap,
        dispose
    };
}

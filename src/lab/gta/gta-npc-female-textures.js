function addNoise(ctx, x0, y0, w, h, count, baseR, baseG, baseB, spread, alpha) {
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

function fillSkinBase(ctx, x0, y0, w, h, spec) {
    const g = ctx.createLinearGradient(0, y0, 0, y0 + h);
    g.addColorStop(0, spec.skinDarkHex);
    g.addColorStop(0.5, spec.skinHex);
    g.addColorStop(1, spec.skinDarkHex);
    ctx.fillStyle = g;
    ctx.fillRect(x0, y0, w, h);
}

function drawHorizontalCreases(ctx, x0, yStart, yEnd, w, step, color) {
    ctx.fillStyle = color;
    for (let y = yStart; y < yEnd; y += step) {
        ctx.fillRect(x0 + 6, y, w - 12, 2);
    }
}

function drawFemaleTorso(ctx, key, spec) {
    const x0 = 0;
    const y0 = 0;
    const w = 256;
    const h = 256;

    if (key === "bfyri") {
        fillSkinBase(ctx, x0, y0, w, 58, spec);
        const bg = ctx.createLinearGradient(0, 48, 0, h);
        bg.addColorStop(0, "#1c1f24");
        bg.addColorStop(0.55, "#15171b");
        bg.addColorStop(1, "#0f1014");
        ctx.fillStyle = bg;
        ctx.fillRect(x0, 50, w, h - 50);
        addNoise(ctx, x0, 50, w, h - 50, 2600, 26, 28, 34, 9, 0.22);

        ctx.fillStyle = spec.skinHex;
        ctx.beginPath();
        ctx.moveTo(100, 48);
        ctx.quadraticCurveTo(128, 72, 156, 48);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#16181c";
        ctx.fillRect(92, 0, 10, 56);
        ctx.fillRect(154, 0, 10, 56);
        ctx.fillRect(22, 0, 10, 56);
        ctx.fillRect(224, 0, 10, 56);

        drawHorizontalCreases(ctx, x0, 88, 224, w, 18, "rgba(255,255,255,0.04)");
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.fillRect(x0, 246, w, 10);
        return;
    }

    if (key === "hfyri") {
        fillSkinBase(ctx, x0, y0, w, 68, spec);
        const bg = ctx.createLinearGradient(0, 62, 0, h);
        bg.addColorStop(0, "#a61e26");
        bg.addColorStop(0.5, "#8f171e");
        bg.addColorStop(1, "#6b0f15");
        ctx.fillStyle = bg;
        ctx.fillRect(x0, 62, w, h - 62);
        addNoise(ctx, x0, 62, w, h - 62, 2800, 148, 28, 34, 14, 0.2);

        ctx.fillStyle = "rgba(255,190,190,0.12)";
        ctx.fillRect(x0, 62, w, 4);
        drawHorizontalCreases(ctx, x0, 82, 236, w, 14, "rgba(42,4,8,0.22)");
        drawHorizontalCreases(ctx, x0, 86, 236, w, 14, "rgba(235,96,104,0.11)");
        return;
    }

    if (key === "ofyri") {
        fillSkinBase(ctx, x0, y0, w, 52, spec);
        ctx.fillStyle = "#0e0d0b";
        ctx.fillRect(x0, 46, w, h - 46);
        for (let y = 52; y < h - 6; y += 11) {
            ctx.fillStyle = (y % 22 === 8) ? "#765028" : "#5a3a1b";
            ctx.fillRect(x0, y, w, 3.5);
        }
        addNoise(ctx, x0, 46, w, h - 46, 2200, 42, 30, 18, 12, 0.2);

        ctx.fillStyle = spec.skinHex;
        ctx.beginPath();
        ctx.moveTo(104, 44);
        ctx.lineTo(128, 76);
        ctx.lineTo(152, 44);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#11100e";
        ctx.fillRect(94, 0, 12, 52);
        ctx.fillRect(150, 0, 12, 52);
        ctx.fillRect(24, 0, 12, 52);
        ctx.fillRect(220, 0, 12, 52);
        return;
    }

    if (key === "wfyri") {
        const bg = ctx.createLinearGradient(0, y0, 0, h);
        bg.addColorStop(0, "#f0eee8");
        bg.addColorStop(0.55, "#e4e1d9");
        bg.addColorStop(1, "#d2cec4");
        ctx.fillStyle = bg;
        ctx.fillRect(x0, y0, w, h);
        addNoise(ctx, x0, y0, w, h, 2600, 224, 220, 212, 10, 0.22);

        ctx.fillStyle = spec.skinHex;
        ctx.beginPath();
        ctx.ellipse(64, 26, 24, 34, 0, 0, Math.PI * 2);
        ctx.ellipse(192, 26, 24, 34, 0, 0, Math.PI * 2);
        ctx.fill();

        drawHorizontalCreases(ctx, x0, 74, 232, w, 16, "rgba(130,124,114,0.16)");
        ctx.fillStyle = "rgba(110,104,96,0.22)";
        ctx.fillRect(x0, 246, w, 10);
        return;
    }

    if (key === "mecgrl3") {
        fillSkinBase(ctx, x0, y0, w, 54, spec);
        const bg = ctx.createLinearGradient(0, 44, 0, h);
        bg.addColorStop(0, "#23272e");
        bg.addColorStop(0.55, "#1b1e24");
        bg.addColorStop(1, "#14161b");
        ctx.fillStyle = bg;
        ctx.fillRect(x0, 44, w, h - 44);
        addNoise(ctx, x0, 44, w, h - 44, 2800, 34, 38, 44, 10, 0.24);

        ctx.fillStyle = spec.skinHex;
        ctx.beginPath();
        ctx.moveTo(96, 40);
        ctx.quadraticCurveTo(128, 78, 160, 40);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#1e2228";
        ctx.fillRect(88, 0, 14, 48);
        ctx.fillRect(154, 0, 14, 48);
        ctx.fillRect(20, 0, 14, 48);
        ctx.fillRect(222, 0, 14, 48);

        drawHorizontalCreases(ctx, x0, 104, 236, w, 16, "rgba(255,255,255,0.06)");
        return;
    }

    const bg = ctx.createLinearGradient(0, y0, 0, h);
    bg.addColorStop(0, "#adaff0");
    bg.addColorStop(0.55, "#9ea0e5");
    bg.addColorStop(1, "#8c8ed4");
    ctx.fillStyle = bg;
    ctx.fillRect(x0, y0, w, h);
    addNoise(ctx, x0, y0, w, h, 2400, 162, 164, 228, 10, 0.2);

    ctx.fillStyle = spec.skinHex;
    ctx.beginPath();
    ctx.moveTo(34, 0);
    ctx.lineTo(94, 0);
    ctx.lineTo(64, 68);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(162, 0);
    ctx.lineTo(222, 0);
    ctx.lineTo(192, 68);
    ctx.closePath();
    ctx.fill();

    drawHorizontalCreases(ctx, x0, 80, 232, w, 16, "rgba(96,98,162,0.22)");
    ctx.fillStyle = "rgba(86,88,148,0.24)";
    ctx.fillRect(x0, 246, w, 10);
}

function drawFemaleBottom(ctx, key, spec) {
    const x0 = 256;
    const y0 = 0;
    const w = 256;
    const h = 256;

    if (key === "mecgrl3") {
        ctx.fillStyle = "#464847";
        ctx.fillRect(x0, y0, w, h);
        addNoise(ctx, x0, y0, w, h, 3800, 74, 76, 75, 16, 0.28);

        const wash = ctx.createRadialGradient(x0 + 128, 120, 16, x0 + 128, 120, 96);
        wash.addColorStop(0, "rgba(118,120,118,0.38)");
        wash.addColorStop(1, "rgba(68,70,69,0)");
        ctx.fillStyle = wash;
        ctx.fillRect(x0, y0, w, h);

        ctx.fillStyle = "#141518";
        ctx.fillRect(x0, y0, w, 22);
        ctx.fillStyle = "#c0c4ca";
        ctx.fillRect(x0 + 116, y0 + 3, 24, 16);
        ctx.fillStyle = "#141518";
        ctx.fillRect(x0 + 121, y0 + 7, 14, 8);

        ctx.strokeStyle = "rgba(24,26,26,0.52)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x0 + 128, y0 + 22);
        ctx.lineTo(x0 + 128, y0 + 84);
        ctx.moveTo(x0 + 64, y0 + 22);
        ctx.lineTo(x0 + 64, y0 + h);
        ctx.moveTo(x0 + 192, y0 + 22);
        ctx.lineTo(x0 + 192, y0 + h);
        ctx.stroke();

        ctx.strokeStyle = "rgba(104,106,104,0.52)";
        ctx.strokeRect(x0 + 14, y0 + 34, 42, 42);
        ctx.strokeRect(x0 + 200, y0 + 34, 42, 42);

        for (let y = y0 + 226; y < y0 + h; y += 10) {
            ctx.fillStyle = "rgba(18,20,20,0.24)";
            ctx.fillRect(x0, y, w, 3);
        }
        return;
    }

    const g = ctx.createLinearGradient(x0, y0, x0 + w, y0);
    g.addColorStop(0, spec.skinDarkHex);
    g.addColorStop(0.5, spec.skinHex);
    g.addColorStop(1, spec.skinDarkHex);
    ctx.fillStyle = g;
    ctx.fillRect(x0, y0, w, h);

    const shin = ctx.createLinearGradient(x0 + 96, 0, x0 + 160, 0);
    shin.addColorStop(0, "rgba(255,255,255,0)");
    shin.addColorStop(0.5, "rgba(255,240,224,0.18)");
    shin.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = shin;
    ctx.fillRect(x0 + 96, y0 + 20, 64, h - 30);

    ctx.fillStyle = "rgba(68,42,28,0.16)";
    ctx.beginPath();
    ctx.ellipse(x0 + 128, y0 + 118, 28, 12, 0, 0, Math.PI * 2);
    ctx.fill();
}

function drawFemaleArm(ctx, spec) {
    const x0 = 0;
    const y0 = 256;
    const w = 170;
    const h = 128;
    const g = ctx.createLinearGradient(x0, y0, x0 + w, y0 + h);
    g.addColorStop(0, spec.skinHex);
    g.addColorStop(0.65, spec.skinHex);
    g.addColorStop(1, spec.skinDarkHex);
    ctx.fillStyle = g;
    ctx.fillRect(x0, y0, w, h);
    const tone = ctx.createLinearGradient(x0, y0, x0 + w, y0);
    tone.addColorStop(0, "rgba(60,34,20,0.14)");
    tone.addColorStop(0.5, "rgba(255,238,220,0.12)");
    tone.addColorStop(1, "rgba(60,34,20,0.14)");
    ctx.fillStyle = tone;
    ctx.fillRect(x0, y0, w, h);
}

function drawFemaleFace(ctx, key, spec) {
    const x0 = 170;
    const y0 = 256;
    const w = 170;
    const h = 256;
    const cx = x0 + w * 0.5;

    fillSkinBase(ctx, x0, y0, w, h, spec);

    ctx.fillStyle = key === "mecgrl3" ? "#16171a" : spec.hairHex;
    ctx.fillRect(x0, y0, w, key === "hfyri" || key === "ofyri" ? 64 : 44);
    if (key === "bfyri") {
        ctx.fillStyle = spec.skinHex;
        ctx.beginPath();
        ctx.moveTo(cx - 8, y0 + 36);
        ctx.lineTo(cx, y0 + 24);
        ctx.lineTo(cx + 8, y0 + 36);
        ctx.closePath();
        ctx.fill();
    }

    ctx.fillStyle = key === "wfyri" ? "#6e5638" : "#241914";
    ctx.beginPath();
    ctx.ellipse(cx - 12, y0 + 86, 8, 1.8, -0.1, 0, Math.PI * 2);
    ctx.ellipse(cx + 12, y0 + 86, 8, 1.8, 0.1, 0, Math.PI * 2);
    ctx.fill();

    for (const dx of [-12, 12]) {
        const ex = cx + dx;
        ctx.fillStyle = "rgba(38,24,18,0.45)";
        ctx.beginPath();
        ctx.ellipse(ex, y0 + 97, 6.8, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f2eee8";
        ctx.beginPath();
        ctx.ellipse(ex, y0 + 98, 5, 2.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#2b1d14";
        ctx.beginPath();
        ctx.arc(ex, y0 + 98, 2.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#0a0b0e";
        ctx.beginPath();
        ctx.arc(ex, y0 + 98, 1.0, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.fillStyle = "rgba(92,54,36,0.24)";
    ctx.fillRect(cx - 3, y0 + 100, 6, 20);

    ctx.fillStyle = "rgba(176,94,88,0.14)";
    ctx.beginPath();
    ctx.ellipse(cx - 18, y0 + 114, 9, 5, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 18, y0 + 114, 9, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = spec.lipHex || "#b67264";
    ctx.beginPath();
    ctx.ellipse(cx, y0 + 135, 8.5, 3.0, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(68,26,24,0.62)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - 8, y0 + 135);
    ctx.lineTo(cx + 8, y0 + 135);
    ctx.stroke();

    if (key === "swfyri") {
        ctx.strokeStyle = "#cfd4dc";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx - 42, y0 + 124, 4, 0, Math.PI * 2);
        ctx.arc(cx + 42, y0 + 124, 4, 0, Math.PI * 2);
        ctx.stroke();
    }

    const neckShade = ctx.createLinearGradient(0, y0 + 178, 0, y0 + h);
    neckShade.addColorStop(0, "rgba(45,26,16,0.24)");
    neckShade.addColorStop(1, "rgba(45,26,16,0.06)");
    ctx.fillStyle = neckShade;
    ctx.fillRect(x0, y0 + 178, w, h - 178);
}

function drawFemaleHairAndTrim(ctx, key, spec) {
    const x0 = 340;
    const y0 = 256;
    const w = 172;
    const h = 100;

    ctx.fillStyle = spec.hairHex;
    ctx.fillRect(x0, y0, w, h);

    for (let i = 0; i < 720; i += 1) {
        const sx = x0 + ((i * 37) % w);
        const sy = y0 + ((i * 53) % h);
        ctx.fillStyle = (i % 3 === 0) ? spec.hairAccentHex : "rgba(0,0,0,0.2)";
        ctx.fillRect(sx, sy, 2, 16);
    }

    if (key === "mecgrl3") {
        const rootGrad = ctx.createLinearGradient(0, y0, 0, y0 + 28);
        rootGrad.addColorStop(0, "rgba(22,18,14,0.72)");
        rootGrad.addColorStop(1, "rgba(22,18,14,0)");
        ctx.fillStyle = rootGrad;
        ctx.fillRect(x0, y0, w, 28);
    }

    ctx.fillStyle = spec.trimHex;
    ctx.fillRect(x0, y0 + 100, w, 28);
    if (key === "bfyri" || key === "swfyri") {
        ctx.fillStyle = "rgba(128,110,16,0.34)";
        for (let x = x0 + 4; x < x0 + w; x += 6) {
            ctx.fillRect(x, y0 + 100, 2, 28);
        }
    } else {
        addNoise(ctx, x0, y0 + 100, w, 28, 220, 140, 134, 118, 16, 0.14);
    }
}

function drawFemaleShoe(ctx, key, spec) {
    const x0 = 340;
    const y0 = 384;
    const w = 172;

    if (key === "mecgrl3") {
        ctx.fillStyle = "#16181c";
        ctx.fillRect(x0, y0, w, 96);
        const sheen = ctx.createLinearGradient(0, y0, 0, y0 + 92);
        sheen.addColorStop(0, "rgba(255,255,255,0.18)");
        sheen.addColorStop(0.6, "rgba(255,255,255,0)");
        sheen.addColorStop(1, "rgba(0,0,0,0.3)");
        ctx.fillStyle = sheen;
        ctx.fillRect(x0, y0, w, 96);
        ctx.fillStyle = "#0b0c0e";
        ctx.fillRect(x0, y0 + 96, w, 32);
        return;
    }

    const bodyCol = key === "wfyri" ? "#ece9e2" : (key === "swfyri" ? "#9fa1e4" : (key === "ofyri" ? "#2d1b10" : "#15161a"));
    const soleCol = key === "wfyri" ? "#1e1f24" : "#0b0c0e";

    ctx.fillStyle = spec.skinHex;
    ctx.fillRect(x0, y0, w, 38);
    ctx.fillStyle = bodyCol;
    ctx.fillRect(x0, y0 + 10, w, 12);
    ctx.fillRect(x0, y0 + 38, w, 62);
    if (key === "ofyri") {
        ctx.fillStyle = "#d2d6dc";
        ctx.fillRect(x0 + 76, y0 + 46, 20, 14);
    }
    const sheen = ctx.createLinearGradient(0, y0 + 38, 0, y0 + 98);
    sheen.addColorStop(0, "rgba(255,255,255,0.2)");
    sheen.addColorStop(1, "rgba(0,0,0,0.22)");
    ctx.fillStyle = sheen;
    ctx.fillRect(x0, y0 + 38, w, 62);
    ctx.fillStyle = soleCol;
    ctx.fillRect(x0, y0 + 100, w, 28);
}

export function drawFemaleAtlasRegions(ctx, key, spec, drawHandFn) {
    drawFemaleTorso(ctx, key, spec);
    drawFemaleBottom(ctx, key, spec);
    drawFemaleArm(ctx, spec);
    drawFemaleFace(ctx, key, spec);
    drawFemaleHairAndTrim(ctx, key, spec);
    drawHandFn(ctx, spec);
    drawFemaleShoe(ctx, key, spec);
}

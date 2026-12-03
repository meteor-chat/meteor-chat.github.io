export function drawWatermarkCanvas(canvas, img, options = {}) {
    if (!canvas || !img) return;
    const width = img.naturalWidth || img.width || 800;
    const height = img.naturalHeight || img.height || 500;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const text = String(options.text || "UNTUK VERIFIKASI").trim();
    if (!text) return;

    const opacity = Math.max(0.08, Math.min(0.9, Number(options.opacity) || 0.38));
    const angleDeg = Number.isFinite(Number(options.angleDeg)) ? Number(options.angleDeg) : -32;
    const angleRad = (angleDeg * Math.PI) / 180;
    const fontScale = Math.max(0.5, Math.min(2.2, Number(options.fontScale) || 1));
    const baseSize = Math.max(14, Math.round(Math.min(width, height) * 0.048 * fontScale));
    const color = options.color || "#ffffff";
    const mode = options.mode === "single" ? "single" : "tiled";
    const density = Math.max(0.6, Math.min(2.0, Number(options.density) || 1));

    ctx.save();
    ctx.font = `600 ${baseSize}px "Google Sans", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.globalAlpha = opacity;
    ctx.shadowColor = color.toLowerCase() === "#000000" ? "rgba(255,255,255,0.45)" : "rgba(0,0,0,0.55)";
    ctx.shadowBlur = Math.max(2, Math.round(baseSize * 0.14));

    if (mode === "single") {
        const posX = Number.isFinite(Number(options.posX)) ? Number(options.posX) : 0.5;
        const posY = Number.isFinite(Number(options.posY)) ? Number(options.posY) : 0.5;
        const px = Math.max(0.05, Math.min(0.95, posX)) * width;
        const py = Math.max(0.05, Math.min(0.95, posY)) * height;
        ctx.translate(px, py);
        ctx.rotate(angleRad);
        ctx.fillText(text, 0, 0);
    } else {
        const textW = ctx.measureText(text).width;
        const stepX = Math.max(textW + baseSize * 1.8, width * 0.38) / density;
        const stepY = Math.max(baseSize * 3.4, height * 0.22) / density;
        const diag = Math.hypot(width, height);

        ctx.translate(width / 2, height / 2);
        ctx.rotate(angleRad);
        for (let y = -diag; y <= diag; y += stepY) {
            const offset = Math.round(y / stepY) % 2 === 0 ? 0 : stepX / 2;
            for (let x = -diag; x <= diag; x += stepX) {
                ctx.fillText(text, x + offset, y);
            }
        }
    }

    ctx.restore();
}

export function computeStitchLayout(items, options = {}) {
    const targetWidth = Math.max(1, Math.round(Number(options.targetWidth) || 0) || defaultWidth(items));
    const gapPx = Math.max(0, Math.round(Number(options.gapPx) || 0));
    const trimTop = clampPct(options.trimTopPct);
    const trimBottom = clampPct(options.trimBottomPct);

    const placements = [];
    let y = 0;
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const srcW = Math.max(1, item.width);
        const srcH = Math.max(1, item.height);
        const scale = targetWidth / srcW;
        const topCut = Math.floor(srcH * trimTop);
        const bottomCut = Math.floor(srcH * trimBottom);
        const keptH = Math.max(1, srcH - topCut - bottomCut);
        const drawH = Math.max(1, Math.round(keptH * scale));
        placements.push({ index: i, destY: y, destH: drawH, srcTop: topCut, srcKeptH: keptH });
        y += drawH;
        if (i < items.length - 1) y += gapPx;
    }
    return { width: targetWidth, height: Math.max(1, y), gapPx, placements };
}

function clampPct(value) {
    const v = Number(value) || 0;
    return Math.max(0, Math.min(0.45, v));
}

function defaultWidth(items) {
    let max = 1;
    for (const item of items) max = Math.max(max, Number(item.width) || 1);
    return max;
}

export function stitchImagesVertically(items, options = {}) {
    const sources = items.map((item) => ({
        image: item.image,
        width: item.width || item.image?.naturalWidth || item.image?.width || 1,
        height: item.height || item.image?.naturalHeight || item.image?.height || 1
    }));
    const layout = computeStitchLayout(sources, options);
    const canvas = document.createElement("canvas");
    canvas.width = layout.width;
    canvas.height = layout.height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const place of layout.placements) {
        const src = sources[place.index];
        ctx.drawImage(
            src.image,
            0,
            place.srcTop,
            src.width,
            place.srcKeptH,
            0,
            place.destY,
            layout.width,
            place.destH
        );
    }
    return canvas;
}

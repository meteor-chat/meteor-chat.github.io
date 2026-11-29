import { computeParetoFrontier } from "./ai-metrics.js";

function niceBounds(values, padRatio = 0.1) {
    const min = Math.min(...values);
    const max = Math.max(...values);
    if (min === max) {
        return { min: Math.max(0, min - 1), max: max + 1 };
    }
    const span = max - min;
    return {
        min: Math.max(0, min - span * padRatio * 0.5),
        max: max + span * padRatio
    };
}

export function renderScatterChart(canvas, points, {
    xLabel = "Input Price ($ / 1M tokens)",
    yLabel = "Intelligence Index",
    minimizeX = true,
    maximizeY = true,
    hoveredId = null
} = {}) {
    const ctx = canvas.getContext("2d");
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(300, Math.floor(rect.width || 680));
    const height = Math.max(280, Math.floor(rect.height || 380));
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#080c14";
    ctx.fillRect(0, 0, width, height);

    const valid = (points || []).filter(
        (p) => typeof p.x === "number" && Number.isFinite(p.x) && typeof p.y === "number" && Number.isFinite(p.y)
    );

    if (valid.length === 0) {
        ctx.fillStyle = "#94a3b8";
        ctx.font = "14px 'Google Sans', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Tidak ada data numerik untuk grafik ini.", width / 2, height / 2);
        return [];
    }

    const pad = { top: 24, right: 28, bottom: 48, left: 58 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const xBounds = niceBounds(valid.map((p) => p.x));
    const yBounds = niceBounds(valid.map((p) => p.y));

    const toPxX = (x) => pad.left + ((x - xBounds.min) / (xBounds.max - xBounds.min)) * plotW;
    const toPxY = (y) => pad.top + plotH - ((y - yBounds.min) / (yBounds.max - yBounds.min)) * plotH;

    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    ctx.fillStyle = "#94a3b8";
    ctx.font = "11px 'Google Sans', sans-serif";

    const ticks = 4;
    for (let i = 0; i <= ticks; i += 1) {
        const ratio = i / ticks;
        const yVal = yBounds.min + (yBounds.max - yBounds.min) * ratio;
        const py = toPxY(yVal);
        ctx.beginPath();
        ctx.moveTo(pad.left, py);
        ctx.lineTo(width - pad.right, py);
        ctx.stroke();
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(yVal.toFixed(1), pad.left - 8, py);

        const xVal = xBounds.min + (xBounds.max - xBounds.min) * ratio;
        const px = toPxX(xVal);
        ctx.beginPath();
        ctx.moveTo(px, pad.top);
        ctx.lineTo(px, pad.top + plotH);
        ctx.stroke();
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(xVal.toFixed(2), px, pad.top + plotH + 8);
    }

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "12px 'Google Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(xLabel, pad.left + plotW / 2, height - 6);

    ctx.save();
    ctx.translate(14, pad.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textBaseline = "top";
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();

    const { frontierIds, frontierPoints } = computeParetoFrontier(valid, { minimizeX, maximizeY });

    if (frontierPoints.length > 1) {
        ctx.save();
        ctx.strokeStyle = "rgba(56, 189, 248, 0.7)";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        frontierPoints.forEach((pt, idx) => {
            const px = toPxX(pt.x);
            const py = toPxY(pt.y);
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.restore();
    }

    const screenPoints = valid.map((pt) => {
        const px = toPxX(pt.x);
        const py = toPxY(pt.y);
        const isPareto = frontierIds.has(pt.id);
        const isHovered = hoveredId === pt.id;
        const radius = isHovered ? 8 : isPareto ? 6.5 : 5;

        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fillStyle = pt.color || "#38bdf8";
        ctx.fill();

        if (isPareto || isHovered) {
            ctx.lineWidth = isHovered ? 2.5 : 1.5;
            ctx.strokeStyle = "#ffffff";
            ctx.stroke();
        }

        if (isPareto || valid.length <= 8 || isHovered) {
            ctx.fillStyle = isHovered ? "#ffffff" : "#e2e8f0";
            ctx.font = isHovered ? "600 11px 'Google Sans', sans-serif" : "11px 'Google Sans', sans-serif";
            ctx.textAlign = px > width - 120 ? "right" : "left";
            ctx.textBaseline = "middle";
            const offsetX = px > width - 120 ? -10 : 10;
            ctx.fillText(pt.name, px + offsetX, py - 6);
        }

        return { ...pt, px, py, radius, isPareto };
    });

    return screenPoints;
}

export function hitTestScatterPoint(screenPoints, mouseX, mouseY) {
    let closest = null;
    let bestDist = 18;
    for (const pt of screenPoints || []) {
        const dist = Math.hypot(pt.px - mouseX, pt.py - mouseY);
        if (dist <= bestDist) {
            bestDist = dist;
            closest = pt;
        }
    }
    return closest;
}

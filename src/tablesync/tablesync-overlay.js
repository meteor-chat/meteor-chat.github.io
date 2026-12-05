import { screenToNormalized, normalizedToScreen, clamp01 } from "./tablesync-protocol.js";

const LASER_FADE_MS = 550;

export class TableSyncOverlay {
    constructor(canvasEl, { onStrokeCommit, onStrokeProgress, onLaserPoint, onLaserEnd, onCursorMove, onManualCamera }) {
        this.canvas = canvasEl;
        this.ctx = canvasEl.getContext("2d");
        this.onStrokeCommit = onStrokeCommit;
        this.onStrokeProgress = onStrokeProgress;
        this.onLaserPoint = onLaserPoint;
        this.onLaserEnd = onLaserEnd;
        this.onCursorMove = onCursorMove;
        this.onManualCamera = onManualCamera;

        this.tool = "laser";
        this.color = "#38bdf8";
        this.canDraw = true;
        this.pageRect = { left: 0, top: 0, width: 1, height: 1 };
        this.strokes = [];
        this.activeStroke = null;
        this.remoteActiveStrokes = new Map();
        this.lastStrokeEmitIdx = 0;
        this.lastStrokeEmitTs = 0;
        this.laserTrails = new Map();
        this.remoteCursors = new Map();
        this.activePointers = new Map();
        this.isPinching = false;
        this.pinchStartDist = 0;
        this.panStart = null;
        this.lastEphemeralTs = 0;
        this.rafId = 0;

        this.bindEvents();
        this.startLoop();
    }

    setPageRect(rect) {
        this.pageRect = rect;
        const dpr = Math.min(2.5, globalThis.devicePixelRatio || 1);
        const w = Math.max(1, Math.floor(rect.width));
        const h = Math.max(1, Math.floor(rect.height));
        this.canvas.width = Math.floor(w * dpr);
        this.canvas.height = Math.floor(h * dpr);
        this.canvas.style.width = `${w}px`;
        this.canvas.style.height = `${h}px`;
    }

    setTool(tool) {
        this.tool = tool;
    }

    setColor(color) {
        this.color = color;
    }

    setCanDraw(allowed) {
        this.canDraw = Boolean(allowed);
    }

    setStrokes(list) {
        this.strokes = Array.isArray(list) ? list : [];
    }

    pushRemoteLaser(peerId, color, nx, ny) {
        const now = performance.now();
        let trail = this.laserTrails.get(peerId);
        if (!trail) {
            trail = { color, points: [] };
            this.laserTrails.set(peerId, trail);
        }
        trail.color = color || "#ef4444";
        trail.points.push({ nx, ny, ts: now });
        if (trail.points.length > 64) trail.points.shift();
    }

    updateRemoteCursor(peerId, { name, color, nx, ny, chat }) {
        const prev = this.remoteCursors.get(peerId) || {};
        this.remoteCursors.set(peerId, {
            name: name || prev.name || "Tamu",
            color: color || prev.color || "#38bdf8",
            nx: nx !== undefined ? nx : prev.nx || 0.5,
            ny: ny !== undefined ? ny : prev.ny || 0.5,
            chat: chat !== undefined ? chat : prev.chat || "",
            chatTs: chat !== undefined ? performance.now() : prev.chatTs || 0,
            ts: performance.now()
        });
    }

    removeRemotePeer(peerId) {
        this.laserTrails.delete(peerId);
        this.remoteCursors.delete(peerId);
    }

    applyRemoteStrokeProgress(data) {
        if (!data || !data.id || !Array.isArray(data.points)) return;
        let existing = this.remoteActiveStrokes.get(data.id);
        if (!existing) {
            existing = {
                id: data.id,
                tool: data.tool || "pen",
                color: data.color || "#38bdf8",
                width: data.width || 0.004,
                points: []
            };
            this.remoteActiveStrokes.set(data.id, existing);
        }
        for (const pt of data.points) {
            existing.points.push(pt);
        }
    }

    clearRemoteActiveStroke(strokeId) {
        if (strokeId) this.remoteActiveStrokes.delete(strokeId);
    }

    bindEvents() {
        this.canvas.addEventListener("pointerdown", (e) => {
            this.canvas.setPointerCapture?.(e.pointerId);
            this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

            if (this.activePointers.size >= 2) {
                this.isPinching = true;
                this.activeStroke = null;
                const pts = [...this.activePointers.values()];
                this.pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
                return;
            }

            if (this.tool === "pan") {
                this.panStart = { x: e.clientX, y: e.clientY };
                return;
            }

            const rect = this.canvas.getBoundingClientRect();
            const { nx, ny } = screenToNormalized(e.clientX, e.clientY, rect);

            if (this.tool === "laser") {
                this.pushRemoteLaser("self", "#ef4444", nx, ny);
                this.onLaserPoint?.(nx, ny);
                return;
            }

            if ((this.tool === "pen" || this.tool === "highlight") && this.canDraw) {
                this.activeStroke = {
                    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
                    tool: this.tool,
                    color: this.color,
                    width: this.tool === "highlight" ? 0.018 : 0.004,
                    points: [{ nx, ny }]
                };
                this.lastStrokeEmitIdx = 0;
                this.lastStrokeEmitTs = performance.now();
            }
        });

        this.canvas.addEventListener("pointermove", (e) => {
            if (this.activePointers.has(e.pointerId)) {
                this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            }

            if (this.isPinching && this.activePointers.size >= 2) {
                const pts = [...this.activePointers.values()];
                const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
                if (this.pinchStartDist > 0) {
                    const ratio = dist / this.pinchStartDist;
                    this.pinchStartDist = dist;
                    this.onManualCamera?.({ zoomDelta: ratio });
                }
                return;
            }

            if (this.panStart && this.activePointers.size === 1) {
                const dx = e.clientX - this.panStart.x;
                const dy = e.clientY - this.panStart.y;
                this.panStart = { x: e.clientX, y: e.clientY };
                this.onManualCamera?.({ panDx: dx, panDy: dy });
                return;
            }

            const rect = this.canvas.getBoundingClientRect();
            const now = performance.now();
            const { nx, ny } = screenToNormalized(e.clientX, e.clientY, rect);

            if (now - this.lastEphemeralTs >= 16) {
                this.lastEphemeralTs = now;
                this.onCursorMove?.(nx, ny);
            }

            if (this.activePointers.size === 1 && this.tool === "laser") {
                this.pushRemoteLaser("self", "#ef4444", nx, ny);
                if (now - this.lastEphemeralTs < 20) {
                    this.onLaserPoint?.(nx, ny);
                }
                return;
            }

            if (this.activeStroke) {
                const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [e];
                for (const ce of events) {
                    const pt = screenToNormalized(ce.clientX, ce.clientY, rect);
                    const last = this.activeStroke.points[this.activeStroke.points.length - 1];
                    if (!last || Math.hypot(pt.nx - last.nx, pt.ny - last.ny) > 0.0015) {
                        this.activeStroke.points.push(pt);
                    }
                }
                if (now - this.lastStrokeEmitTs >= 24 && this.activeStroke.points.length > this.lastStrokeEmitIdx) {
                    const delta = this.activeStroke.points.slice(this.lastStrokeEmitIdx);
                    this.lastStrokeEmitIdx = this.activeStroke.points.length;
                    this.lastStrokeEmitTs = now;
                    this.onStrokeProgress?.({
                        id: this.activeStroke.id,
                        tool: this.activeStroke.tool,
                        color: this.activeStroke.color,
                        width: this.activeStroke.width,
                        points: delta
                    });
                }
            }
        });

        const finishPointer = (e) => {
            this.activePointers.delete(e.pointerId);
            if (this.activePointers.size < 2) {
                this.isPinching = false;
                this.pinchStartDist = 0;
            }
            if (this.activePointers.size === 0) {
                this.panStart = null;
                if (this.tool === "laser") {
                    this.onLaserEnd?.();
                }
                if (this.activeStroke) {
                    if (this.activeStroke.points.length >= 2) {
                        this.onStrokeCommit?.(this.activeStroke);
                    }
                    this.activeStroke = null;
                }
            }
        };

        this.canvas.addEventListener("pointerup", finishPointer);
        this.canvas.addEventListener("pointercancel", finishPointer);
    }

    startLoop() {
        const tick = () => {
            this.draw();
            this.rafId = requestAnimationFrame(tick);
        };
        this.rafId = requestAnimationFrame(tick);
    }

    draw() {
        const ctx = this.ctx;
        const dpr = Math.min(2.5, globalThis.devicePixelRatio || 1);
        const w = this.canvas.width / dpr;
        const h = this.canvas.height / dpr;
        if (w <= 0 || h <= 0) return;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const localRect = { left: 0, top: 0, width: w, height: h };

        for (const st of this.strokes) {
            this.drawStroke(ctx, st, localRect);
        }
        for (const st of this.remoteActiveStrokes.values()) {
            this.drawStroke(ctx, st, localRect);
        }
        if (this.activeStroke) {
            this.drawStroke(ctx, this.activeStroke, localRect);
        }

        const now = performance.now();
        for (const [peerId, trail] of this.laserTrails.entries()) {
            trail.points = trail.points.filter((p) => now - p.ts <= LASER_FADE_MS);
            if (trail.points.length === 0) {
                this.laserTrails.delete(peerId);
                continue;
            }
            if (trail.points.length >= 2) {
                for (let i = 1; i < trail.points.length; i++) {
                    const p0 = normalizedToScreen(trail.points[i - 1].nx, trail.points[i - 1].ny, localRect);
                    const p1 = normalizedToScreen(trail.points[i].nx, trail.points[i].ny, localRect);
                    const age = (now - trail.points[i].ts) / LASER_FADE_MS;
                    const alpha = clamp01(1 - age);
                    ctx.save();
                    ctx.strokeStyle = trail.color;
                    ctx.globalAlpha = alpha;
                    ctx.lineCap = "round";
                    ctx.lineWidth = 2 + (i / trail.points.length) * 5;
                    ctx.beginPath();
                    ctx.moveTo(p0.x, p0.y);
                    ctx.lineTo(p1.x, p1.y);
                    ctx.stroke();
                    ctx.restore();
                }
            }
            const head = trail.points[trail.points.length - 1];
            const hp = normalizedToScreen(head.nx, head.ny, localRect);
            ctx.save();
            ctx.fillStyle = trail.color;
            ctx.beginPath();
            ctx.arc(hp.x, hp.y, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        for (const cur of this.remoteCursors.values()) {
            if (now - cur.ts > 8000) continue;
            const pos = normalizedToScreen(cur.nx, cur.ny, localRect);
            ctx.save();
            ctx.fillStyle = cur.color;
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, 4, 0, Math.PI * 2);
            ctx.fill();

            ctx.font = '500 11px "Google Sans", sans-serif';
            const label = cur.chat && now - cur.chatTs < 4000 ? `${cur.name}: ${cur.chat}` : cur.name;
            const tw = ctx.measureText(label).width;
            const bx = Math.min(w - tw - 16, pos.x + 8);
            const by = Math.max(20, pos.y + 8);
            ctx.fillStyle = cur.color;
            ctx.beginPath();
            ctx.roundRect(bx, by, tw + 12, 20, 6);
            ctx.fill();
            ctx.fillStyle = "#000000";
            ctx.fillText(label, bx + 6, by + 13.5);
            ctx.restore();
        }
    }

    drawStroke(ctx, st, rect) {
        const pts = st.points || [];
        if (pts.length < 2) return;
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = st.color || "#38bdf8";
        ctx.globalAlpha = st.tool === "highlight" ? 0.35 : 0.96;
        ctx.lineWidth = Math.max(2, (st.width || 0.004) * rect.width);
        ctx.beginPath();
        const p0 = normalizedToScreen(pts[0].nx, pts[0].ny, rect);
        ctx.moveTo(p0.x, p0.y);
        for (let i = 1; i < pts.length; i++) {
            const pi = normalizedToScreen(pts[i].nx, pts[i].ny, rect);
            ctx.lineTo(pi.x, pi.y);
        }
        ctx.stroke();
        ctx.restore();
    }

    destroy() {
        if (this.rafId) cancelAnimationFrame(this.rafId);
    }
}

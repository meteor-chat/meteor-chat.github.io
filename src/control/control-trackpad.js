const TAP_MAX_MS = 300;
const TAP_MAX_MOVE_PX = 10;
const MOVE_DEAD_ZONE_PX = 4;
const BASE_GAIN = 1.2;
const ACCEL_GAIN = 0.6;
const MAX_SPEED = 3;
const SCROLL_GAIN = 1;

function accelerate(distance, elapsedMs) {
    const speed = distance / Math.max(1, elapsedMs);
    return BASE_GAIN + Math.min(speed, MAX_SPEED) * ACCEL_GAIN;
}

export class TrackpadGestures {
    constructor({ onMove, onScroll, onClick } = {}) {
        this.onMove = onMove;
        this.onScroll = onScroll;
        this.onClick = onClick;
        this.pointers = new Map();
        this.resetSession();
    }

    resetSession() {
        this.sessionStart = 0;
        this.maxPointers = 0;
        this.moved = false;
        this.moveAccX = 0;
        this.moveAccY = 0;
        this.scrollAccX = 0;
        this.scrollAccY = 0;
    }

    handleDown(e) {
        if (this.pointers.size === 0) {
            this.resetSession();
            this.sessionStart = e.timeStamp;
        }
        this.pointers.set(e.pointerId, {
            x: e.clientX,
            y: e.clientY,
            startX: e.clientX,
            startY: e.clientY,
            lastTime: e.timeStamp,
            dragging: false
        });
        this.maxPointers = Math.max(this.maxPointers, this.pointers.size);
    }

    handleMove(e) {
        const p = this.pointers.get(e.pointerId);
        if (!p) return;
        const dx = e.clientX - p.x;
        const dy = e.clientY - p.y;
        const elapsed = e.timeStamp - p.lastTime;
        p.x = e.clientX;
        p.y = e.clientY;
        p.lastTime = e.timeStamp;

        if (Math.hypot(p.x - p.startX, p.y - p.startY) > TAP_MAX_MOVE_PX) this.moved = true;

        if (this.pointers.size >= 2) {
            this.emitScroll(dx / this.pointers.size, dy / this.pointers.size);
            return;
        }
        if (this.maxPointers > 1) return;

        if (!p.dragging) {
            if (Math.hypot(p.x - p.startX, p.y - p.startY) <= MOVE_DEAD_ZONE_PX) return;
            p.dragging = true;
            return;
        }
        const gain = accelerate(Math.hypot(dx, dy), elapsed);
        this.emitMove(dx * gain, dy * gain);
    }

    handleUp(e) {
        if (!this.pointers.has(e.pointerId)) return;
        this.pointers.delete(e.pointerId);
        if (this.pointers.size > 0) return;
        const quick = e.timeStamp - this.sessionStart <= TAP_MAX_MS;
        if (quick && !this.moved) {
            if (this.maxPointers === 1) this.onClick?.("left");
            else if (this.maxPointers === 2) this.onClick?.("right");
        }
        this.resetSession();
    }

    handleCancel(e) {
        this.pointers.delete(e.pointerId);
        if (this.pointers.size === 0) this.resetSession();
    }

    emitMove(dx, dy) {
        this.moveAccX += dx;
        this.moveAccY += dy;
        const sendX = Math.trunc(this.moveAccX);
        const sendY = Math.trunc(this.moveAccY);
        if (sendX === 0 && sendY === 0) return;
        this.moveAccX -= sendX;
        this.moveAccY -= sendY;
        this.onMove?.(sendX, sendY);
    }

    emitScroll(dx, dy) {
        this.scrollAccX += dx * SCROLL_GAIN;
        this.scrollAccY += dy * SCROLL_GAIN;
        const sendX = Math.trunc(this.scrollAccX);
        const sendY = Math.trunc(this.scrollAccY);
        if (sendX === 0 && sendY === 0) return;
        this.scrollAccX -= sendX;
        this.scrollAccY -= sendY;
        this.onScroll?.(sendX, sendY);
    }
}

export function bindTrackpad(element, gestures) {
    const down = (e) => {
        element.setPointerCapture?.(e.pointerId);
        gestures.handleDown(e);
    };
    const move = (e) => gestures.handleMove(e);
    const up = (e) => gestures.handleUp(e);
    const cancel = (e) => gestures.handleCancel(e);
    element.addEventListener("pointerdown", down);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", cancel);
    return () => {
        element.removeEventListener("pointerdown", down);
        element.removeEventListener("pointermove", move);
        element.removeEventListener("pointerup", up);
        element.removeEventListener("pointercancel", cancel);
    };
}

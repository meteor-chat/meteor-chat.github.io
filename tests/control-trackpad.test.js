import { describe, it, expect } from "vitest";
import { TrackpadGestures, bindTrackpad } from "../src/control/control-trackpad.js";

function setup() {
    const events = { moves: [], scrolls: [], clicks: [] };
    const gestures = new TrackpadGestures({
        onMove: (dx, dy) => events.moves.push([dx, dy]),
        onScroll: (dx, dy) => events.scrolls.push([dx, dy]),
        onClick: (button) => events.clicks.push(button)
    });
    return { gestures, events };
}

const ev = (pointerId, clientX, clientY, timeStamp) => ({ pointerId, clientX, clientY, timeStamp });
const sum = (list, index) => list.reduce((total, item) => total + item[index], 0);

describe("TrackpadGestures", () => {
    it("turns a quick tap into one left click without moving the cursor", () => {
        const { gestures, events } = setup();
        gestures.handleDown(ev(1, 100, 100, 0));
        gestures.handleUp(ev(1, 100, 100, 120));
        expect(events.clicks).toEqual(["left"]);
        expect(events.moves).toEqual([]);
    });

    it("still treats a tap with finger jitter as a click", () => {
        const { gestures, events } = setup();
        gestures.handleDown(ev(1, 100, 100, 0));
        gestures.handleMove(ev(1, 103, 102, 40));
        gestures.handleMove(ev(1, 101, 101, 80));
        gestures.handleUp(ev(1, 101, 101, 150));
        expect(events.clicks).toEqual(["left"]);
        expect(events.moves).toEqual([]);
    });

    it("does not click on a long press", () => {
        const { gestures, events } = setup();
        gestures.handleDown(ev(1, 100, 100, 0));
        gestures.handleUp(ev(1, 100, 100, 600));
        expect(events.clicks).toEqual([]);
    });

    it("moves the cursor when dragging and does not click on release", () => {
        const { gestures, events } = setup();
        gestures.handleDown(ev(1, 100, 100, 0));
        let x = 100;
        for (let t = 16; t <= 160; t += 16) {
            x += 6;
            gestures.handleMove(ev(1, x, 100, t));
        }
        gestures.handleUp(ev(1, x, 100, 170));
        expect(events.moves.length).toBeGreaterThan(0);
        expect(sum(events.moves, 0)).toBeGreaterThan(40);
        expect(sum(events.moves, 1)).toBe(0);
        expect(events.clicks).toEqual([]);
    });

    it("ignores movement inside the dead zone before a drag starts", () => {
        const { gestures, events } = setup();
        gestures.handleDown(ev(1, 100, 100, 0));
        gestures.handleMove(ev(1, 102, 100, 16));
        gestures.handleMove(ev(1, 104, 100, 32));
        expect(events.moves).toEqual([]);
    });

    it("moves faster for a fast swipe than a slow one over the same distance", () => {
        const slow = setup();
        slow.gestures.handleDown(ev(1, 0, 0, 0));
        slow.gestures.handleMove(ev(1, 20, 0, 10));
        for (let i = 1; i <= 10; i++) slow.gestures.handleMove(ev(1, 20 + i * 2, 0, 10 + i * 50));
        const fast = setup();
        fast.gestures.handleDown(ev(1, 0, 0, 0));
        fast.gestures.handleMove(ev(1, 20, 0, 10));
        for (let i = 1; i <= 10; i++) fast.gestures.handleMove(ev(1, 20 + i * 2, 0, 10 + i * 1));
        expect(sum(fast.events.moves, 0)).toBeGreaterThan(sum(slow.events.moves, 0));
    });

    it("carries fractional movement so slow drags are never lost or sent as zero", () => {
        const { gestures, events } = setup();
        gestures.handleDown(ev(1, 0, 0, 0));
        gestures.handleMove(ev(1, 6, 0, 10));
        for (let i = 1; i <= 40; i++) gestures.handleMove(ev(1, 6 + i, 0, 10 + i * 100));
        expect(events.moves.length).toBeGreaterThan(0);
        for (const [dx, dy] of events.moves) {
            expect(Number.isInteger(dx)).toBe(true);
            expect(Number.isInteger(dy)).toBe(true);
            expect(dx !== 0 || dy !== 0).toBe(true);
        }
    });

    it("sends exactly one right click for a two finger tap", () => {
        const { gestures, events } = setup();
        gestures.handleDown(ev(1, 100, 100, 0));
        gestures.handleDown(ev(2, 160, 100, 10));
        gestures.handleUp(ev(1, 100, 100, 100));
        expect(events.clicks).toEqual([]);
        gestures.handleUp(ev(2, 160, 100, 110));
        expect(events.clicks).toEqual(["right"]);
    });

    it("scrolls with two fingers using the average movement and never moves the cursor", () => {
        const { gestures, events } = setup();
        gestures.handleDown(ev(1, 100, 100, 0));
        gestures.handleDown(ev(2, 160, 100, 5));
        for (let i = 1; i <= 10; i++) {
            gestures.handleMove(ev(1, 100, 100 + i * 10, i * 16));
            gestures.handleMove(ev(2, 160, 100 + i * 10, i * 16));
        }
        expect(events.moves).toEqual([]);
        expect(sum(events.scrolls, 1)).toBe(100);
        expect(sum(events.scrolls, 0)).toBe(0);
        gestures.handleUp(ev(1, 100, 200, 200));
        gestures.handleUp(ev(2, 160, 200, 210));
        expect(events.clicks).toEqual([]);
    });

    it("does not alternate between finger positions and jump", () => {
        const { gestures, events } = setup();
        gestures.handleDown(ev(1, 50, 100, 0));
        gestures.handleDown(ev(2, 250, 100, 5));
        gestures.handleMove(ev(1, 50, 104, 16));
        gestures.handleMove(ev(2, 250, 104, 16));
        gestures.handleMove(ev(1, 50, 108, 32));
        gestures.handleMove(ev(2, 250, 108, 32));
        expect(sum(events.scrolls, 1)).toBeLessThanOrEqual(8);
        expect(sum(events.scrolls, 0)).toBe(0);
    });

    it("does not click or move after a second finger joins a drag", () => {
        const { gestures, events } = setup();
        gestures.handleDown(ev(1, 100, 100, 0));
        gestures.handleMove(ev(1, 130, 100, 20));
        const movesBefore = events.moves.length;
        gestures.handleDown(ev(2, 200, 100, 40));
        gestures.handleMove(ev(1, 140, 100, 60));
        gestures.handleUp(ev(2, 200, 100, 80));
        gestures.handleMove(ev(1, 160, 100, 100));
        gestures.handleUp(ev(1, 160, 100, 120));
        expect(events.clicks).toEqual([]);
        expect(events.moves.length).toBe(movesBefore);
    });

    it("clears everything on pointercancel without clicking", () => {
        const { gestures, events } = setup();
        gestures.handleDown(ev(1, 100, 100, 0));
        gestures.handleCancel(ev(1, 100, 100, 50));
        expect(gestures.pointers.size).toBe(0);
        gestures.handleUp(ev(1, 100, 100, 60));
        expect(events.clicks).toEqual([]);
        gestures.handleDown(ev(2, 10, 10, 1000));
        gestures.handleUp(ev(2, 10, 10, 1100));
        expect(events.clicks).toEqual(["left"]);
    });

    it("ignores moves and releases from unknown pointers", () => {
        const { gestures, events } = setup();
        gestures.handleMove(ev(9, 10, 10, 1));
        gestures.handleUp(ev(9, 10, 10, 2));
        expect(events).toEqual({ moves: [], scrolls: [], clicks: [] });
    });
});

describe("bindTrackpad", () => {
    function fire(el, type, props) {
        const event = new Event(type);
        for (const [key, value] of Object.entries(props)) {
            Object.defineProperty(event, key, { value });
        }
        el.dispatchEvent(event);
    }

    it("wires pointer events to the gesture engine and can be unbound", () => {
        const el = document.createElement("div");
        let captured = null;
        el.setPointerCapture = (id) => {
            captured = id;
        };
        const { gestures, events } = setup();
        const unbind = bindTrackpad(el, gestures);
        fire(el, "pointerdown", ev(1, 10, 10, 0));
        expect(captured).toBe(1);
        fire(el, "pointerup", ev(1, 10, 10, 100));
        expect(events.clicks).toEqual(["left"]);
        unbind();
        fire(el, "pointerdown", ev(2, 10, 10, 1000));
        fire(el, "pointerup", ev(2, 10, 10, 1100));
        expect(events.clicks).toEqual(["left"]);
    });

    it("handles pointercancel events", () => {
        const el = document.createElement("div");
        const { gestures } = setup();
        bindTrackpad(el, gestures);
        fire(el, "pointerdown", ev(1, 10, 10, 0));
        fire(el, "pointercancel", ev(1, 10, 10, 10));
        expect(gestures.pointers.size).toBe(0);
    });
});

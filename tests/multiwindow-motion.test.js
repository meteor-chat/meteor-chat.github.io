import { describe, it, expect } from "vitest";
import {
    createMotionTracker,
    projectShape,
    buildPredictedScene,
    DEFAULT_LEAD_MS
} from "../src/lab/multiwindow/window-motion.js";

describe("Multiple Window Kinematic Lead & Anti-Jitter Motion Tracker", () => {
    it("computes conservative smoothed velocity and decays rapidly when stopped", () => {
        const tracker = createMotionTracker();
        tracker.sample(100, 100, 1000);
        const m1 = tracker.sample(132, 116, 1016);
        expect(m1.moving).toBe(true);
        expect(m1.vx).toBeGreaterThan(800);
        expect(m1.vy).toBeGreaterThan(400);

        const held = tracker.sample(132, 116, 1024);
        expect(held.vx).toBe(m1.vx);

        let cur = held;
        for (let t = 1042; t <= 1160; t += 16) {
            cur = tracker.sample(132, 116, t);
        }
        expect(cur.vx).toBe(0);
        expect(cur.vy).toBe(0);
        expect(cur.moving).toBe(false);
    });

    it("ignores 1px micro-jitter without introducing false velocity overshoot", () => {
        const tracker = createMotionTracker();
        tracker.sample(200, 200, 1000);
        const m = tracker.sample(201, 200, 1016);
        expect(m.vx).toBe(0);
        expect(m.vy).toBe(0);
    });

    it("aligns moving-window and stationary-window physical screen coordinates coherently", () => {
        const win1Shape = { x: 0, y: 0, w: 1200, h: 900, cx: 600, cy: 450 };
        const win2Shape = { x: 400, y: 300, w: 500, h: 500, cx: 650, cy: 550 };
        const now = 50000;
        const motion2 = { vx: 2000, vy: -1000, at: now };

        const wins = [
            { id: 1, shape: win1Shape, motion: { vx: 0, vy: 0, at: now } },
            { id: 2, shape: win2Shape, motion: motion2 }
        ];

        const view1 = buildPredictedScene(wins, 1, win1Shape, wins[0].motion, now, DEFAULT_LEAD_MS);
        const view2 = buildPredictedScene(wins, 2, win2Shape, motion2, now, DEFAULT_LEAD_MS);

        const c2InWin1 = {
            x: view1.windows[1].shape.cx + view1.sceneOffset.x + win1Shape.x,
            y: view1.windows[1].shape.cy + view1.sceneOffset.y + win1Shape.y
        };
        const c2MonitorTrue = {
            x: win2Shape.cx + 2000 * (DEFAULT_LEAD_MS / 1000),
            y: win2Shape.cy - 1000 * (DEFAULT_LEAD_MS / 1000)
        };
        expect(c2InWin1.x).toBeCloseTo(c2MonitorTrue.x, 4);
        expect(c2InWin1.y).toBeCloseTo(c2MonitorTrue.y, 4);

        const c1InWin2 = {
            x: view2.windows[0].shape.cx + view2.sceneOffset.x + c2MonitorTrue.x - 250,
            y: view2.windows[0].shape.cy + view2.sceneOffset.y + c2MonitorTrue.y - 250
        };
        expect(c1InWin2.x).toBeCloseTo(win1Shape.cx, 4);
        expect(c1InWin2.y).toBeCloseTo(win1Shape.cy, 4);

        const c2LocalInWin2X = view2.windows[1].shape.cx + view2.sceneOffset.x;
        const c1LocalInWin2X = view2.windows[0].shape.cx + view2.sceneOffset.x;
        expect(c2LocalInWin2X - c1LocalInWin2X).toBeCloseTo(c2MonitorTrue.x - win1Shape.cx, 4);

        const staticSnap = projectShape(win2Shape, motion2, now + 150, DEFAULT_LEAD_MS);
        expect(staticSnap.x).toBe(win2Shape.x);
    });
});

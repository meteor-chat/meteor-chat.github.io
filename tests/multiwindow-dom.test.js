import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync, existsSync, readdirSync } from "fs";
import { createMultiwindowApp } from "../src/lab/multiwindow/multiwindow-controller.js";

function createMockCtx() {
    const noop = () => {};
    const gradStub = () => ({ addColorStop: noop });
    return {
        save: noop,
        restore: noop,
        clearRect: noop,
        fillRect: noop,
        beginPath: noop,
        closePath: noop,
        moveTo: noop,
        lineTo: noop,
        rect: noop,
        arc: noop,
        fill: noop,
        stroke: noop,
        translate: noop,
        rotate: noop,
        createLinearGradient: gradStub,
        createRadialGradient: gradStub
    };
}

describe("Multiple Window DOM, Routing & Compliance", () => {
    let app = null;

    beforeEach(() => {
        vi.stubGlobal("requestAnimationFrame", (fn) => setTimeout(fn, 16));
        vi.stubGlobal("cancelAnimationFrame", (id) => clearTimeout(id));
        document.documentElement.innerHTML = readFileSync("multiwindow.html", "utf8");
        window.HTMLCanvasElement.prototype.getContext = function getMock(type) {
            if (type === "2d") return createMockCtx();
            return null;
        };
    });

    afterEach(() => {
        if (app) {
            app.destroy();
            app = null;
        }
        vi.unstubAllGlobals();
    });

    it("verifies lab routing and page parity", () => {
        const catalog = readFileSync("src/core/catalog.js", "utf8");
        expect(catalog).toContain('href: "/multiwindow"');
        expect(catalog).toContain("Multiple Window 3D");

        const notFoundHtml = readFileSync("404.html", "utf8");
        expect(notFoundHtml).toContain("./src/core/not-found-boot.js");
        const notFoundBoot = readFileSync("src/core/not-found-boot.js", "utf8");
        expect(notFoundBoot).toContain('"/multiwindow"');
        expect(notFoundBoot).toContain('"/lab/multiwindow"');

        expect(existsSync("multiwindow.html")).toBe(true);
        expect(existsSync("multiwindow/index.html")).toBe(true);
        const htmlA = readFileSync("multiwindow.html", "utf8");
        const htmlB = readFileSync("multiwindow/index.html", "utf8");
        expect(htmlA).toBe(htmlB);
    });

    it("initializes app with default wormhole geometry and handles controls", () => {
        app = createMultiwindowApp(document.body);
        expect(app).not.toBeNull();
        expect(app.state.geometryType).toBe("wormhole");
        expect(app.state.theme).toBe("staal");

        const sphereBtn = document.querySelector('[data-multiwindow-geo="sphere"]');
        if (sphereBtn) {
            sphereBtn.click();
            expect(app.state.geometryType).toBe("sphere");
        }

        const themeBtn = document.querySelector("[data-multiwindow-theme]");
        if (themeBtn) {
            themeBtn.click();
            expect(app.state.theme).not.toBe("staal");
        }
    });

    it("enables grab cursor and direct moveTo drag on empty canvas for popup windows", () => {
        const moveToSpy = vi.fn();
        const origOpener = Object.getOwnPropertyDescriptor(window, "opener");
        const origMoveTo = window.moveTo;
        Object.defineProperty(window, "opener", { value: { screenX: 0 }, configurable: true });
        window.moveTo = moveToSpy;

        try {
            app = createMultiwindowApp(document.body);
            const canvas = document.querySelector("[data-multiwindow-canvas]");
            expect(canvas.getAttribute("data-canvas-drag")).toBe("ready");

            const downEv = Object.assign(new window.Event("pointerdown", { bubbles: true }), {
                button: 0, screenX: 300, screenY: 200, pointerId: 1
            });
            canvas.dispatchEvent(downEv);
            expect(canvas.getAttribute("data-canvas-drag")).toBe("active");

            const moveEv = Object.assign(new window.Event("pointermove", { bubbles: true }), {
                screenX: 390, screenY: 260, pointerId: 1
            });
            canvas.dispatchEvent(moveEv);
            expect(moveToSpy).toHaveBeenCalledWith(90, 60);

            const upEv = Object.assign(new window.Event("pointerup", { bubbles: true }), { pointerId: 1 });
            canvas.dispatchEvent(upEv);
            expect(canvas.getAttribute("data-canvas-drag")).toBe("ready");
        } finally {
            window.moveTo = origMoveTo;
            if (origOpener) Object.defineProperty(window, "opener", origOpener);
            else delete window.opener;
        }
    });

    it("satisfies strict file constraints: <= 300 lines, zero comments, zero em-dashes", () => {
        const files = [
            ...readdirSync("src/lab/multiwindow").map((f) => `src/lab/multiwindow/${f}`),
            "styles/multiwindow.css",
            "multiwindow.html",
            "multiwindow/index.html",
            "tests/multiwindow-manager.test.js",
            "tests/multiwindow-math.test.js",
            "tests/multiwindow-motion.test.js",
            "tests/multiwindow-dom.test.js"
        ];
        const slashLineRe = new RegExp("(^|\\s)/" + "/");
        const blockComRe = new RegExp("/" + "\\*");

        for (const filePath of files) {
            const content = readFileSync(filePath, "utf8");
            const lines = content.split(/\r?\n/);
            expect(lines.length).toBeLessThanOrEqual(300);
            expect(content.includes("\u2014")).toBe(false);

            for (let i = 0; i < lines.length; i += 1) {
                const line = lines[i];
                expect(slashLineRe.test(line)).toBe(false);
                expect(blockComRe.test(line)).toBe(false);
                expect(line.includes("<!-" + "-")).toBe(false);
            }
        }
    });
});

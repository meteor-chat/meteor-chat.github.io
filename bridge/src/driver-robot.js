import { writeClipboard } from "./clipboard.js";

export const SCROLL_UNITS = Object.freeze({ win32: 3, darwin: 1, linux: 0.025 });

async function loadRobotjs() {
    try {
        const mod = await import("@jitsi/robotjs");
        return mod.default || mod;
    } catch (err) {
        throw new Error(`robotjs tidak bisa dimuat (${err?.message || err}). Pastikan Node 18+ dan platform didukung (Windows, macOS, Linux X11).`);
    }
}

export async function createRobotDriver({
    platform = process.platform,
    loadRobot = loadRobotjs,
    writeClip = writeClipboard,
    moveScale = 1
} = {}) {
    const robot = await loadRobot();
    robot.setMouseDelay?.(0);
    robot.setKeyboardDelay?.(2);

    const unit = SCROLL_UNITS[platform] ?? 1;
    let moveCarryX = 0;
    let moveCarryY = 0;
    let scrollCarryX = 0;
    let scrollCarryY = 0;

    return {
        name: "robotjs",
        platform,

        getPosition() {
            return robot.getMousePos();
        },

        moveBy(dx, dy) {
            moveCarryX += dx * moveScale;
            moveCarryY += dy * moveScale;
            const stepX = Math.trunc(moveCarryX);
            const stepY = Math.trunc(moveCarryY);
            if (stepX === 0 && stepY === 0) return;
            moveCarryX -= stepX;
            moveCarryY -= stepY;
            const pos = robot.getMousePos();
            robot.moveMouse(pos.x + stepX, pos.y + stepY);
        },

        click(button) {
            robot.mouseClick(button);
        },

        scroll(dx, dy) {
            scrollCarryX += -dx * unit;
            scrollCarryY += -dy * unit;
            const stepX = Math.trunc(scrollCarryX);
            const stepY = Math.trunc(scrollCarryY);
            if (stepX === 0 && stepY === 0) return;
            scrollCarryX -= stepX;
            scrollCarryY -= stepY;
            robot.scrollMouse(stepX, stepY);
        },

        key(name) {
            robot.keyTap(name);
        },

        text(value) {
            robot.typeString(value);
        },

        media(name) {
            robot.keyTap(name);
        },

        async clipboard(value) {
            await writeClip(value, { platform });
        }
    };
}

export function createDryRunDriver(log) {
    const note = (message) => log(`[dry-run] ${message}`);
    return {
        name: "dry-run",
        platform: process.platform,
        getPosition: () => ({ x: 0, y: 0 }),
        moveBy: (dx, dy) => note(`move ${dx},${dy}`),
        click: (button) => note(`click ${button}`),
        scroll: (dx, dy) => note(`scroll ${dx},${dy}`),
        key: (name) => note(`key ${name}`),
        text: (value) => note(`text (${value.length} karakter)`),
        media: (name) => note(`media ${name}`),
        clipboard: async (value) => note(`clipboard (${value.length} karakter)`)
    };
}

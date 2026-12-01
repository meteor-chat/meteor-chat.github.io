export const MIN_VIEWPORT_WIDTH = 960;
export const AURORA_CANVAS_ID = "chat-aurora-bg";
export const CHAT_VIEW_ID = "chat-view";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export function shouldShowAurora({ viewportWidth, chatVisible }) {
    return Boolean(chatVisible) && Number.isFinite(viewportWidth) && viewportWidth >= MIN_VIEWPORT_WIDTH;
}

const defaultLoader = () => import("../math/math-aurora.js");

export function setupChatAurora({ doc = document, win = window, loader = defaultLoader } = {}) {
    const canvas = doc.getElementById(AURORA_CANVAS_ID);
    const chatView = doc.getElementById(CHAT_VIEW_ID);
    if (!canvas || !chatView) return null;

    let controller = null;
    let loading = null;
    let failed = false;
    let destroyed = false;

    const prefersReducedMotion = () => Boolean(win.matchMedia && win.matchMedia(REDUCED_MOTION_QUERY).matches);
    const wanted = () => shouldShowAurora({
        viewportWidth: win.innerWidth,
        chatVisible: !chatView.classList.contains("hidden")
    });
    const hideCanvas = () => canvas.classList.add("hidden");
    const fail = () => {
        failed = true;
        hideCanvas();
    };

    const activate = () => {
        controller.setActive(true);
        if (prefersReducedMotion()) controller.stop();
    };

    const load = () => {
        if (loading) return loading;
        loading = loader()
            .then((mod) => {
                if (destroyed) return;
                const result = mod.initMathAurora(canvas, { menuView: null });
                if (!result) {
                    fail();
                    return;
                }
                controller = result;
                if (wanted()) {
                    if (prefersReducedMotion()) controller.stop();
                } else {
                    controller.setActive(false);
                }
            })
            .catch(fail);
        return loading;
    };

    const evaluate = () => {
        if (destroyed || failed) return;
        if (wanted()) {
            if (!controller) load();
            else if (!controller.isActive()) activate();
        } else if (controller) {
            if (controller.isActive()) controller.setActive(false);
        } else {
            hideCanvas();
        }
    };

    const Observer = win.MutationObserver || (typeof MutationObserver === "function" ? MutationObserver : null);
    const observer = Observer ? new Observer(evaluate) : null;
    if (observer) observer.observe(chatView, { attributes: true, attributeFilter: ["class"] });
    win.addEventListener("resize", evaluate);
    evaluate();

    return {
        refresh: evaluate,
        getController: () => controller,
        whenReady: () => loading || Promise.resolve(),
        destroy() {
            if (destroyed) return;
            destroyed = true;
            if (observer) observer.disconnect();
            win.removeEventListener("resize", evaluate);
            if (controller) controller.destroy();
            controller = null;
            hideCanvas();
        }
    };
}

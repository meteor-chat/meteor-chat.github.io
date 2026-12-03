import { setupCopyController } from "./scan-copy-controller.js";
import { setupRedactController } from "./scan-redact-controller.js";

const VALID_TABS = new Set(["copy", "redact"]);

export function createScanApp(doc = document) {
    const toastLayer = doc.getElementById("scan-toast-layer");
    const tabBtns = [...doc.querySelectorAll(".scan-tab-btn")];
    const panels = {
        copy: doc.getElementById("tab-copy"),
        redact: doc.getElementById("tab-redact")
    };

    function showToast(text) {
        if (!toastLayer) return;
        const node = doc.createElement("div");
        node.className = "scan-toast";
        node.textContent = text;
        toastLayer.appendChild(node);
        setTimeout(() => node.remove(), 3400);
    }

    function activateTab(tabKey) {
        const key = VALID_TABS.has(tabKey) ? tabKey : "copy";
        for (const btn of tabBtns) {
            const active = btn.dataset.tab === key;
            btn.classList.toggle("active", active);
            btn.setAttribute("aria-selected", String(active));
        }
        for (const [k, panel] of Object.entries(panels)) {
            if (panel) panel.classList.toggle("hidden", k !== key);
        }
        if (window.history?.replaceState) {
            window.history.replaceState(null, "", key === "copy" ? "/scan" : `/scan?tab=${key}`);
        }
    }

    for (const btn of tabBtns) {
        btn.addEventListener("click", () => activateTab(btn.dataset.tab));
    }

    const copy = setupCopyController(doc, showToast);
    setupRedactController(doc, showToast);

    const params = new URLSearchParams(window.location.search || "");
    const initialTab = params.get("tab");
    if (initialTab && VALID_TABS.has(initialTab)) {
        activateTab(initialTab);
    }

    scheduleScanPrewarm(() => copy.prewarmPdf?.());

    return { activateTab, showToast };
}

function scheduleScanPrewarm(run) {
    if (typeof window === "undefined") return;
    if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(run, { timeout: 2500 });
    } else {
        setTimeout(run, 900);
    }
}

if (typeof document !== "undefined" && document.getElementById("scan-app")) {
    createScanApp(document);
}

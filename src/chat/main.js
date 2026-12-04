import { setupInputs } from "./input-controls.js";
import { refs } from "../core/dom-refs.js";
import { showError } from "../core/error-view.js";
import { setupCommandPalette } from "../core/command-palette.js";
import { matchToolIntent } from "./intent-router.js";
function startAuroraWhenIdle() {
    const start = () => {
        import("./chat-aurora.js")
            .then(({ setupChatAurora }) => setupChatAurora())
            .catch(() => {});
    };
    if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(start, { timeout: 2000 });
    } else {
        setTimeout(start, 600);
    }
}
async function init() {
    try {
        setupInputs();
        if (refs.cancelBtn) {
            refs.cancelBtn.addEventListener("click", async () => {
                const { cancelEdit } = await import("./edit-mode.js");
                cancelEdit();
            });
        }
        if (refs.stopBtn) {
            refs.stopBtn.addEventListener("click", async () => {
                const { stopGeneration } = await import("./chat-controller.js");
                stopGeneration();
            });
        }
        document.addEventListener("click", async (e) => {
            const btn = e.target.closest(".copy-btn");
            if (!btn) return;
            const { copyCode } = await import("./message-actions.js");
            copyCode(btn);
        });
        const cmdk = setupCommandPalette(document);
        const homeCmdBtn = document.getElementById("home-cmdk-btn");
        const chatCmdBtn = document.getElementById("chat-cmdk-btn");
        if (homeCmdBtn && cmdk) homeCmdBtn.addEventListener("click", () => cmdk.open());
        if (chatCmdBtn && cmdk) chatCmdBtn.addEventListener("click", () => cmdk.open());
        const chatNewBtn = document.getElementById("chat-new-btn");
        if (chatNewBtn) {
            chatNewBtn.addEventListener("click", () => {
                window.location.href = "/";
            });
        }
        const intentHint = document.getElementById("landing-intent-hint");
        if (refs.msgLanding && intentHint) {
            refs.msgLanding.addEventListener("input", () => {
                const hit = matchToolIntent(refs.msgLanding.value);
                if (hit) {
                    intentHint.href = hit.href;
                    intentHint.textContent = `${hit.badge}: Open ${hit.title} ->`;
                    intentHint.classList.remove("hidden");
                } else {
                    intentHint.classList.add("hidden");
                }
            });
        }
        document.querySelectorAll(".starter-chip").forEach((chip) => {
            chip.addEventListener("click", () => {
                if (chip.dataset.href) {
                    window.location.href = chip.dataset.href;
                } else if (chip.dataset.prompt && refs.msgLanding) {
                    refs.msgLanding.value = chip.dataset.prompt;
                    refs.msgLanding.dispatchEvent(new Event("input"));
                    refs.sendLanding?.click();
                }
            });
        });
        startAuroraWhenIdle();
    } catch (e) {
        showError(`Inisialisasi aplikasi gagal: ${e.message}`);
        const landing = document.getElementById("landing") || document.body;
        if (landing.id === "landing") landing.textContent = "";
        const errDiv = document.createElement("div");
        errDiv.className = "error-box error-box-fallback";
        errDiv.textContent = e.message + " - Silakan muat ulang halaman.";
        landing.appendChild(errDiv);
    }
}
init();

import { sanitize } from "../core/sanitize.js";

function hasMarkdownLibs() {
    return typeof marked !== "undefined" && typeof marked?.parse === "function"
        && typeof DOMPurify !== "undefined" && typeof DOMPurify?.sanitize === "function";
}

function showPlain(el, text) {
    el.classList.remove("md");
    el.textContent = text;
    return false;
}

const COPY_RESET_MS = 1500;

async function copyText(text) {
    const clip = globalThis.navigator?.clipboard;
    if (!clip || typeof clip.writeText !== "function") throw new Error("Clipboard tidak tersedia.");
    await clip.writeText(text);
}

function addCopyButtons(el) {
    for (const pre of el.querySelectorAll("pre")) {
        if (pre.parentElement?.classList.contains("ag-code-block")) continue;
        const wrap = document.createElement("div");
        wrap.className = "ag-code-block";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ag-copy-btn";
        btn.textContent = "Salin";
        btn.setAttribute("aria-label", "Salin kode");
        btn.addEventListener("click", async () => {
            const code = pre.querySelector("code") || pre;
            try {
                await copyText(code.textContent || "");
                btn.textContent = "Disalin";
            } catch {
                btn.textContent = "Gagal menyalin";
            }
            setTimeout(() => {
                btn.textContent = "Salin";
            }, COPY_RESET_MS);
        });
        pre.replaceWith(wrap);
        wrap.append(btn, pre);
    }
}

export function renderAssistantText(el, text) {
    const value = String(text ?? "");
    if (!hasMarkdownLibs()) return showPlain(el, value);
    try {
        const html = marked.parse(value, { breaks: true, gfm: true });
        if (typeof html !== "string") return showPlain(el, value);
        el.innerHTML = sanitize(html);
        el.classList.add("md");
        addCopyButtons(el);
        return true;
    } catch {
        return showPlain(el, value);
    }
}

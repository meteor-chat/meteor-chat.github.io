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

export function renderAssistantText(el, text) {
    const value = String(text ?? "");
    if (!hasMarkdownLibs()) return showPlain(el, value);
    try {
        const html = marked.parse(value, { breaks: true, gfm: true });
        if (typeof html !== "string") return showPlain(el, value);
        el.innerHTML = sanitize(html);
        el.classList.add("md");
        return true;
    } catch {
        return showPlain(el, value);
    }
}

import { state } from "../core/app-state.js";
import { formatContent } from "./markdown-render.js";
import { copyMessage } from "./message-actions.js";
import { startEdit } from "./edit-mode.js";
import { buildThinkingSummary } from "./thinking-view.js";
function parseTemplate(name) {
    const div = document.createElement('div');
    div.innerHTML = state.templates[name];
    return div.firstElementChild;
}
export function buildUserMsg(msg, index) {
    const el = parseTemplate("tpl-user-msg");
    const bubble = parseTemplate("tpl-user-bubble");
    bubble.innerHTML = formatContent(msg.content, false);
    el.appendChild(bubble);
    const actions = parseTemplate("tpl-user-actions");
    actions.querySelector(".btn-copy").addEventListener("click", () => copyMessage(index));
    actions.querySelector(".btn-edit").addEventListener("click", () => startEdit(index));
    el.appendChild(actions);
    return el;
}
export function buildAssistantMsg(msg, index, isLast) {
    const el = parseTemplate("tpl-assistant-msg");
    const content = el.querySelector(".msg-assistant-content");
    if (isLast) { const oldTarget = document.getElementById("streaming-target"); if (oldTarget) oldTarget.removeAttribute("id"); content.id = "streaming-target"; }
    content.innerHTML = formatContent(msg.content, true);
    if (msg.thinking) el.insertBefore(buildThinkingSummary(document, msg.thinking), content);
    const btn = el.querySelector(".btn-copy");
    if (isLast && state.isLoading) {
        btn.classList.add("hidden");
    }
    btn.addEventListener("click", () => copyMessage(index));
    return el;
}
export function buildTyping() {
    return parseTemplate("tpl-typing");
}
export function buildThinking() {
    return parseTemplate("tpl-thinking");
}
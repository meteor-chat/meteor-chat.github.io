import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "fs";
import { STEP_LABELS, buildThinkingSummary, createThinkingTracker, formatSeconds, updateThinkingPanel } from "../src/chat/thinking-view.js";
import { trimMessages } from "../src/chat/history.js";
import { state } from "../src/core/app-state.js";

vi.mock("../src/chat/markdown-render.js", () => ({ formatContent: (text) => String(text) }));
vi.mock("../src/core/view-switch.js", () => ({ showChatView: () => { state.currentView = "chat"; }, showLanding: () => { state.currentView = "landing"; } }));

function clock(start = 0) {
    let t = start;
    return { now: () => t, advance: (ms) => { t += ms; } };
}

function loadTemplates() {
    for (const name of ["tpl-assistant-msg", "tpl-thinking", "tpl-user-msg", "tpl-user-bubble", "tpl-user-actions", "tpl-typing"]) {
        state.templates[name] = readFileSync(`templates/${name}.html`, "utf8");
    }
}

describe("thinking tracker", () => {
    it("formats elapsed time in Indonesian units", () => {
        expect(formatSeconds(0)).toBe("0 dtk");
        expect(formatSeconds(41.9)).toBe("41 dtk");
        expect(formatSeconds(60)).toBe("1 mnt");
        expect(formatSeconds(83)).toBe("1 mnt 23 dtk");
        expect(formatSeconds(-5)).toBe("0 dtk");
    });

    it("collects unique stage labels in order and records retries", () => {
        const c = clock();
        const t = createThinkingTracker({ now: c.now });
        t.start();
        t.progress("understand");
        t.progress("understand");
        t.progress("explore");
        t.progress("understand");
        t.progress(null);
        t.retry(false);
        t.retry(false);
        t.progress("explore");
        t.retry(true);
        t.progress("bogus");
        c.advance(23500);
        expect(t.snapshot()).toEqual({
            seconds: 23,
            steps: [STEP_LABELS.understand, STEP_LABELS.explore, STEP_LABELS.retry, STEP_LABELS.simplify]
        });
        expect(t.finish()).toEqual({ seconds: 24, steps: t.snapshot().steps });
    });

    it("drops answers that took under two seconds even when a stage was reported", () => {
        const c = clock();
        const quick = createThinkingTracker({ now: c.now });
        quick.start();
        c.advance(1500);
        expect(quick.finish()).toBeNull();
        const greeting = createThinkingTracker({ now: c.now });
        greeting.start();
        greeting.progress("understand");
        c.advance(1900);
        expect(greeting.finish()).toBeNull();
        const thought = createThinkingTracker({ now: c.now });
        thought.start();
        thought.progress("understand");
        c.advance(2000);
        expect(thought.finish()).toEqual({ seconds: 2, steps: [STEP_LABELS.understand] });
        const slow = createThinkingTracker({ now: c.now });
        slow.start();
        c.advance(2600);
        expect(slow.finish()).toEqual({ seconds: 3, steps: [] });
    });

    it("never stores model or provider words in the step labels", () => {
        for (const label of Object.values(STEP_LABELS)) expect(label).not.toMatch(/model|provider|server|api/i);
    });
});

describe("thinking panel DOM", () => {
    beforeEach(() => {
        document.body.innerHTML = "";
        loadTemplates();
    });

    it("ships a comment free details template with the live parts", () => {
        const html = readFileSync("templates/tpl-thinking.html", "utf8");
        expect(html).not.toContain("<!--");
        const host = document.createElement("div");
        host.innerHTML = html;
        const panel = host.firstElementChild;
        expect(panel.tagName).toBe("DETAILS");
        expect(panel.id).toBe("thinking-indicator");
        expect(panel.querySelector(".thinking-label")).not.toBeNull();
        expect(panel.querySelector(".thinking-time")).not.toBeNull();
    });

    it("shows the current step and elapsed seconds while live, then a collapsed summary", () => {
        const host = document.createElement("div");
        host.innerHTML = state.templates["tpl-thinking"];
        const panel = host.firstElementChild;
        updateThinkingPanel(panel, { seconds: 23, steps: [STEP_LABELS.understand, STEP_LABELS.explore] }, true);
        expect(panel.classList.contains("is-live")).toBe(true);
        expect(panel.querySelector(".thinking-label").textContent).toBe(STEP_LABELS.explore);
        expect(panel.querySelector(".thinking-time").textContent).toBe("23 dtk");
        const items = panel.querySelectorAll(".thinking-steps li");
        expect([...items].map((li) => li.textContent)).toEqual([STEP_LABELS.understand, STEP_LABELS.explore]);
        expect(items[1].className).toBe("is-current");
        expect(panel.querySelector(".thinking-steps").hidden).toBe(false);
        updateThinkingPanel(panel, { seconds: 41, steps: [STEP_LABELS.understand] }, false);
        expect(panel.classList.contains("is-live")).toBe(false);
        expect(panel.querySelector(".thinking-label").textContent).toBe("Berpikir selama 41 dtk");
        expect(panel.querySelector(".thinking-time").textContent).toBe("");
        expect(panel.open).toBe(false);
    });

    it("treats step text as plain text and copes with an old cached template", () => {
        const panel = buildThinkingSummary(document, { seconds: 5, steps: ["<img src=x onerror=alert(1)>"] });
        expect(panel.querySelector("img")).toBeNull();
        expect(panel.querySelector("li").textContent).toBe("<img src=x onerror=alert(1)>");
        const old = document.createElement("div");
        old.id = "thinking-indicator";
        old.textContent = "Thinking...";
        updateThinkingPanel(old, { seconds: 3, steps: [] }, true);
        expect(old.textContent).toBe("Berpikir · 3 dtk");
        updateThinkingPanel(null, { seconds: 1, steps: [] }, true);
        const empty = buildThinkingSummary(document, { seconds: 2 });
        expect(empty.querySelector(".thinking-steps").hidden).toBe(true);
    });
});

describe("thinking panel in the chat", () => {
    let render;
    let view;

    beforeEach(async () => {
        vi.useFakeTimers();
        document.body.innerHTML = '<div id="landing"></div><div id="chat-view" class="hidden"><div id="chat-messages"><div id="conversation"></div></div></div>';
        loadTemplates();
        const refs = (await import("../src/core/dom-refs.js")).refs;
        refs.conversationEl = document.getElementById("conversation");
        refs.chatMessagesEl = document.getElementById("chat-messages");
        render = await import("../src/chat/chat-render.js");
        view = await import("../src/chat/message-view.js");
        state.messages = [];
        state.isLoading = false;
    });

    afterEach(() => {
        vi.useRealTimers();
        state.messages = [];
    });

    it("ticks every second, follows progress events, and removes itself when the answer starts", () => {
        const live = render.startLiveThinking();
        const panel = () => document.getElementById("thinking-indicator");
        expect(panel().querySelector(".thinking-label").textContent).toBe("Berpikir");
        vi.advanceTimersByTime(3000);
        expect(panel().querySelector(".thinking-time").textContent).toBe("3 dtk");
        live.onProgress({ type: "thinking", chars: 900, stage: "explore" });
        live.onProgress({ type: "retry", simplified: true });
        live.onProgress(null);
        expect(panel().querySelector(".thinking-label").textContent).toBe(STEP_LABELS.simplify);
        const summary = live.finish();
        expect(summary).toEqual({ seconds: 3, steps: [STEP_LABELS.explore, STEP_LABELS.simplify] });
        expect(panel()).toBeNull();
        live.onProgress({ type: "thinking", stage: "verify" });
        live.stop();
        vi.advanceTimersByTime(5000);
        expect(document.getElementById("thinking-indicator")).toBeNull();
    });

    it("renders the saved summary above the answer and keeps it after a full rebuild", () => {
        const msg = { role: "assistant", content: "Jawaban", thinking: { seconds: 41, steps: [STEP_LABELS.verify] } };
        const el = view.buildAssistantMsg(msg, 1, true);
        const first = el.firstElementChild;
        expect(first.classList.contains("thinking-panel")).toBe(true);
        expect(first.nextElementSibling.classList.contains("msg-assistant-content")).toBe(true);
        expect(first.querySelector(".thinking-label").textContent).toBe("Berpikir selama 41 dtk");
        state.messages = [{ role: "user", content: "soal" }, msg];
        render.renderChat();
        state.messages = [{ role: "user", content: "soal" }];
        render.renderChat();
        state.messages = [{ role: "user", content: "soal" }, msg];
        render.renderChat();
        expect(document.querySelectorAll("#conversation .thinking-panel")).toHaveLength(1);
        expect(view.buildAssistantMsg({ role: "assistant", content: "x" }, 0, false).querySelector(".thinking-panel")).toBeNull();
    });

    it("never sends the thinking summary back to the server", () => {
        const sent = trimMessages([
            { role: "user", content: "soal" },
            { role: "assistant", content: "jawab", thinking: { seconds: 9, steps: ["a"] } },
            { role: "user", content: "lagi" }
        ]);
        expect(sent).toHaveLength(3);
        for (const m of sent) expect(m).not.toHaveProperty("thinking");
        expect(sent[1]).toEqual({ role: "assistant", content: "jawab" });
    });
});

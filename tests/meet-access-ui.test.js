import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "fs";
import { MeetAccessUI, describeAccess } from "../src/meet/meet-access-ui.js";
import { MeetUI } from "../src/meet/meet-ui.js";

const MEET_HTML = readFileSync("meet.html", "utf8");
const NEW_IDS = [
    "meet-gate",
    "meet-gate-pin-form",
    "meet-gate-pin-input",
    "meet-gate-cancel-btn",
    "meet-access-badge",
    "meet-access-panel",
    "meet-access-pin-form",
    "meet-knock-panel",
    "meet-knock-list",
    "ctrl-people-badge"
];

function mount() {
    document.documentElement.innerHTML = MEET_HTML.replace(/^<!doctype html>/i, "");
    const accessUi = new MeetAccessUI(document);
    const handlers = {
        onSubmitPin: vi.fn(),
        onCancel: vi.fn(),
        onSetMode: vi.fn(),
        onAdmit: vi.fn(),
        onDeny: vi.fn()
    };
    accessUi.bind(handlers);
    return { accessUi, handlers };
}

const $ = (id) => document.getElementById(id);
const modeBtn = (mode) => document.querySelector(`.meet-access-mode[data-mode="${mode}"]`);
const submit = (form) => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

describe("meet access markup", () => {
    it("ships every access element in both meet.html and meet/index.html", () => {
        const sub = readFileSync("meet/index.html", "utf8");
        expect(sub).toBe(MEET_HTML);
        for (const id of NEW_IDS) expect(MEET_HTML, id).toContain(`id="${id}"`);
        expect(MEET_HTML).toContain('src="./src/meet/meet-app.js"');
    });
});

describe("MeetAccessUI host controls", () => {
    let ctx;
    beforeEach(() => {
        ctx = mount();
    });

    it("describes each access mode in plain language", () => {
        expect(describeAccess("open", true)).toContain("langsung masuk");
        expect(describeAccess("pin", false)).toContain("PIN");
        expect(describeAccess("approval", true)).toContain("Anda izinkan");
        expect(describeAccess("approval", false)).toContain("host mengizinkan");
    });

    it("enables mode buttons only for the host and marks the active mode", () => {
        ctx.accessUi.setAccess({ access: "approval", isHost: true });
        expect(modeBtn("open").disabled).toBe(false);
        expect(modeBtn("approval").getAttribute("aria-pressed")).toBe("true");
        expect(modeBtn("open").getAttribute("aria-pressed")).toBe("false");
        expect($("meet-access-hint").textContent).toBe("Anda host ruang ini.");

        ctx.accessUi.setAccess({ access: "pin", isHost: false, hostName: "Budi" });
        expect(modeBtn("open").disabled).toBe(true);
        expect(modeBtn("pin").disabled).toBe(true);
        expect($("meet-access-hint").textContent).toBe("Diatur oleh host: Budi");
    });

    it("shows a header badge only when the room is locked", () => {
        ctx.accessUi.setAccess({ access: "open", isHost: true });
        expect($("meet-access-badge").classList.contains("hidden")).toBe(true);
        ctx.accessUi.setAccess({ access: "pin", isHost: true });
        expect($("meet-access-badge").classList.contains("hidden")).toBe(false);
        expect($("meet-access-badge").textContent.trim()).toBe("PIN");
        ctx.accessUi.setAccess({ access: "approval", isHost: false });
        expect($("meet-access-badge").textContent.trim()).toBe("Persetujuan");
    });

    it("sends open and approval immediately but asks for a PIN first", () => {
        ctx.accessUi.setAccess({ access: "open", isHost: true });
        modeBtn("approval").click();
        expect(ctx.handlers.onSetMode).toHaveBeenCalledWith("approval");

        modeBtn("pin").click();
        expect(ctx.handlers.onSetMode).toHaveBeenCalledTimes(1);
        expect($("meet-access-pin-form").classList.contains("hidden")).toBe(false);

        $("meet-access-pin-input").value = "12";
        submit($("meet-access-pin-form"));
        expect(ctx.handlers.onSetMode).toHaveBeenCalledTimes(1);
        expect($("meet-access-status").classList.contains("error")).toBe(true);

        $("meet-access-pin-input").value = "482913";
        submit($("meet-access-pin-form"));
        expect(ctx.handlers.onSetMode).toHaveBeenLastCalledWith("pin", "482913");
        expect($("meet-access-pin-input").value).toBe("");
        expect($("meet-access-pin-form").classList.contains("hidden")).toBe(true);
    });

    it("does not resend the current mode and ignores clicks from non hosts", () => {
        ctx.accessUi.setAccess({ access: "open", isHost: true });
        modeBtn("open").click();
        expect(ctx.handlers.onSetMode).not.toHaveBeenCalled();

        ctx.accessUi.setAccess({ access: "open", isHost: false });
        modeBtn("approval").disabled = false;
        modeBtn("approval").click();
        expect(ctx.handlers.onSetMode).not.toHaveBeenCalled();
    });
});

describe("MeetAccessUI waiting room list", () => {
    it("renders knocks as plain text with admit and deny actions for the host", () => {
        const { accessUi, handlers } = mount();
        accessUi.setAccess({ access: "approval", isHost: true });
        accessUi.renderKnocks([
            { id: "k1", name: "<img src=x onerror=alert(1)>", device: "mobile" },
            { id: "k2", name: "Sari", device: "desktop" }
        ]);
        const items = document.querySelectorAll(".meet-knock-item");
        expect(items).toHaveLength(2);
        expect($("meet-knock-list").querySelector("img")).toBeNull();
        expect(items[0].textContent).toContain("<img src=x onerror=alert(1)>");
        expect($("meet-knock-count").textContent).toBe("2");
        expect($("meet-knock-panel").classList.contains("hidden")).toBe(false);
        expect($("ctrl-people-badge").textContent).toBe("2");
        expect($("ctrl-people-badge").classList.contains("hidden")).toBe(false);

        items[1].querySelector('[data-action="admit"]').click();
        expect(handlers.onAdmit).toHaveBeenCalledWith("k2");
        items[0].querySelector('[data-action="deny"]').click();
        expect(handlers.onDeny).toHaveBeenCalledWith("k1");
    });

    it("hides the list and badge when nobody is waiting or the viewer is not host", () => {
        const { accessUi } = mount();
        accessUi.setAccess({ access: "approval", isHost: false });
        accessUi.renderKnocks([{ id: "k1", name: "Sari", device: "desktop" }]);
        expect(document.querySelectorAll(".meet-knock-item")).toHaveLength(0);
        expect($("meet-knock-panel").classList.contains("hidden")).toBe(true);
        expect($("ctrl-people-badge").classList.contains("hidden")).toBe(true);
    });
});

describe("MeetAccessUI join gate", () => {
    it("asks for a PIN, validates it locally, and reports a wrong PIN", () => {
        const { accessUi, handlers } = mount();
        accessUi.showGate("pin", "K7M-4PX");
        expect($("meet-gate").classList.contains("hidden")).toBe(false);
        expect($("meet-gate-pin-form").classList.contains("hidden")).toBe(false);
        expect($("meet-gate-room").textContent).toBe("K7M-4PX");
        expect(accessUi.isGateOpen()).toBe(true);

        $("meet-gate-pin-input").value = "abc";
        submit($("meet-gate-pin-form"));
        expect(handlers.onSubmitPin).not.toHaveBeenCalled();
        expect($("meet-gate-error").classList.contains("hidden")).toBe(false);

        $("meet-gate-pin-input").value = "4321";
        submit($("meet-gate-pin-form"));
        expect(handlers.onSubmitPin).toHaveBeenCalledWith("4321");
        expect($("meet-gate-pin-btn").disabled).toBe(true);

        accessUi.showGateError("PIN salah. Coba lagi.");
        expect($("meet-gate-error").textContent).toBe("PIN salah. Coba lagi.");
        expect($("meet-gate-pin-btn").disabled).toBe(false);
        expect($("meet-gate-pin-input").value).toBe("");
    });

    it("shows a waiting state without a PIN field and lets the guest cancel", () => {
        const { accessUi, handlers } = mount();
        accessUi.showGate("approval", "K7M-4PX");
        expect($("meet-gate-pin-form").classList.contains("hidden")).toBe(true);
        expect($("meet-gate-title").textContent).toBe("Menunggu izin host");
        $("meet-gate-cancel-btn").click();
        expect(handlers.onCancel).toHaveBeenCalledTimes(1);
        accessUi.hideGate();
        expect($("meet-gate").classList.contains("hidden")).toBe(true);
        expect(accessUi.isGateOpen()).toBe(false);
    });
});

describe("MeetUI people list host marker", () => {
    it("labels the host and the local user in text", () => {
        mount();
        const ui = new MeetUI(document);
        ui.hostId = "h1";
        ui.renderPeopleList([
            { id: "me", name: "Aarif", mic: true, cam: true },
            { id: "h1", name: "Budi", mic: false, cam: false }
        ], "me");
        const names = [...document.querySelectorAll(".meet-person-name")].map((n) => n.textContent);
        expect(names).toEqual(["Aarif (Anda)", "Budi (Host)"]);
        expect(document.querySelectorAll(".ri-vip-crown-line")).toHaveLength(1);
    });
});

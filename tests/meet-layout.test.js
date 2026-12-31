import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "fs";
import {
    LAYOUT_STORAGE_KEY,
    DEFAULT_LAYOUT,
    normalizeLayout,
    loadLayoutPrefs,
    saveLayoutPrefs,
    filterVisibleParticipants,
    resolveEffectiveLayout,
    pickSpotlightPeerId,
    MeetLayoutUI
} from "../src/meet/meet-layout.js";
import { MeetUI } from "../src/meet/meet-ui.js";

const MEET_HTML = readFileSync("meet.html", "utf8");
const { KeyboardEvent } = globalThis;

function makeMemoryStorage() {
    const map = new Map();
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => map.set(k, String(v))
    };
}

describe("meet layout markup & parity", () => {
    it("ships the Adjust view button and modal identically in meet.html and meet/index.html", () => {
        const sub = readFileSync("meet/index.html", "utf8");
        expect(sub).toBe(MEET_HTML);
        for (const id of [
            "ctrl-layout-btn",
            "meet-layout-modal",
            "meet-layout-close",
            "meet-layout-tiles",
            "meet-layout-tiles-value",
            "meet-layout-hide-novideo"
        ]) {
            expect(MEET_HTML, id).toContain(`id="${id}"`);
        }
        for (const mode of ["auto", "tiled", "spotlight", "sidebar"]) {
            expect(MEET_HTML).toContain(`data-layout-mode="${mode}"`);
        }
    });
});

describe("meet layout helpers", () => {
    it("normalizes and persists preferences safely", () => {
        expect(normalizeLayout(null)).toEqual(DEFAULT_LAYOUT);
        expect(normalizeLayout({ mode: "bogus", maxTiles: 99, hideNoVideo: 1 })).toEqual({
            mode: "auto",
            maxTiles: 8,
            hideNoVideo: true
        });
        expect(normalizeLayout({ mode: "sidebar", maxTiles: 3, hideNoVideo: false })).toEqual({
            mode: "sidebar",
            maxTiles: 4,
            hideNoVideo: false
        });
        expect(normalizeLayout({ mode: "tiled", maxTiles: 1, hideNoVideo: false }).maxTiles).toBe(2);

        const storage = makeMemoryStorage();
        saveLayoutPrefs({ mode: "spotlight", maxTiles: 6, hideNoVideo: true }, storage);
        expect(JSON.parse(storage.getItem(LAYOUT_STORAGE_KEY))).toEqual({
            mode: "spotlight",
            maxTiles: 6,
            hideNoVideo: true
        });
        expect(loadLayoutPrefs(storage)).toEqual({
            mode: "spotlight",
            maxTiles: 6,
            hideNoVideo: true
        });
    });

    it("resolves effective layout for auto, tiled, spotlight, sidebar, board, and screen", () => {
        expect(resolveEffectiveLayout({ mode: "tiled", participantCount: 4, hasPinned: true })).toMatchObject({
            effective: "tiled",
            useSpotlight: false,
            useStrip: false,
            sidebarMode: false,
            hideStrip: false
        });
        expect(resolveEffectiveLayout({ mode: "spotlight", participantCount: 4 })).toMatchObject({
            effective: "spotlight",
            useSpotlight: true,
            useStrip: false,
            hideStrip: true
        });
        expect(resolveEffectiveLayout({ mode: "sidebar", participantCount: 4 })).toMatchObject({
            effective: "sidebar",
            useSpotlight: true,
            useStrip: true,
            sidebarMode: true,
            hideStrip: false
        });
        expect(resolveEffectiveLayout({ mode: "auto", participantCount: 4, hasPinned: false })).toMatchObject({
            effective: "tiled",
            useSpotlight: false
        });
        expect(resolveEffectiveLayout({ mode: "auto", participantCount: 4, hasPinned: true })).toMatchObject({
            effective: "spotlight-strip",
            useSpotlight: true,
            useStrip: true
        });
        expect(resolveEffectiveLayout({ mode: "spotlight", stageMode: "board", participantCount: 4 })).toMatchObject({
            effective: "board",
            useSpotlight: false,
            useStrip: true
        });
    });

    it("filters participants without video with safe fallback when everyone has video off", () => {
        const list = [
            { id: "p1", name: "A", cam: false, screen: false },
            { id: "p2", name: "B", cam: true, screen: false },
            { id: "p3", name: "C", cam: false, screen: true }
        ];
        expect(filterVisibleParticipants({ participants: list, hideNoVideo: false })).toHaveLength(3);
        expect(filterVisibleParticipants({ participants: list, hideNoVideo: true }).map((p) => p.id)).toEqual(["p2", "p3"]);
        expect(filterVisibleParticipants({ participants: list, hideNoVideo: true, pinnedId: "p1" }).map((p) => p.id)).toEqual(["p1", "p2", "p3"]);

        const allOff = [
            { id: "p1", name: "A", cam: false, screen: false },
            { id: "p2", name: "B", cam: false, screen: false }
        ];
        expect(filterVisibleParticipants({ participants: allOff, hideNoVideo: true })).toHaveLength(2);
    });

    it("picks spotlight target by screen share > pin > speaking > other peer > self", () => {
        const list = [
            { id: "self", name: "Me" },
            { id: "a", name: "A" },
            { id: "b", name: "B" }
        ];
        expect(pickSpotlightPeerId({ participants: list, selfId: "self" })).toBe("a");
        expect(pickSpotlightPeerId({ participants: list, selfId: "self", speakingIds: new Set(["b"]) })).toBe("b");
        expect(pickSpotlightPeerId({ participants: list, selfId: "self", pinnedId: "self", speakingIds: new Set(["b"]) })).toBe("self");
        expect(pickSpotlightPeerId({ participants: list, selfId: "self", pinnedId: "self", screenSharerId: "a" })).toBe("a");
    });
});

describe("MeetLayoutUI modal & MeetUI integration", () => {
    let storage;
    let onChange;
    let layoutUi;

    beforeEach(() => {
        document.documentElement.innerHTML = MEET_HTML.replace(/^<!doctype html>/i, "");
        storage = makeMemoryStorage();
        onChange = vi.fn();
        layoutUi = new MeetLayoutUI(document, { onChange, storage });
        layoutUi.bind();
    });

    it("opens, switches mode/tiles/toggle, persists, and closes with Escape", () => {
        const trigger = document.getElementById("ctrl-layout-btn");
        trigger.click();
        expect(layoutUi.isOpen()).toBe(true);
        expect(trigger.getAttribute("aria-expanded")).toBe("true");

        document.querySelector('[data-layout-mode="sidebar"]').click();
        expect(layoutUi.getPrefs().mode).toBe("sidebar");
        expect(onChange).toHaveBeenLastCalledWith({ mode: "sidebar", maxTiles: 8, hideNoVideo: false });

        const slider = document.getElementById("meet-layout-tiles");
        slider.value = "4";
        slider.dispatchEvent(new Event("input"));
        expect(document.getElementById("meet-layout-tiles-value").textContent).toBe("4");

        const toggle = document.getElementById("meet-layout-hide-novideo");
        toggle.checked = true;
        toggle.dispatchEvent(new Event("change"));
        expect(loadLayoutPrefs(storage)).toEqual({ mode: "sidebar", maxTiles: 4, hideNoVideo: true });

        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
        expect(layoutUi.isOpen()).toBe(false);
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
    });

    it("applies sidebar, spotlight, and hide-no-video directly inside MeetUI.renderParticipants", () => {
        const ui = new MeetUI(document);
        const participants = [
            { id: "self", name: "Aarif", mic: true, cam: true, screen: false, hand: false },
            { id: "p2", name: "Budi", mic: true, cam: false, screen: false, hand: false },
            { id: "p3", name: "Sari", mic: true, cam: true, screen: false, hand: false }
        ];

        ui.renderParticipants({
            participants,
            streams: new Map(),
            peerStates: new Map(),
            turnConfigured: true,
            selfId: "self",
            pinnedId: null,
            maxParticipants: 8,
            stageMode: "camera",
            layout: { mode: "sidebar", maxTiles: 8, hideNoVideo: false }
        });
        expect(document.getElementById("meet-main-area").classList.contains("layout-sidebar")).toBe(true);
        expect(document.getElementById("meet-spotlight").classList.contains("hidden")).toBe(false);
        expect(document.getElementById("meet-grid").classList.contains("strip-mode")).toBe(true);

        ui.renderParticipants({
            participants,
            streams: new Map(),
            peerStates: new Map(),
            turnConfigured: true,
            selfId: "self",
            pinnedId: null,
            maxParticipants: 8,
            stageMode: "camera",
            layout: { mode: "spotlight", maxTiles: 8, hideNoVideo: true }
        });
        expect(document.getElementById("meet-main-area").classList.contains("layout-sidebar")).toBe(false);
        expect(document.getElementById("meet-grid").classList.contains("hidden")).toBe(true);
        expect(ui.tileMap.get("p2").root.classList.contains("hidden")).toBe(true);
    });
});

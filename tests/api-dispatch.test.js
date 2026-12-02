import { describe, it, expect } from "vitest";
import * as dispatch from "../src/chat/api/api-dispatch.js";

const { createTwoTierTimeoutSignal } = dispatch;

describe("api-dispatch", () => {
    it("no longer ships model ranking or selection to the browser", () => {
        expect(dispatch.rankModelsByIntent).toBeUndefined();
        expect(dispatch.selectModels).toBeUndefined();
        expect(Object.keys(dispatch).sort()).toEqual(["MODEL_COOLDOWN", "createModelHealth", "createTwoTierTimeoutSignal"]);
    });

    it("createTwoTierTimeoutSignal initializes and clears without error", () => {
        const { signal, resetTimeout, clear } = createTwoTierTimeoutSignal(8000, 15000);
        expect(signal.aborted).toBe(false);
        resetTimeout();
        expect(signal.aborted).toBe(false);
        clear();
    });

    it("createTwoTierTimeoutSignal respects parent signal abort", () => {
        const parent = new AbortController();
        const { signal } = createTwoTierTimeoutSignal(8000, 15000, parent.signal);
        expect(signal.aborted).toBe(false);
        parent.abort(new Error("User stopped"));
        expect(signal.aborted).toBe(true);
    });
});

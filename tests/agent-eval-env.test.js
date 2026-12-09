import { describe, it, expect } from "vitest";
import { checkRuntime, loadEvalEnv, maskKey } from "../evals/lib/eval-env.js";

const SECRET_GROQ = "gsk_live_abcdefghijklmnopqrstuvwxyz0123";
const SECRET_OR = "sk-or-v1-zyxwvutsrqponmlkjihgfedcba9876";
const SECRET_MIDTRANS = "Mid-server-SUPERSECRET";

const DEV_VARS = [
    `GROQ_API_KEYS=${SECRET_GROQ},gsk_second_key_00000000000000`,
    `OPENROUTER_API_KEY=${SECRET_OR}`,
    `MIDTRANS_SERVER_KEY=${SECRET_MIDTRANS}`,
    "ALLOWED_ORIGINS=https://x.example",
    "GEMINI_API_KEYS=",
    ""
].join("\n");

const reader = (text) => () => text;

describe("loadEvalEnv", () => {
    it("keeps only provider key names from the whitelist", () => {
        const before = JSON.stringify(process.env);
        const { env, providers } = loadEvalEnv({ file: ".dev.vars", readFile: reader(DEV_VARS) });
        expect(Object.keys(env).sort()).toEqual(["GROQ_API_KEYS", "OPENROUTER_API_KEY"]);
        expect(env.MIDTRANS_SERVER_KEY).toBeUndefined();
        expect(env.ALLOWED_ORIGINS).toBeUndefined();
        expect(providers).toEqual([
            { name: "groq", keys: 2 },
            { name: "openrouter", keys: 1 }
        ]);
        expect(JSON.stringify(process.env)).toBe(before);
        expect(process.env.GROQ_API_KEYS).toBeUndefined();
    });

    it("filters to one provider with a profile", () => {
        const { env, providers } = loadEvalEnv({ readFile: reader(DEV_VARS), profile: "openrouter" });
        expect(Object.keys(env)).toEqual(["OPENROUTER_API_KEY"]);
        expect(providers).toEqual([{ name: "openrouter", keys: 1 }]);
    });

    it("fails with clear messages that never contain key values", () => {
        const missing = () => loadEvalEnv({
            file: "nope/.dev.vars",
            readFile: () => {
                throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
            }
        });
        expect(missing).toThrow(/tidak ditemukan.*nope\/\.dev\.vars/);

        let msg = "";
        try {
            loadEvalEnv({ readFile: reader(DEV_VARS), profile: "zai" });
        } catch (err) {
            msg = err.message;
        }
        expect(msg).toMatch(/Tidak ada API key.*zai/);
        for (const secret of [SECRET_GROQ, SECRET_OR, SECRET_MIDTRANS]) expect(msg).not.toContain(secret);

        expect(() => loadEvalEnv({ readFile: reader(DEV_VARS), profile: "cf" })).toThrow(/Profil tidak dikenal: cf/);
        expect(() => loadEvalEnv({ readFile: reader("MIDTRANS_SERVER_KEY=x\n") })).toThrow(/Tidak ada API key/);
    });
});

describe("maskKey", () => {
    it("shows only a short prefix and the length", () => {
        expect(maskKey(SECRET_GROQ)).toBe(`gsk_***(${SECRET_GROQ.length})`);
        expect(maskKey(SECRET_GROQ)).not.toContain(SECRET_GROQ.slice(4, 10));
        expect(maskKey("abc")).toBe("***(3)");
        expect(maskKey("")).toBe("***(0)");
    });
});

describe("checkRuntime", () => {
    it("reports node, permission, test isolation, typescript, and git support", () => {
        const info = checkRuntime({ gitVersion: () => "git version 2.50.0" });
        expect(info.node).toBe(process.version);
        expect(typeof info.nodeOk).toBe("boolean");
        expect(typeof info.permission).toBe("boolean");
        expect(typeof info.testIsolation).toBe("boolean");
        expect(typeof info.typescript).toBe("boolean");
        expect(info.git).toBe("git version 2.50.0");
        const noGit = checkRuntime({ gitVersion: () => { throw new Error("not found"); } });
        expect(noGit.git).toBeNull();
    });
});

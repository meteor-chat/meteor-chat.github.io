import { describe, it, expect } from "vitest";
import { METEOR_AGENT_PROMPT, METEOR_IDENTITY_GUARD, withMeteorPrompt } from "../worker/meteor-prompt.js";
import { AGENT_TOOL_DEFINITIONS } from "../src/agent/agent-tools.js";

const toolDescription = (name) => AGENT_TOOL_DEFINITIONS.find((t) => t.function.name === name).function.description;

describe("meteor agent system prompt", () => {
    it("keeps the identity guard and stays short enough for small context providers", () => {
        expect(METEOR_AGENT_PROMPT.startsWith(METEOR_IDENTITY_GUARD)).toBe(true);
        expect(METEOR_AGENT_PROMPT.length).toBeLessThan(2000);
        expect(METEOR_AGENT_PROMPT.includes("\u2014")).toBe(false);
    });

    it("asks the agent to answer in the user's language and to clarify before editing", () => {
        expect(METEOR_AGENT_PROMPT).toMatch(/bahasa yang sama dengan pesan terakhir pengguna/i);
        expect(METEOR_AGENT_PROMPT).toMatch(/ambigu/i);
        expect(METEOR_AGENT_PROMPT).toMatch(/tanpa write_file, patch_file, atau run_command/);
    });

    it("tells the agent to reuse history instead of listing files every turn", () => {
        expect(METEOR_AGENT_PROMPT).toMatch(/riwayat/i);
        expect(METEOR_AGENT_PROMPT).toContain("[Aktivitas tool]");
        expect(METEOR_AGENT_PROMPT).toMatch(/jangan mengulang list_files atau read_file/i);
    });

    it("explains patch_file versus write_file and the read_file line prefix", () => {
        expect(METEOR_AGENT_PROMPT).toMatch(/write_file hanya untuk file baru/i);
        expect(METEOR_AGENT_PROMPT).toMatch(/awalan nomor baris/i);
    });

    it("forbids made-up output and asks for a short Markdown answer without pasting whole files", () => {
        expect(METEOR_AGENT_PROMPT).toMatch(/jangan pernah mengarang/i);
        expect(METEOR_AGENT_PROMPT).toMatch(/Markdown/);
        expect(METEOR_AGENT_PROMPT).toMatch(/tanpa menempel isi file lengkap/i);
    });

    it("tells the agent to preview static pages itself and fix blank or broken results", () => {
        expect(METEOR_AGENT_PROMPT).toContain("preview_html");
        expect(METEOR_AGENT_PROMPT).toMatch(/blank, ada errors, atau missing, perbaiki lalu panggil preview_html lagi/);
        expect(METEOR_AGENT_PROMPT).toMatch(/Setelah membuat atau mengubah halaman web statis/);
        expect(METEOR_AGENT_PROMPT).toMatch(/setiap file yang dirujuk HTML benar-benar dibuat/);
        expect(METEOR_AGENT_PROMPT.length).toBeLessThan(2000);
    });

    it("is prepended to the client system message on the agent route", () => {
        const out = withMeteorPrompt([{ role: "system", content: "Workspace aktif: X" }, { role: "user", content: "hai" }], "agent");
        expect(out[0].content).toBe(`${METEOR_AGENT_PROMPT}\n\nWorkspace aktif: X`);
    });
});

describe("meteor agent tool descriptions", () => {
    it("warns that read_file lines carry a number prefix", () => {
        expect(toolDescription("read_file")).toMatch(/"N: "/);
        expect(toolDescription("read_file")).toMatch(/patch_file/);
    });

    it("limits write_file to new files or explicit full rewrites", () => {
        expect(toolDescription("write_file")).toMatch(/new file/i);
        expect(toolDescription("write_file")).toMatch(/patch_file/);
    });
});

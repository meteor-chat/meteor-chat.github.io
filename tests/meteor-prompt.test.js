import { describe, it, expect } from "vitest";
import { METEOR_SYSTEM_PROMPT } from "../worker/meteor-prompt.js";

const count = (text, part) => text.split(part).length - 1;

describe("METEOR_SYSTEM_PROMPT", () => {
    it("states the identity rule once", () => {
        expect(METEOR_SYSTEM_PROMPT).toContain("Kamu Meteor");
        expect(count(METEOR_SYSTEM_PROMPT, "Jangan pernah menyebut nama model dasar")).toBe(1);
    });

    it("names the forbidden LaTeX delimiters with single backslashes", () => {
        expect(METEOR_SYSTEM_PROMPT).toContain(String.raw`\[ \]`);
        expect(METEOR_SYSTEM_PROMPT).toContain(String.raw`\( \)`);
        expect(METEOR_SYSTEM_PROMPT).not.toContain(String.raw`\\[`);
        expect(METEOR_SYSTEM_PROMPT).not.toContain(String.raw`\\(`);
    });

    it("keeps one navigation sentence instead of the full feature list", () => {
        expect(METEOR_SYSTEM_PROMPT).not.toContain("Website Meteor memiliki laboratorium");
        expect(METEOR_SYSTEM_PROMPT).not.toContain("/scan (");
        for (const path of ["/tools", "/learn", "/explore", "/think", "/lab"]) {
            expect(METEOR_SYSTEM_PROMPT).toContain(path);
        }
    });

    it("scales math explanations to difficulty and limits side notes", () => {
        expect(METEOR_SYSTEM_PROMPT).toContain("secukupnya sesuai tingkat kesulitan");
        expect(METEOR_SYSTEM_PROMPT).toContain("paling relevan secara singkat");
        expect(METEOR_SYSTEM_PROMPT).not.toContain("jabarkan penjelasan secara terstruktur sebelum solusi akhir");
    });

    it("checks answer uniqueness and handles underdetermined questions", () => {
        expect(METEOR_SYSTEM_PROMPT).toContain("cek keunikannya");
        expect(METEOR_SYSTEM_PROMPT).toContain("alasan itu belum menentukan jawabannya");
        expect(METEOR_SYSTEM_PROMPT).toContain("tidak bisa ditentukan atau tidak ada");
        expect(METEOR_SYSTEM_PROMPT).toContain("pengguna tidak mewajibkan memilih salah satu opsi");
        expect(METEOR_SYSTEM_PROMPT).toContain("versi soal yang paling mungkin dimaksud");
    });

    it("defines the reply language for formula-only or code-only messages", () => {
        expect(METEOR_SYSTEM_PROMPT).toContain("no natural-language body");
        expect(METEOR_SYSTEM_PROMPT).toContain("or in Indonesian if there are none");
    });

    it("contains no em-dash or en-dash", () => {
        expect(METEOR_SYSTEM_PROMPT).not.toContain("\u2014");
        expect(METEOR_SYSTEM_PROMPT).not.toContain("\u2013");
    });

    it("forbids both em-dash and en-dash as sentence punctuation", () => {
        expect(METEOR_SYSTEM_PROMPT).toContain("em-dash (U+2014) dan en-dash (U+2013) sebagai tanda baca kalimat");
        expect(METEOR_SYSTEM_PROMPT).toContain("gunakan tanda hubung biasa (-)");
    });
});

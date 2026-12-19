import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { describe, it, expect } from "vitest";
import { LITERACY_CASES } from "../src/think/think-cases-literacy.js";
import { RADAR_CASES } from "../src/think/think-cases-radar.js";
import { EXOSKELETON_CASES } from "../src/think/think-cases-exoskeleton.js";

const MODEL_TRACE = /:free\b|openrouter|nemotron|gemma-|gemini|ernie-|baidu\/|cohere\/|liquid\/|lfm-\d|dots-studio|particle-ai|recursive\/flint|model lain|dari provider|provider ai/i;
const CHAT_TRACE = /cloudflare|provider|api key|secret|nvidia|google ai|googleapis|generativelanguage|vertex|claude|gpt-|llama|qwen|deepseek|mistral|anthropic|openai/i;

describe("Think curated offline case banks", () => {
    it("provides at least 5 long-form PISA L5 literacy cases with valid micro-checks and statements", () => {
        expect(Array.isArray(LITERACY_CASES)).toBe(true);
        expect(LITERACY_CASES.length).toBeGreaterThanOrEqual(5);
        const ids = new Set();
        const validKinds = new Set(["fakta", "opini", "tak_memadai"]);

        for (const item of LITERACY_CASES) {
            expect(item.id).toBeTruthy();
            expect(ids.has(item.id)).toBe(false);
            ids.add(item.id);
            expect(item.title.length).toBeGreaterThan(8);
            expect(item.topic.length).toBeGreaterThan(3);
            expect(item.sections.length).toBeGreaterThanOrEqual(2);

            let totalParagraphs = 0;
            for (const sec of item.sections) {
                expect(sec.heading.length).toBeGreaterThan(3);
                expect(sec.paragraphs.length).toBeGreaterThanOrEqual(1);
                totalParagraphs += sec.paragraphs.length;
                expect(sec.microCheck.question.length).toBeGreaterThan(10);
                expect(sec.microCheck.options.length).toBeGreaterThanOrEqual(3);
                expect(sec.microCheck.correctIndex).toBeGreaterThanOrEqual(0);
                expect(sec.microCheck.correctIndex).toBeLessThan(sec.microCheck.options.length);
                expect(sec.microCheck.feedback.length).toBeGreaterThan(10);
            }
            expect(totalParagraphs).toBeGreaterThanOrEqual(4);

            expect(item.statements.length).toBeGreaterThanOrEqual(3);
            for (const st of item.statements) {
                expect(st.id).toBeTruthy();
                expect(st.text.length).toBeGreaterThan(12);
                expect(validKinds.has(st.kind)).toBe(true);
                expect(st.paragraphRef).toBeGreaterThanOrEqual(1);
                expect(st.paragraphRef).toBeLessThanOrEqual(totalParagraphs);
                expect(st.explain.length).toBeGreaterThan(10);
            }

            expect(item.inferenceQuestion.prompt.length).toBeGreaterThan(12);
            expect(item.inferenceQuestion.options.length).toBeGreaterThanOrEqual(3);
            expect(item.inferenceQuestion.correctIndex).toBeGreaterThanOrEqual(0);
            expect(item.inferenceQuestion.correctIndex).toBeLessThan(item.inferenceQuestion.options.length);
            expect(item.inferenceQuestion.explain.length).toBeGreaterThan(10);
        }
    });

    it("provides at least 8 radar scenarios including >= 2 valid controls with stance-aware evidence", () => {
        expect(Array.isArray(RADAR_CASES)).toBe(true);
        expect(RADAR_CASES.length).toBeGreaterThanOrEqual(8);
        const validVerdicts = new Set(["manipulatif", "perlu_verifikasi", "valid_terverifikasi"]);
        const validHighlightKinds = new Set(["red_flag", "verified_cue"]);
        const ids = new Set();
        let controlCount = 0;

        for (const item of RADAR_CASES) {
            expect(item.id).toBeTruthy();
            expect(ids.has(item.id)).toBe(false);
            ids.add(item.id);
            expect(validVerdicts.has(item.verdict)).toBe(true);
            expect(item.comments.length).toBeGreaterThanOrEqual(3);
            expect(item.highlights.length).toBeGreaterThanOrEqual(2);
            const hay = `${item.postText}\n${item.sourceNote}\n${item.comments.map((c) => c.text).join("\n")}`;

            for (const h of item.highlights) {
                expect(h.id).toBeTruthy();
                expect(validHighlightKinds.has(h.kind)).toBe(true);
                expect(hay.includes(h.snippet), `${item.id}:${h.id}`).toBe(true);
                expect(h.explain.length).toBeGreaterThan(10);
            }

            if (item.verdict === "valid_terverifikasi") {
                controlCount += 1;
                const verifiedCues = item.highlights.filter((h) => h.kind === "verified_cue");
                expect(verifiedCues.length).toBeGreaterThanOrEqual(2);
            }
            expect(item.forensicSummary.length).toBeGreaterThan(15);
        }
        expect(controlCount).toBeGreaterThanOrEqual(2);
    });

    it("provides at least 6 exoskeleton audit cases with neutral wording and >= 1 healthy control", () => {
        expect(Array.isArray(EXOSKELETON_CASES)).toBe(true);
        expect(EXOSKELETON_CASES.length).toBeGreaterThanOrEqual(6);
        const validSegKinds = new Set(["akurat", "halusinasi", "bias_konteks"]);
        const ids = new Set();
        let healthyControls = 0;

        for (const item of EXOSKELETON_CASES) {
            expect(item.id).toBeTruthy();
            expect(ids.has(item.id)).toBe(false);
            ids.add(item.id);
            expect(item.riskHints.length).toBeGreaterThanOrEqual(3);
            expect(item.expectedRiskIndices.length).toBeGreaterThanOrEqual(1);
            expect(item.aiDraftSegments.length).toBeGreaterThanOrEqual(3);

            for (const seg of item.aiDraftSegments) {
                expect(seg.id).toBeTruthy();
                expect(validSegKinds.has(seg.kind)).toBe(true);
                expect(seg.text.length).toBeGreaterThan(15);
                expect(seg.explain.length).toBeGreaterThan(10);
            }

            if (item.aiDraftSegments.every((s) => s.kind === "akurat")) {
                healthyControls += 1;
            }
            expect(item.mirrorTakeaway.length).toBeGreaterThan(15);
        }
        expect(healthyControls).toBeGreaterThanOrEqual(1);
    });

    it("enforces zero-comment, zero-dash, line limits, and zero model-leak phrases in case files", () => {
        const blockRe = new RegExp("\\/\\*[\\s\\S]*?\\*\\/");
        const lineRe = new RegExp("(^|\\s)\\/\\/");
        const files = [
            "src/think/think-cases-literacy.js",
            "src/think/think-cases-radar.js",
            "src/think/think-cases-exoskeleton.js",
            "tests/think-engine.test.js"
        ];
        for (const rel of files) {
            const text = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
            expect(text.split(/\r?\n/).length, rel).toBeLessThanOrEqual(1000);
            expect(text.includes("\u2014"), rel).toBe(false);
            expect(text.includes("\u2013"), rel).toBe(false);
            expect(blockRe.test(text), rel).toBe(false);
            expect(lineRe.test(text), rel).toBe(false);
            if (rel.startsWith("src/think/")) {
                expect(MODEL_TRACE.test(text), rel).toBe(false);
                expect(CHAT_TRACE.test(text), rel).toBe(false);
            }
        }
    });
});

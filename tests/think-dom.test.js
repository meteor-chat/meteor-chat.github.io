import { describe, it, expect, beforeEach } from "vitest";
import { JSDOM } from "jsdom";
import { LITERACY_CASES } from "../src/think/think-cases-literacy.js";
import { RADAR_CASES } from "../src/think/think-cases-radar.js";
import { EXOSKELETON_CASES } from "../src/think/think-cases-exoskeleton.js";
import { mountLiteracyView } from "../src/think/think-views-literacy.js";
import { mountRadarView } from "../src/think/think-views-radar.js";
import { mountExoskeletonView } from "../src/think/think-views-exoskeleton.js";

function createTestDoc() {
    const dom = new JSDOM("<!doctype html><html><body><div id='mount'></div></body></html>", {
        url: "https://meteor.fqh.workers.dev/think"
    });
    return { doc: dom.window.document, mount: dom.window.document.getElementById("mount") };
}

describe("Think reusable arena view components and deliberate friction", () => {
    let doc;
    let mount;

    beforeEach(() => {
        const ctx = createTestDoc();
        doc = ctx.doc;
        mount = ctx.mount;
    });

    it("enforces sequential micro-check gate, no TL;DR, and confidence before grading in Literacy view", () => {
        let completedPayload = null;
        const item = LITERACY_CASES[0];
        mountLiteracyView(mount, item, {
            doc,
            onComplete: (res) => { completedPayload = res; }
        });

        expect(mount.textContent.toLowerCase()).not.toContain("tl;dr");
        const sections = mount.querySelectorAll(".think-lit-section");
        expect(sections.length).toBe(item.sections.length);
        expect(sections[1].classList.contains("hidden")).toBe(true);
        const quizPanel = mount.querySelector(".think-lit-quiz");
        expect(quizPanel.classList.contains("hidden")).toBe(true);

        const nextBtn0 = sections[0].querySelector(".think-lit-next-btn");
        expect(nextBtn0.disabled).toBe(true);

        const wrongIdx = item.sections[0].microCheck.correctIndex === 0 ? 1 : 0;
        sections[0].querySelectorAll(".think-mc-opt")[wrongIdx].click();
        expect(nextBtn0.disabled).toBe(true);
        expect(sections[1].classList.contains("hidden")).toBe(true);

        const rightIdx0 = item.sections[0].microCheck.correctIndex;
        sections[0].querySelectorAll(".think-mc-opt")[rightIdx0].click();
        expect(nextBtn0.disabled).toBe(false);
        nextBtn0.click();
        expect(sections[1].classList.contains("hidden")).toBe(false);

        const rightIdx1 = item.sections[1].microCheck.correctIndex;
        sections[1].querySelectorAll(".think-mc-opt")[rightIdx1].click();
        sections[1].querySelector(".think-lit-next-btn").click();
        expect(quizPanel.classList.contains("hidden")).toBe(false);

        const submitBtn = quizPanel.querySelector(".think-submit-btn");
        expect(submitBtn.disabled).toBe(true);

        const stRows = quizPanel.querySelectorAll(".think-stmt-row");
        item.statements.forEach((st, idx) => {
            stRows[idx].querySelector(`[data-kind='${st.kind}']`).click();
        });
        expect(submitBtn.disabled).toBe(true);

        quizPanel.querySelectorAll(".think-inf-opt")[item.inferenceQuestion.correctIndex].click();
        expect(submitBtn.disabled).toBe(true);

        quizPanel.querySelector("[data-conf='yakin']").click();
        expect(submitBtn.disabled).toBe(false);

        submitBtn.click();
        expect(completedPayload).toEqual({
            caseId: item.id,
            axis: "literacy",
            score: 1,
            confidence: "yakin",
            falseAlarms: 0,
            missedTraps: 0
        });
        expect(quizPanel.querySelectorAll(".think-explain-card").length).toBeGreaterThanOrEqual(item.statements.length);
    });

    it("enforces >= 2 stance-marked evidence gate on Radar and allows clean 100% pass on valid control cases", () => {
        const validCase = RADAR_CASES.find((c) => c.verdict === "valid_terverifikasi");
        expect(validCase).toBeTruthy();

        let completedPayload = null;
        mountRadarView(mount, validCase, {
            doc,
            onComplete: (res) => { completedPayload = res; }
        });

        const submitBtn = mount.querySelector(".think-submit-btn");
        expect(submitBtn.disabled).toBe(true);

        const cueRows = Array.from(mount.querySelectorAll(".think-hl-item"));
        expect(cueRows.length).toBe(validCase.highlights.length);

        cueRows[0].querySelector("[data-mark='verified_cue']").click();
        mount.querySelector("[data-verdict='valid_terverifikasi']").click();
        mount.querySelector("[data-conf='sangat_yakin']").click();
        expect(submitBtn.disabled).toBe(true);

        cueRows[1].querySelector("[data-mark='verified_cue']").click();
        expect(submitBtn.disabled).toBe(false);

        submitBtn.click();
        expect(completedPayload).toEqual({
            caseId: validCase.id,
            axis: "radar",
            score: 1,
            confidence: "sangat_yakin",
            falseAlarms: 0,
            missedTraps: 0
        });
        expect(mount.querySelector(".think-forensic-summary").classList.contains("hidden")).toBe(false);
    });

    it("locks Stage 2 in Exoskeleton behind Think-First input, prevents XSS injection, and runs calibration", () => {
        const exoCase = EXOSKELETON_CASES[0];
        let completedPayload = null;
        mountExoskeletonView(mount, exoCase, {
            doc,
            onComplete: (res) => { completedPayload = res; }
        });

        const stage2 = mount.querySelector(".think-exo-stage2");
        const stage3 = mount.querySelector(".think-exo-stage3");
        const unlockBtn = mount.querySelector(".think-exo-unlock-btn");
        expect(stage2.classList.contains("hidden")).toBe(true);
        expect(stage3.classList.contains("hidden")).toBe(true);
        expect(unlockBtn.disabled).toBe(true);

        const textarea = mount.querySelector(".think-exo-input");
        textarea.value = "kurang dari 20";
        textarea.dispatchEvent(new doc.defaultView.Event("input"));
        mount.querySelector(".think-risk-check").click();
        expect(unlockBtn.disabled).toBe(true);

        const xssPayload = "<img src=x onerror=alert(1)> Bunga floating tahun 3 bisa loncat ke 11%";
        textarea.value = xssPayload;
        textarea.dispatchEvent(new doc.defaultView.Event("input"));
        expect(unlockBtn.disabled).toBe(false);

        unlockBtn.click();
        expect(stage2.classList.contains("hidden")).toBe(false);

        const userMirrorText = stage2.querySelector(".think-exo-user-note");
        expect(userMirrorText.textContent).toContain("<img src=x onerror=alert(1)>");
        expect(stage2.querySelectorAll("img").length).toBe(0);
        expect(stage2.querySelectorAll("script").length).toBe(0);

        const submitBtn = stage2.querySelector(".think-submit-btn");
        expect(submitBtn.disabled).toBe(true);

        const segCards = stage2.querySelectorAll(".think-seg-card");
        exoCase.aiDraftSegments.forEach((seg, idx) => {
            segCards[idx].querySelector(`[data-seg-kind='${seg.kind}']`).click();
        });
        stage2.querySelector("[data-conf='yakin']").click();
        expect(submitBtn.disabled).toBe(false);

        submitBtn.click();
        expect(stage3.classList.contains("hidden")).toBe(false);
        expect(completedPayload).toEqual({
            caseId: exoCase.id,
            axis: "exoskeleton",
            score: 1,
            confidence: "yakin",
            falseAlarms: 0,
            missedTraps: 0
        });
    });
});

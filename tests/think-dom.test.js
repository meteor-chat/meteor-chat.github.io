import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { describe, it, expect, beforeEach } from "vitest";
import { JSDOM } from "jsdom";
import { LITERACY_CASES } from "../src/think/think-cases-literacy.js";
import { RADAR_CASES } from "../src/think/think-cases-radar.js";
import { EXOSKELETON_CASES } from "../src/think/think-cases-exoskeleton.js";
import { getDailyBundle, getLocalDateKey } from "../src/think/think-daily.js";
import { THINK_STORAGE_KEY, SUDOKU_STATS_KEY, loadThinkProfile } from "../src/think/think-profile.js";
import { mountLiteracyView } from "../src/think/think-views-literacy.js";
import { mountRadarView } from "../src/think/think-views-radar.js";
import { mountExoskeletonView } from "../src/think/think-views-exoskeleton.js";
import { createThinkHubApp } from "../src/think/think-hub-app.js";
import { createLiteracyApp } from "../src/think/think-literacy-app.js";
import { createRadarApp } from "../src/think/think-radar-app.js";
import { createExoskeletonApp } from "../src/think/think-exoskeleton-app.js";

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

        const rightMarksWrongVerdictCase = RADAR_CASES.find((c) => c.verdict === "valid_terverifikasi");
        let splitPayload = null;
        mountRadarView(mount, rightMarksWrongVerdictCase, {
            doc,
            onComplete: (res) => { splitPayload = res; }
        });
        const cueRows2 = Array.from(mount.querySelectorAll(".think-hl-item"));
        cueRows2[0].querySelector("[data-mark='verified_cue']").click();
        cueRows2[1].querySelector("[data-mark='verified_cue']").click();
        mount.querySelector("[data-verdict='manipulatif']").click();
        mount.querySelector("[data-conf='yakin']").click();
        mount.querySelector(".think-submit-btn").click();
        expect(splitPayload.score).toBe(0.5);
        expect(splitPayload.falseAlarms).toBe(1);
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

function loadHtmlIntoDom(relPath, routePath) {
    const html = fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
    return new JSDOM(html, { url: `https://meteor.fqh.workers.dev${routePath}` });
}

describe("Think hub and standalone arena controllers", () => {
    it("renders 4-axis profile with Sudoku stats, #hub-grid, Daily Runner, and profile reset on /think", () => {
        const dom = loadHtmlIntoDom("think.html", "/think");
        const doc = dom.window.document;
        const today = getLocalDateKey();
        const bundle = getDailyBundle(today);

        dom.window.localStorage.setItem(SUDOKU_STATS_KEY, JSON.stringify({
            totalWins: 7,
            dailyStreak: 3,
            bestDailyStreak: 5,
            lastDailyWinDate: today
        }));

        createThinkHubApp(doc, { autoMountShell: true, storage: dom.window.localStorage, dateKey: today });

        const activeNav = doc.querySelector('.mui-nav-link[aria-current="page"]');
        expect(activeNav.textContent.trim()).toBe("Think");
        expect(doc.getElementById("think-profile-mount").textContent).toContain("7 papan");
        expect(doc.getElementById("think-profile-mount").textContent).toContain("Butuh 3+ Sesi");

        const cards = doc.querySelectorAll("#hub-grid .hub-card");
        expect(cards.length).toBe(5);
        const hrefs = Array.from(cards).map((c) => c.getAttribute("href"));
        expect(hrefs).toEqual(["/literacy", "/radar", "/exoskeleton", "/sudoku", "/ladder"]);

        const litTab = doc.querySelector("[data-daily-tab='literacy']");
        litTab.click();
        const litSec0 = doc.querySelectorAll("#think-daily-body .think-lit-section");
        litSec0.forEach((sec, idx) => {
            const cIdx = bundle.literacyCase.sections[idx].microCheck.correctIndex;
            sec.querySelectorAll(".think-mc-opt")[cIdx].click();
            sec.querySelector(".think-lit-next-btn").click();
        });
        const stRows = doc.querySelectorAll("#think-daily-body .think-stmt-row");
        bundle.literacyCase.statements.forEach((st, idx) => {
            stRows[idx].querySelector(`[data-kind='${st.kind}']`).click();
        });
        doc.querySelectorAll("#think-daily-body .think-inf-opt")[bundle.literacyCase.inferenceQuestion.correctIndex].click();
        doc.querySelector("#think-daily-body [data-conf='yakin']").click();
        doc.querySelector("#think-daily-body .think-submit-btn").click();

        expect(loadThinkProfile(dom.window.localStorage).daily.completedSteps).toContain("literacy");
        expect(doc.querySelector("[data-daily-tab='literacy']").classList.contains("done")).toBe(true);
        expect(doc.getElementById("think-daily-count").textContent).toBe("1 / 3 langkah selesai");

        const resetBtn = doc.getElementById("think-reset-btn");
        resetBtn.click();
        expect(resetBtn.dataset.armed).toBe("true");
        resetBtn.click();
        expect(loadThinkProfile(dom.window.localStorage).literacy.attempts).toBe(0);
    });

    it("syncs daily completion bidirectionally from standalone /literacy, /radar, and /exoskeleton apps", () => {
        const today = getLocalDateKey();
        const bundle = getDailyBundle(today);

        const domLit = loadHtmlIntoDom("literacy.html", "/literacy");
        createLiteracyApp(domLit.window.document, {
            autoMountShell: true,
            storage: domLit.window.localStorage,
            dateKey: today
        });
        expect(domLit.window.document.querySelectorAll("#arena-case-bar .think-case-chip").length).toBe(LITERACY_CASES.length);
        const litSections = domLit.window.document.querySelectorAll("#arena-mount .think-lit-section");
        litSections.forEach((sec, idx) => {
            const cIdx = bundle.literacyCase.sections[idx].microCheck.correctIndex;
            sec.querySelectorAll(".think-mc-opt")[cIdx].click();
            sec.querySelector(".think-lit-next-btn").click();
        });
        const litStRows = domLit.window.document.querySelectorAll("#arena-mount .think-stmt-row");
        bundle.literacyCase.statements.forEach((st, idx) => {
            litStRows[idx].querySelector(`[data-kind='${st.kind}']`).click();
        });
        domLit.window.document.querySelectorAll("#arena-mount .think-inf-opt")[bundle.literacyCase.inferenceQuestion.correctIndex].click();
        domLit.window.document.querySelector("#arena-mount [data-conf='yakin']").click();
        domLit.window.document.querySelector("#arena-mount .think-submit-btn").click();

        const domRad = loadHtmlIntoDom("radar.html", "/radar");
        domRad.window.localStorage.setItem(THINK_STORAGE_KEY, domLit.window.localStorage.getItem(THINK_STORAGE_KEY));
        createRadarApp(domRad.window.document, {
            autoMountShell: true,
            storage: domRad.window.localStorage,
            dateKey: today
        });
        expect(domRad.window.document.querySelectorAll("#arena-case-bar .think-case-chip").length).toBe(RADAR_CASES.length);

        const domExo = loadHtmlIntoDom("exoskeleton.html", "/exoskeleton");
        createExoskeletonApp(domExo.window.document, {
            autoMountShell: true,
            storage: domExo.window.localStorage,
            dateKey: today
        });
        expect(domExo.window.document.querySelectorAll("#arena-case-bar .think-case-chip").length).toBe(EXOSKELETON_CASES.length);

        const domHub = loadHtmlIntoDom("think.html", "/think");
        domHub.window.localStorage.setItem(THINK_STORAGE_KEY, domLit.window.localStorage.getItem(THINK_STORAGE_KEY));
        createThinkHubApp(domHub.window.document, {
            autoMountShell: true,
            storage: domHub.window.localStorage,
            dateKey: today
        });
        expect(domHub.window.document.querySelector("[data-daily-tab='literacy']").classList.contains("done")).toBe(true);
    });

    it("enforces Meteor code style, pair identity, zero-comment, and font-weight ceilings", () => {
        const blockRe = new RegExp("\\/\\*[\\s\\S]*?\\*\\/");
        const lineRe = new RegExp("(^|\\s)\\/\\/");
        const htmlOpen = String.fromCharCode(60, 33, 45, 45);
        const htmlCommentRe = new RegExp(`${htmlOpen}[\\s\\S]*?-->`);
        const checked = [
            "styles/think.css",
            "src/think/think-ui-shared.js",
            "src/think/think-views-literacy.js",
            "src/think/think-views-radar.js",
            "src/think/think-views-exoskeleton.js",
            "src/think/think-hub-app.js",
            "src/think/think-literacy-app.js",
            "src/think/think-radar-app.js",
            "src/think/think-exoskeleton-app.js",
            "think.html",
            "literacy.html",
            "radar.html",
            "exoskeleton.html",
            "tests/think-dom.test.js"
        ];
        for (const rel of checked) {
            const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
            expect(content.split(/\r?\n/).length, rel).toBeLessThanOrEqual(1000);
            expect(content.includes("\u2014"), rel).toBe(false);
            expect(content.includes("\u2013"), rel).toBe(false);
            expect(blockRe.test(content), rel).toBe(false);
            expect(lineRe.test(content), rel).toBe(false);
            expect(htmlCommentRe.test(content), rel).toBe(false);
            if (rel.startsWith("src/think/")) {
                expect(content.includes("/api/chat"), rel).toBe(false);
                expect(content.includes("api-client"), rel).toBe(false);
            }
        }
        const css = fs.readFileSync(path.resolve(process.cwd(), "styles/think.css"), "utf8");
        expect(css).toContain(".hub-skip");
        expect(css).not.toMatch(/font-weight:\s*(700|800|900|bold)\b/i);
        expect(css).not.toMatch(/backdrop-filter\s*:/i);
        expect(css).not.toMatch(/radial-gradient\(/i);
    });
});

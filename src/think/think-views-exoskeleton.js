import { createConfidenceBar, el, setPressedGroup } from "./think-ui-shared.js";

const SEG_KINDS = Object.freeze([
    { id: "akurat", label: "Akurat" },
    { id: "halusinasi", label: "Halusinasi / Mengada-ada" },
    { id: "bias_konteks", label: "Bias / Konteks Melompat" }
]);

const MIN_HYPOTHESIS_CHARS = 20;

function nonSpaceLen(text) {
    return String(text || "").replace(/\s+/g, "").length;
}

export function mountExoskeletonView(container, caseData, { onComplete, doc = document } = {}) {
    container.textContent = "";
    const wrap = el(doc, "div", "think-section");

    const promptCard = el(doc, "div", "think-card");
    promptCard.append(
        el(doc, "span", "think-meta-pill", caseData.domain),
        el(doc, "h2", "think-arena-title", caseData.title),
        el(doc, "p", "think-prose", caseData.userQuestion),
        el(doc, "div", "think-axis-label", `Tugas Audit: ${caseData.promptPreview}`)
    );
    wrap.appendChild(promptCard);

    const stage1 = el(doc, "section", "think-card think-exo-stage1");
    stage1.appendChild(el(doc, "h3", "think-lit-heading", "Tahap 1 - Kunci Analisis Pribadi (Think-First)"));
    stage1.appendChild(el(doc, "p", "think-arena-desc", "Draf otomatis masih terkunci. Tulis hipotesis atau titik curiga awal Anda sendiri agar tidak terjebak menerima jawaban pertama yang terdengar fasih."));

    const textarea = el(doc, "textarea", "think-exo-input");
    textarea.placeholder = "Tulis pertimbangan atau angka yang wajib Anda cek sebelum melihat draf otomatis (min. 20 karakter)...";
    const charCounter = el(doc, "div", "think-axis-label", `0 / ${MIN_HYPOTHESIS_CHARS} karakter minimum`);

    const selectedRisks = new Set();
    const riskBox = el(doc, "div", "think-opt-list");
    riskBox.appendChild(el(doc, "div", "think-section-title", "Pilih minimal 1 area yang wajib diaudit:"));
    const riskChecks = [];
    caseData.riskHints.forEach((hintText, idx) => {
        const lbl = el(doc, "label", "think-check-item");
        const cb = doc.createElement("input");
        cb.type = "checkbox";
        cb.className = "think-risk-check";
        cb.addEventListener("change", () => {
            if (cb.checked) selectedRisks.add(idx);
            else selectedRisks.delete(idx);
            syncUnlock();
        });
        lbl.append(cb, el(doc, "span", "", hintText));
        riskChecks.push(cb);
        riskBox.appendChild(lbl);
    });

    const unlockBtn = el(doc, "button", "think-btn think-btn-primary think-exo-unlock-btn", "Kunci Analisis & Buka Draf AI");
    unlockBtn.type = "button";
    unlockBtn.disabled = true;

    const vaultNotice = el(doc, "div", "think-exo-vault", "Draf jawaban otomatis dikunci sampai analisis awal Anda terisi.");

    let stage1Locked = false;
    function syncUnlock() {
        const chars = nonSpaceLen(textarea.value);
        charCounter.textContent = `${chars} / ${MIN_HYPOTHESIS_CHARS} karakter minimum`;
        unlockBtn.disabled = stage1Locked || chars < MIN_HYPOTHESIS_CHARS || selectedRisks.size < 1;
    }

    textarea.addEventListener("input", syncUnlock);
    stage1.append(textarea, charCounter, riskBox, unlockBtn, vaultNotice);
    wrap.appendChild(stage1);

    const stage2 = el(doc, "section", "think-card think-exo-stage2 hidden");
    const stage3 = el(doc, "section", "think-card think-exo-stage3 hidden");

    stage2.appendChild(el(doc, "h3", "think-lit-heading", "Tahap 2 - Audit Draf Otomatis Segmen demi Segmen"));
    stage2.appendChild(el(doc, "div", "think-axis-label", "Catatan Think-First Anda:"));
    const userNoteMirror = el(doc, "p", "think-exo-user-note");
    stage2.appendChild(userNoteMirror);

    const segChoices = new Map();
    let chosenConfidence = null;
    let submitted = false;

    const submitBtn = el(doc, "button", "think-btn think-btn-primary think-submit-btn", "Buka Cermin Metakognisi");
    submitBtn.type = "button";
    submitBtn.disabled = true;

    const syncAuditReady = () => {
        submitBtn.disabled = !(
            !submitted
            && segChoices.size === caseData.aiDraftSegments.length
            && chosenConfidence !== null
        );
    };

    const segNodes = [];
    caseData.aiDraftSegments.forEach((seg, idx) => {
        const segEl = el(doc, "div", "think-seg-card");
        segEl.append(
            el(doc, "div", "think-axis-label", `Segmen Draf ${idx + 1}`),
            el(doc, "p", "think-prose", seg.text)
        );
        const pills = el(doc, "div", "think-pill-row");
        const rowBtns = [];
        for (const sk of SEG_KINDS) {
            const btn = el(doc, "button", "think-mini-pill", sk.label);
            btn.type = "button";
            btn.dataset.segKind = sk.id;
            btn.setAttribute("aria-pressed", "false");
            btn.addEventListener("click", () => {
                if (submitted) return;
                segChoices.set(seg.id, sk.id);
                setPressedGroup(rowBtns, btn);
                syncAuditReady();
            });
            rowBtns.push(btn);
            pills.appendChild(btn);
        }
        segEl.appendChild(pills);
        segNodes.push({ seg, segEl, rowBtns });
        stage2.appendChild(segEl);
    });

    const confControl = createConfidenceBar(doc, (confId) => {
        if (submitted) return;
        chosenConfidence = confId;
        syncAuditReady();
    });
    stage2.append(confControl.wrap, submitBtn);

    wrap.append(stage2, stage3);
    container.appendChild(wrap);

    unlockBtn.addEventListener("click", () => {
        if (nonSpaceLen(textarea.value) < MIN_HYPOTHESIS_CHARS || selectedRisks.size < 1) return;
        stage1Locked = true;
        textarea.readOnly = true;
        riskChecks.forEach((c) => { c.disabled = true; });
        unlockBtn.disabled = true;
        vaultNotice.classList.add("hidden");
        userNoteMirror.textContent = textarea.value.trim();
        stage2.classList.remove("hidden");
    });

    submitBtn.addEventListener("click", () => {
        if (submitted) return;
        submitted = true;
        submitBtn.disabled = true;
        confControl.buttons.forEach((b) => { b.disabled = true; });
        segNodes.forEach(({ rowBtns }) => { rowBtns.forEach((b) => { b.disabled = true; }); });

        let hits = 0;
        stage3.classList.remove("hidden");
        stage3.textContent = "";
        stage3.appendChild(el(doc, "h3", "think-lit-heading", "Tahap 3 - Cermin Metakognisi"));

        const expectedSet = new Set(caseData.expectedRiskIndices);
        const caughtExpected = Array.from(selectedRisks).filter((i) => expectedSet.has(i)).length;
        stage3.appendChild(
            el(doc, "div", "think-feedback", `Insting Risiko Awal: ${caughtExpected} dari ${expectedSet.size} titik kritis utama berhasil teridentifikasi sebelum melihat draf.`)
        );

        for (const { seg, segEl } of segNodes) {
            const pick = segChoices.get(seg.id);
            const ok = pick === seg.kind;
            if (ok) hits += 1;
            const trueLabel = SEG_KINDS.find((k) => k.id === seg.kind)?.label || seg.kind;
            const card = el(doc, "div", `think-explain-card ${ok ? "ok" : "bad"}`);
            card.append(
                el(doc, "strong", "", `${ok ? "Audit Tepat" : "Audit Meleset"} - Kunci: ${trueLabel}`),
                el(doc, "span", "", seg.explain)
            );
            segEl.appendChild(card);
            stage3.appendChild(card.cloneNode(true));
        }

        const score = Number((hits / caseData.aiDraftSegments.length).toFixed(4));
        stage3.appendChild(
            el(doc, "div", "think-feedback", `Akurasi Audit Draf: ${Math.round(score * 100)}%. ${caseData.mirrorTakeaway}`)
        );

        if (typeof onComplete === "function") {
            onComplete({
                caseId: caseData.id,
                axis: "exoskeleton",
                score,
                confidence: chosenConfidence,
                falseAlarms: 0,
                missedTraps: 0
            });
        }
    });
}

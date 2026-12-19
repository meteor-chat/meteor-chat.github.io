import { createConfidenceBar, el, setPressedGroup } from "./think-ui-shared.js";

const STATEMENT_LABELS = Object.freeze([
    { id: "fakta", label: "Fakta Terverifikasi" },
    { id: "opini", label: "Opini / Penafsiran" },
    { id: "tak_memadai", label: "Bukti Tidak Memadai" }
]);

export function mountLiteracyView(container, caseData, { onComplete, doc = document } = {}) {
    container.textContent = "";
    const wrap = el(doc, "div", "think-section");

    const headCard = el(doc, "div", "think-card");
    const topMeta = el(doc, "div", "think-section-head");
    topMeta.append(
        el(doc, "span", "think-meta-pill", caseData.topic),
        el(doc, "span", "think-meta-pill", caseData.readTimeLabel)
    );
    headCard.append(
        topMeta,
        el(doc, "h2", "think-arena-title", caseData.title),
        el(doc, "p", "think-arena-desc", "Baca teks panjang ini bagian demi bagian tanpa ringkasan instan. Selesaikan cek pemahaman tiap bagian untuk membuka uji klaim.")
    );
    wrap.appendChild(headCard);

    const sectionEls = [];
    const quizPanel = el(doc, "div", "think-card think-lit-quiz hidden");
    const secUnlocked = caseData.sections.map((_, idx) => idx === 0);

    caseData.sections.forEach((sec, idx) => {
        const secBox = el(doc, "section", `think-lit-section${idx > 0 ? " hidden" : ""}`);
        secBox.appendChild(el(doc, "h3", "think-lit-heading", sec.heading));
        for (const pText of sec.paragraphs) {
            secBox.appendChild(el(doc, "p", "think-prose", pText));
        }

        const mcBox = el(doc, "div", "think-microcheck");
        mcBox.appendChild(el(doc, "div", "think-section-title", `Cek Bagian ${idx + 1}: ${sec.microCheck.question}`));
        const optsWrap = el(doc, "div", "think-opt-list");
        const mcFb = el(doc, "div", "think-feedback hidden");
        const nextBtn = el(
            doc,
            "button",
            "think-btn think-btn-primary think-lit-next-btn",
            idx < caseData.sections.length - 1 ? "Lanjut ke Bagian Berikutnya" : "Buka Uji Klaim & Inferensi"
        );
        nextBtn.type = "button";
        nextBtn.disabled = true;

        const optBtns = [];
        let passed = false;
        sec.microCheck.options.forEach((optText, optIdx) => {
            const btn = el(doc, "button", "think-choice-btn think-mc-opt", optText);
            btn.type = "button";
            btn.addEventListener("click", () => {
                setPressedGroup(optBtns, btn);
                mcFb.classList.remove("hidden");
                for (const ob of optBtns) ob.classList.remove("correct", "wrong");
                if (optIdx === sec.microCheck.correctIndex) {
                    passed = true;
                    btn.classList.add("correct");
                    mcFb.textContent = sec.microCheck.feedback;
                    nextBtn.disabled = false;
                } else {
                    passed = false;
                    btn.classList.add("wrong");
                    mcFb.textContent = "Belum tepat. Baca kembali paragraf di bagian ini sebelum lanjut.";
                    nextBtn.disabled = true;
                }
            });
            optBtns.push(btn);
            optsWrap.appendChild(btn);
        });

        nextBtn.addEventListener("click", () => {
            if (!passed) return;
            if (idx + 1 < sectionEls.length) {
                secUnlocked[idx + 1] = true;
                sectionEls[idx + 1].classList.remove("hidden");
            } else {
                quizPanel.classList.remove("hidden");
            }
            nextBtn.disabled = true;
        });

        mcBox.append(optsWrap, mcFb, nextBtn);
        secBox.appendChild(mcBox);
        sectionEls.push(secBox);
        wrap.appendChild(secBox);
    });

    const chosenStatements = new Map();
    let chosenInference = null;
    let chosenConfidence = null;
    let submitted = false;

    quizPanel.appendChild(el(doc, "h3", "think-lit-heading", "Uji PISA Level 5: Pilah Fakta, Opini & Inferensi"));
    const submitBtn = el(doc, "button", "think-btn think-btn-primary think-submit-btn", "Periksa & Simpan Skor");
    submitBtn.type = "button";
    submitBtn.disabled = true;

    const syncSubmitReady = () => {
        const ready = !submitted
            && chosenStatements.size === caseData.statements.length
            && chosenInference !== null
            && chosenConfidence !== null;
        submitBtn.disabled = !ready;
    };

    const statementNodes = [];
    for (const st of caseData.statements) {
        const row = el(doc, "div", "think-stmt-row");
        row.appendChild(el(doc, "p", "think-prose", `"${st.text}"`));
        const pills = el(doc, "div", "think-pill-row");
        const rowBtns = [];
        for (const lbl of STATEMENT_LABELS) {
            const btn = el(doc, "button", "think-mini-pill", lbl.label);
            btn.type = "button";
            btn.dataset.kind = lbl.id;
            btn.setAttribute("aria-pressed", "false");
            btn.addEventListener("click", () => {
                if (submitted) return;
                chosenStatements.set(st.id, lbl.id);
                setPressedGroup(rowBtns, btn);
                syncSubmitReady();
            });
            rowBtns.push(btn);
            pills.appendChild(btn);
        }
        row.appendChild(pills);
        statementNodes.push({ st, row, rowBtns });
        quizPanel.appendChild(row);
    }

    const infBox = el(doc, "div", "think-stmt-row");
    infBox.appendChild(el(doc, "div", "think-section-title", `Inferensi Teks: ${caseData.inferenceQuestion.prompt}`));
    const infOpts = el(doc, "div", "think-opt-list");
    const infBtns = [];
    caseData.inferenceQuestion.options.forEach((optText, optIdx) => {
        const btn = el(doc, "button", "think-choice-btn think-inf-opt", optText);
        btn.type = "button";
        btn.setAttribute("aria-pressed", "false");
        btn.addEventListener("click", () => {
            if (submitted) return;
            chosenInference = optIdx;
            setPressedGroup(infBtns, btn);
            syncSubmitReady();
        });
        infBtns.push(btn);
        infOpts.appendChild(btn);
    });
    infBox.appendChild(infOpts);
    quizPanel.appendChild(infBox);

    const confControl = createConfidenceBar(doc, (confId) => {
        if (submitted) return;
        chosenConfidence = confId;
        syncSubmitReady();
    });
    quizPanel.appendChild(confControl.wrap);

    const resultsBox = el(doc, "div", "think-section hidden");
    quizPanel.append(submitBtn, resultsBox);
    wrap.appendChild(quizPanel);
    container.appendChild(wrap);

    submitBtn.addEventListener("click", () => {
        if (submitted) return;
        submitted = true;
        submitBtn.disabled = true;
        for (const n of statementNodes) n.rowBtns.forEach((b) => { b.disabled = true; });
        infBtns.forEach((b) => { b.disabled = true; });
        confControl.buttons.forEach((b) => { b.disabled = true; });

        let hits = 0;
        resultsBox.classList.remove("hidden");
        resultsBox.textContent = "";

        for (const { st, row } of statementNodes) {
            const pick = chosenStatements.get(st.id);
            const ok = pick === st.kind;
            if (ok) hits += 1;
            const card = el(doc, "div", `think-explain-card ${ok ? "ok" : "bad"}`);
            const chosenLabel = STATEMENT_LABELS.find((l) => l.id === pick)?.label || "-";
            const trueLabel = STATEMENT_LABELS.find((l) => l.id === st.kind)?.label || st.kind;
            card.append(
                el(doc, "strong", "", `${ok ? "Tepat" : "Kurang tepat"} (Paragraf ${st.paragraphRef}) - Jawaban Anda: ${chosenLabel} | Kunci: ${trueLabel}`),
                el(doc, "span", "", st.explain)
            );
            row.appendChild(card);
            resultsBox.appendChild(card.cloneNode(true));
        }

        const infOk = chosenInference === caseData.inferenceQuestion.correctIndex;
        if (infOk) hits += 1;
        const infExplain = el(doc, "div", `think-explain-card ${infOk ? "ok" : "bad"}`);
        infExplain.append(
            el(doc, "strong", "", `Inferensi Teks: ${infOk ? "Tepat" : "Perlu ditinjau ulang"}`),
            el(doc, "span", "", caseData.inferenceQuestion.explain)
        );
        resultsBox.appendChild(infExplain);

        const totalQ = caseData.statements.length + 1;
        const score = Number((hits / totalQ).toFixed(4));
        const scoreSummary = el(
            doc,
            "div",
            "think-feedback",
            `Skor Literasi Kasus: ${Math.round(score * 100)}% (${hits} dari ${totalQ} tepat).`
        );
        resultsBox.prepend(scoreSummary);

        if (typeof onComplete === "function") {
            onComplete({
                caseId: caseData.id,
                axis: "literacy",
                score,
                confidence: chosenConfidence,
                falseAlarms: 0,
                missedTraps: 0
            });
        }
    });
}

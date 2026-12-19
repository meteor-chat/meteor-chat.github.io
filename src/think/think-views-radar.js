import { createConfidenceBar, el, setPressedGroup } from "./think-ui-shared.js";

const VERDICT_OPTIONS = Object.freeze([
    { id: "manipulatif", label: "Manipulatif / AI Slop" },
    { id: "perlu_verifikasi", label: "Perlu Verifikasi Lanjutan" },
    { id: "valid_terverifikasi", label: "Valid & Terverifikasi" }
]);

export function mountRadarView(container, caseData, { onComplete, doc = document } = {}) {
    container.textContent = "";
    const wrap = el(doc, "div", "think-section");

    const postCard = el(doc, "article", "think-card");
    const meta = el(doc, "div", "think-feed-meta");
    meta.append(
        el(doc, "span", "", `${caseData.channel} · ${caseData.author} · ${caseData.timeLabel}`),
        el(doc, "span", "", caseData.statsDisplay)
    );
    const postBox = el(doc, "div", "think-feed-post");
    postBox.append(
        el(doc, "h2", "think-arena-title", caseData.title),
        meta,
        el(doc, "p", "think-prose", caseData.postText),
        el(doc, "div", "think-axis-label", caseData.sourceNote)
    );

    const commentList = el(doc, "div", "think-comment-list");
    commentList.appendChild(el(doc, "div", "think-section-title", "Utas Komentar Publik"));
    const commentHintNodes = [];
    for (const cm of caseData.comments) {
        const cmEl = el(doc, "div", "think-comment-item");
        const cmHead = el(doc, "div", "think-feed-meta");
        cmHead.append(
            el(doc, "strong", "", cm.author),
            el(doc, "span", "", `${cm.likes} suka`)
        );
        const cmHint = el(doc, "div", "think-axis-sub hidden", cm.stanceHint);
        commentHintNodes.push(cmHint);
        cmEl.append(cmHead, el(doc, "p", "", cm.text), cmHint);
        commentList.appendChild(cmEl);
    }
    postCard.append(postBox, commentList);
    wrap.appendChild(postCard);

    const auditCard = el(doc, "section", "think-card");
    const gateHead = el(doc, "div", "think-section-head");
    gateHead.append(
        el(doc, "h3", "think-lit-heading", "Audit Bukti & Sinyal (Wajib tandai minimal 2 potongan)"),
        el(doc, "span", "think-meta-pill", "Bukti ditandai: 0 / 2 min.")
    );
    const countBadge = gateHead.lastElementChild;
    auditCard.appendChild(gateHead);

    const marks = new Map();
    let chosenVerdict = null;
    let chosenConfidence = null;
    let submitted = false;

    const submitBtn = el(doc, "button", "think-btn think-btn-primary think-submit-btn", "Kunci Audit & Lihat Forensik");
    submitBtn.type = "button";
    submitBtn.disabled = true;

    const syncState = () => {
        countBadge.textContent = `Bukti ditandai: ${marks.size} / 2 min.`;
        submitBtn.disabled = !(
            !submitted
            && marks.size >= 2
            && chosenVerdict !== null
            && chosenConfidence !== null
        );
    };

    const hlNodes = [];
    for (const hl of caseData.highlights) {
        const row = el(doc, "div", "think-hl-item");
        row.appendChild(el(doc, "p", "think-prose", `"${hl.snippet}"`));
        const actions = el(doc, "div", "think-pill-row");
        const flagBtn = el(doc, "button", "think-mini-pill mark-flag", "Sinyal Manipulatif");
        flagBtn.type = "button";
        flagBtn.dataset.mark = "red_flag";
        flagBtn.setAttribute("aria-pressed", "false");

        const validBtn = el(doc, "button", "think-mini-pill mark-valid", "Bukti Valid");
        validBtn.type = "button";
        validBtn.dataset.mark = "verified_cue";
        validBtn.setAttribute("aria-pressed", "false");

        const toggleMark = (kind, clickedBtn, otherBtn) => {
            if (submitted) return;
            if (marks.get(hl.id) === kind) {
                marks.delete(hl.id);
                clickedBtn.classList.remove("active");
                clickedBtn.setAttribute("aria-pressed", "false");
            } else {
                marks.set(hl.id, kind);
                clickedBtn.classList.add("active");
                clickedBtn.setAttribute("aria-pressed", "true");
                otherBtn.classList.remove("active");
                otherBtn.setAttribute("aria-pressed", "false");
            }
            syncState();
        };

        flagBtn.addEventListener("click", () => toggleMark("red_flag", flagBtn, validBtn));
        validBtn.addEventListener("click", () => toggleMark("verified_cue", validBtn, flagBtn));

        actions.append(flagBtn, validBtn);
        row.appendChild(actions);
        hlNodes.push({ hl, row, flagBtn, validBtn });
        auditCard.appendChild(row);
    }

    const verdictRow = el(doc, "div", "think-stmt-row");
    verdictRow.appendChild(el(doc, "div", "think-section-title", "Putusan Keseluruhan Konten"));
    const verdictPills = el(doc, "div", "think-pill-row");
    const verdictBtns = [];
    for (const vOpt of VERDICT_OPTIONS) {
        const btn = el(doc, "button", "think-mini-pill", vOpt.label);
        btn.type = "button";
        btn.dataset.verdict = vOpt.id;
        btn.setAttribute("aria-pressed", "false");
        btn.addEventListener("click", () => {
            if (submitted) return;
            chosenVerdict = vOpt.id;
            setPressedGroup(verdictBtns, btn);
            syncState();
        });
        verdictBtns.push(btn);
        verdictPills.appendChild(btn);
    }
    verdictRow.appendChild(verdictPills);
    auditCard.appendChild(verdictRow);

    const confControl = createConfidenceBar(doc, (confId) => {
        if (submitted) return;
        chosenConfidence = confId;
        syncState();
    });
    auditCard.appendChild(confControl.wrap);

    const forensicBox = el(doc, "div", "think-section think-forensic-summary hidden");
    auditCard.append(submitBtn, forensicBox);
    wrap.appendChild(auditCard);
    container.appendChild(wrap);

    submitBtn.addEventListener("click", () => {
        if (submitted) return;
        submitted = true;
        submitBtn.disabled = true;
        verdictBtns.forEach((b) => { b.disabled = true; });
        confControl.buttons.forEach((b) => { b.disabled = true; });
        hlNodes.forEach(({ flagBtn, validBtn }) => {
            flagBtn.disabled = true;
            validBtn.disabled = true;
        });
        commentHintNodes.forEach((n) => n.classList.remove("hidden"));

        let hlFalseAlarms = 0;
        let missedTraps = 0;
        let correctMarks = 0;
        const redFlagCount = caseData.highlights.filter((h) => h.kind === "red_flag").length;

        for (const { hl, row } of hlNodes) {
            const pick = marks.get(hl.id) || null;
            if (pick === hl.kind) {
                correctMarks += 1;
            } else if (pick === "red_flag" && hl.kind === "verified_cue") {
                hlFalseAlarms += 1;
            } else if (hl.kind === "red_flag" && pick === "verified_cue") {
                missedTraps += 1;
            } else if (hl.kind === "red_flag" && pick === null) {
                missedTraps += 1;
            }

            const ok = pick === hl.kind;
            const kindLabel = hl.kind === "red_flag" ? "Sinyal Manipulatif" : "Bukti Valid";
            const statusText = pick === null ? "Tidak ditandai" : (ok ? "Tepat" : "Keliru sikap");
            const note = el(doc, "div", `think-explain-card ${ok ? "ok" : (pick === null ? "" : "bad")}`);
            note.append(
                el(doc, "strong", "", `${hl.signalLabel} (${kindLabel}) - ${statusText}`),
                el(doc, "span", "", hl.explain)
            );
            row.appendChild(note);
        }

        const verdictOk = chosenVerdict === caseData.verdict ? 1 : 0;
        const denom = redFlagCount === 0 ? Math.max(2, marks.size) : Math.max(marks.size, redFlagCount);
        const rawHighlightScore = Math.max(0, correctMarks - hlFalseAlarms) / denom;
        const highlightScore = Math.min(1, rawHighlightScore);
        const score = Number(((verdictOk * 0.5) + (highlightScore * 0.5)).toFixed(4));

        let falseAlarms = hlFalseAlarms;
        if (chosenVerdict === "manipulatif" && caseData.verdict === "valid_terverifikasi") {
            falseAlarms += 1;
        }
        if (chosenVerdict === "valid_terverifikasi" && caseData.verdict === "manipulatif") {
            missedTraps += 1;
        }

        const verdictLabel = VERDICT_OPTIONS.find((v) => v.id === caseData.verdict)?.label || caseData.verdict;
        forensicBox.classList.remove("hidden");
        forensicBox.append(
            el(doc, "div", `think-explain-card ${verdictOk ? "ok" : "bad"}`, `Putusan Kunci: ${verdictLabel} | Skor Audit: ${Math.round(score * 100)}%`),
            el(doc, "div", "think-feedback", caseData.forensicSummary)
        );

        if (typeof onComplete === "function") {
            onComplete({
                caseId: caseData.id,
                axis: "radar",
                score,
                confidence: chosenConfidence,
                falseAlarms,
                missedTraps
            });
        }
    });
}

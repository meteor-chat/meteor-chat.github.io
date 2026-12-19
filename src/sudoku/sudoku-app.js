import { mountMeteorShell } from "../core/meteor-shell.js";
import { createSudokuAudio } from "./sudoku-audio.js";
import { createFocusMode } from "./sudoku-focus.js";
import {
    BIT,
    COL_OF,
    ROW_OF,
    computeCandidates,
    countGivens,
    findConflicts,
    formatClock,
    getLocalDateKey,
    parseGridString,
    serializeGrid
} from "./sudoku-core.js";
import {
    DIFFICULTY_META,
    DIFFICULTY_ORDER,
    generateDailyPuzzle,
    generatePuzzle
} from "./sudoku-generator.js";
import { solveExact } from "./sudoku-solver.js";
import {
    applyHintStep,
    autoFillNotes,
    checkBoard,
    createGameState,
    eraseCell,
    isGivenCell,
    loadGameState,
    loadPrefs,
    loadStats,
    placeDigit,
    recordWin,
    redoMove,
    restartGame,
    saveGameState,
    savePrefs,
    toggleNote,
    undoMove
} from "./sudoku-state.js";
import { findNextLogicalStep, gradePuzzle } from "./sudoku-techniques.js";

const SAMPLE_XWING_GRID = "000260701680070090190004500820100040004602900050003028009300074040050036703018000";

export function createSudokuApp(doc = document, { autoMountShell = true } = {}) {
    const prefs = loadPrefs();
    const audio = createSudokuAudio(prefs.soundEnabled);
    let state = null;
    let timerId = null;
    let toastTimerId = null;
    let importGrid = new Uint8Array(81);
    let importSelected = 0;
    let validatedImport = null;

    const el = {
        dailyBtn: doc.getElementById("sdk-daily-btn"),
        dailyLabel: doc.getElementById("sdk-daily-label"),
        diffSelect: doc.getElementById("sdk-difficulty-select"),
        newBtn: doc.getElementById("sdk-new-btn"),
        importBtn: doc.getElementById("sdk-import-btn"),
        statsBtn: doc.getElementById("sdk-stats-btn"),
        printBtn: doc.getElementById("sdk-print-btn"),
        soundBtn: doc.getElementById("sdk-sound-btn"),
        soundIcon: doc.getElementById("sdk-sound-icon"),
        printMeta: doc.getElementById("sdk-print-meta"),
        modeBadge: doc.getElementById("sdk-mode-badge"),
        cluesBadge: doc.getElementById("sdk-clues-badge"),
        hintsBadge: doc.getElementById("sdk-hints-badge"),
        timer: doc.getElementById("sdk-timer"),
        pauseBtn: doc.getElementById("sdk-pause-btn"),
        pauseIcon: doc.getElementById("sdk-pause-icon"),
        board: doc.getElementById("sdk-board"),
        pauseCurtain: doc.getElementById("sdk-pause-curtain"),
        resumeBtn: doc.getElementById("sdk-resume-btn"),
        copyLinkBtn: doc.getElementById("sdk-copy-link-btn"),
        copyGridBtn: doc.getElementById("sdk-copy-grid-btn"),
        restartBtn: doc.getElementById("sdk-restart-btn"),
        toast: doc.getElementById("sdk-toast"),
        victoryBanner: doc.getElementById("sdk-victory-banner"),
        victorySummary: doc.getElementById("sdk-victory-summary"),
        victoryNewBtn: doc.getElementById("sdk-victory-new-btn"),
        victoryShareBtn: doc.getElementById("sdk-victory-share-btn"),
        coachCard: doc.getElementById("sdk-coach-card"),
        coachTier: doc.getElementById("sdk-coach-tier"),
        coachName: doc.getElementById("sdk-coach-name"),
        coachStepPill: doc.getElementById("sdk-coach-step-pill"),
        coachText: doc.getElementById("sdk-coach-text"),
        coachNextBtn: doc.getElementById("sdk-coach-next-btn"),
        coachApplyBtn: doc.getElementById("sdk-coach-apply-btn"),
        coachCloseBtn: doc.getElementById("sdk-coach-close-btn"),
        undoBtn: doc.getElementById("sdk-undo-btn"),
        redoBtn: doc.getElementById("sdk-redo-btn"),
        eraseBtn: doc.getElementById("sdk-erase-btn"),
        notesBtn: doc.getElementById("sdk-notes-btn"),
        autoNotesBtn: doc.getElementById("sdk-auto-notes-btn"),
        checkBtn: doc.getElementById("sdk-check-btn"),
        hintBtn: doc.getElementById("sdk-hint-btn"),
        numpad: doc.getElementById("sdk-numpad"),
        importModal: doc.getElementById("sdk-import-modal"),
        importCloseBtn: doc.getElementById("sdk-import-close-btn"),
        importTabText: doc.getElementById("sdk-import-tab-text"),
        importTabGrid: doc.getElementById("sdk-import-tab-grid"),
        importPanelText: doc.getElementById("sdk-import-panel-text"),
        importPanelGrid: doc.getElementById("sdk-import-panel-grid"),
        importTextarea: doc.getElementById("sdk-import-textarea"),
        importSampleBtn: doc.getElementById("sdk-import-sample-btn"),
        importMiniGrid: doc.getElementById("sdk-import-mini-grid"),
        importClearBtn: doc.getElementById("sdk-import-clear-btn"),
        importValidation: doc.getElementById("sdk-import-validation"),
        importPlayBtn: doc.getElementById("sdk-import-play-btn"),
        importCoachBtn: doc.getElementById("sdk-import-coach-btn"),
        statsModal: doc.getElementById("sdk-stats-modal"),
        statsCloseBtn: doc.getElementById("sdk-stats-close-btn"),
        statsBody: doc.getElementById("sdk-stats-body")
    };

    const focus = createFocusMode(doc, el, { render, showToast, startNewDifficultyGame });
    const cellButtons = [];
    const numpadButtons = [];
    const miniCellButtons = [];

    function showToast(msg, conflict = false) {
        if (!el.toast) return;
        el.toast.textContent = msg;
        el.toast.classList.toggle("is-warning", conflict);
        if (toastTimerId) clearTimeout(toastTimerId);
        if (!msg) return;
        toastTimerId = setTimeout(() => {
            if (el.toast) el.toast.textContent = "";
        }, 2800);
    }

    function copyText(text, successMsg) {
        if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            navigator.clipboard.writeText(text).then(
                () => showToast(successMsg),
                () => showToast("Gagal mengakses clipboard browser.")
            );
            return;
        }
        showToast(successMsg);
    }

    function buildBoardDOM() {
        if (!el.board) return;
        el.board.innerHTML = "";
        cellButtons.length = 0;

        for (let i = 0; i < 81; i += 1) {
            const r = ROW_OF[i];
            const c = COL_OF[i];
            const btn = doc.createElement("button");
            btn.type = "button";
            btn.className = "sdk-cell";
            btn.dataset.idx = String(i);
            btn.setAttribute("role", "gridcell");
            btn.setAttribute("aria-label", `Baris ${r + 1} Kolom ${c + 1}`);
            if (c === 2 || c === 5) btn.classList.add("box-right");
            if (r === 2 || r === 5) btn.classList.add("box-bottom");
            if (c === 8) btn.classList.add("edge-right");
            if (r === 8) btn.classList.add("edge-bottom");

            btn.addEventListener("click", () => {
                if (!state || state.paused) return;
                state = { ...state, selectedCell: i };
                render();
            });

            el.board.appendChild(btn);
            cellButtons.push(btn);
        }
    }

    function buildNumpadDOM() {
        if (!el.numpad) return;
        el.numpad.innerHTML = "";
        numpadButtons.length = 0;

        for (let d = 1; d <= 9; d += 1) {
            const btn = doc.createElement("button");
            btn.type = "button";
            btn.className = "sdk-num-btn";
            btn.dataset.digit = String(d);
            btn.setAttribute("aria-label", `Masukkan angka ${d}`);

            const val = doc.createElement("span");
            val.className = "sdk-num-val";
            val.textContent = String(d);

            const rem = doc.createElement("span");
            rem.className = "sdk-num-rem";
            rem.textContent = "9";

            btn.appendChild(val);
            btn.appendChild(rem);

            btn.addEventListener("click", () => applyDigitInput(d));
            el.numpad.appendChild(btn);
            numpadButtons.push({ btn, rem });
        }
    }

    function buildImportMiniGridDOM() {
        if (!el.importMiniGrid) return;
        el.importMiniGrid.innerHTML = "";
        miniCellButtons.length = 0;

        for (let i = 0; i < 81; i += 1) {
            const r = ROW_OF[i];
            const c = COL_OF[i];
            const btn = doc.createElement("button");
            btn.type = "button";
            btn.className = "sdk-mini-cell";
            btn.dataset.miniIdx = String(i);
            if (c === 2 || c === 5) btn.classList.add("box-right");
            if (r === 2 || r === 5) btn.classList.add("box-bottom");
            if (c === 8) btn.classList.add("edge-right");
            if (r === 8) btn.classList.add("edge-bottom");

            btn.addEventListener("click", () => {
                importSelected = i;
                renderImportMiniGrid();
            });
            el.importMiniGrid.appendChild(btn);
            miniCellButtons.push(btn);
        }
    }

    function computeWorkingCandidates() {
        const base = computeCandidates(state.board);
        const merged = new Uint16Array(81);
        for (let i = 0; i < 81; i += 1) {
            if (state.board[i] !== 0) continue;
            if (state.notes[i] !== 0) {
                const overlap = state.notes[i] & base[i];
                merged[i] = overlap !== 0 ? overlap : base[i];
            } else {
                merged[i] = base[i];
            }
        }
        return merged;
    }

    function commitState(nextState, { persist = true } = {}) {
        const wasWon = state ? state.won : false;
        state = nextState;
        if (!wasWon && state.won) {
            recordWin(state);
            audio.playVictory();
        }
        if (persist) {
            saveGameState(state);
        }
        render();
    }

    function applyDigitInput(digit) {
        if (!state || state.paused || state.won) return;
        const idx = state.selectedCell;
        if (isGivenCell(state, idx)) {
            showToast("Sel petunjuk awal tidak dapat diubah.");
            return;
        }
        if (state.notesMode && !focus.active) {
            const next = toggleNote(state, idx, digit);
            audio.playNote();
            commitState(next);
            return;
        }
        const next = placeDigit(state, idx, digit);
        if (!focus.active && findConflicts(next.board).has(idx)) {
            audio.playConflict();
        } else {
            audio.playTap();
        }
        commitState(next);
    }

    function eraseSelected() {
        if (focus.active && !state.board[state.selectedCell]) return;
        const next = eraseCell(state, state.selectedCell);
        if (next === state) return;
        audio.playErase();
        commitState(next);
    }

    function handleHintAction() {
        if (!state || state.paused || state.won) return;
        if (state.activeHint) {
            if (state.hintStage < 3) {
                state = { ...state, hintStage: state.hintStage + 1 };
                audio.playHint();
                render();
                return;
            }
            const next = applyHintStep(state, state.activeHint);
            audio.playTap();
            commitState(next);
            return;
        }

        const cands = computeWorkingCandidates();
        const hint = findNextLogicalStep(state.board, cands, state.solution);
        if (!hint) {
            showToast("Papan sudah selesai.");
            return;
        }
        state = {
            ...state,
            hintsUsed: state.hintsUsed + 1,
            activeHint: hint,
            hintStage: 1
        };
        audio.playHint();
        saveGameState(state);
        render();
    }

    function renderBoard(conflicts) {
        const sel = state.selectedCell;
        const selRow = ROW_OF[sel];
        const selCol = COL_OF[sel];
        const selBox = Math.floor(selRow / 3) * 3 + Math.floor(selCol / 3);
        const selVal = state.board[sel];

        const hint = !focus.active && state.activeHint && state.hintStage >= 2 ? state.activeHint : null;
        const focusSet = new Set(hint ? hint.focusCells : []);
        const regionSet = new Set(hint ? hint.regionCells : []);
        const elimMap = new Map();
        if (hint && hint.eliminations) {
            for (const e of hint.eliminations) {
                elimMap.set(e.index, new Set(e.digits));
            }
        }

        for (let i = 0; i < 81; i += 1) {
            const btn = cellButtons[i];
            if (!btn) continue;

            const r = ROW_OF[i];
            const c = COL_OF[i];
            const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
            const val = state.board[i];
            const given = isGivenCell(state, i);
            const isSel = i === sel;
            const isPeer = !isSel && (r === selRow || c === selCol || b === selBox);
            const isSame = !isSel && selVal > 0 && val === selVal;

            btn.classList.toggle("is-given", given);
            btn.classList.toggle("is-selected", isSel);
            btn.classList.toggle("is-peer", isPeer);
            btn.classList.toggle("is-same", isSame);
            btn.classList.toggle("is-conflict", Boolean(conflicts?.has(i)));
            btn.classList.toggle("is-wrong", !focus.active && state.wrongCells.has(i));
            btn.classList.toggle("is-coach-region", regionSet.has(i));
            btn.classList.toggle("is-coach-focus", focusSet.has(i));

            if (val > 0) {
                btn.textContent = String(val);
            } else {
                const elimSet = elimMap.get(i) || null;
                let notesMask = focus.active ? 0 : state.notes[i];
                if (elimSet && notesMask === 0) {
                    const base = computeCandidates(state.board);
                    notesMask = base[i];
                }
                if (notesMask === 0 && !elimSet) {
                    btn.textContent = "";
                } else {
                    btn.textContent = "";
                    const mini = doc.createElement("span");
                    mini.className = "sdk-notes-grid";
                    for (let d = 1; d <= 9; d += 1) {
                        const span = doc.createElement("span");
                        span.className = "sdk-note-digit";
                        const hasNote = (notesMask & BIT[d]) !== 0;
                        const isElim = Boolean(elimSet && elimSet.has(d));
                        if (isElim) {
                            span.classList.add("is-elim");
                            span.textContent = String(d);
                        } else if (hasNote) {
                            span.textContent = String(d);
                        }
                        mini.appendChild(span);
                    }
                    btn.appendChild(mini);
                }
            }
        }
    }

    function renderNumpad() {
        const counts = new Uint8Array(10);
        for (let i = 0; i < 81; i += 1) {
            const v = state.board[i];
            if (v >= 1 && v <= 9) counts[v] += 1;
        }
        for (let d = 1; d <= 9; d += 1) {
            const item = numpadButtons[d - 1];
            if (!item) continue;
            const remaining = Math.max(0, 9 - counts[d]);
            item.rem.textContent = String(remaining);
            item.btn.classList.toggle("is-complete", remaining === 0);
        }
    }

    function renderCoach() {
        if (!el.coachCard) return;
        const hint = state.activeHint;
        if (focus.active || !hint || state.paused || state.won) {
            el.coachCard.classList.add("hidden");
            return;
        }
        el.coachCard.classList.remove("hidden");
        const stage = Math.min(3, Math.max(1, state.hintStage || 1));
        if (el.coachTier) el.coachTier.textContent = hint.tier;
        if (el.coachName) el.coachName.textContent = hint.name;
        if (el.coachStepPill) el.coachStepPill.textContent = `${stage} / 3`;
        if (el.coachText) el.coachText.textContent = hint.stages[stage - 1] || "";
        if (el.coachNextBtn) {
            el.coachNextBtn.classList.toggle("hidden", stage >= 3);
        }
    }

    function renderStatusAndControls() {
        const meta = DIFFICULTY_META[state.difficulty] || DIFFICULTY_META.sedang;
        const clues = countGivens(state.puzzle);
        const modeText = state.isDaily
            ? `Harian ${state.dateKey} (${meta.label})`
            : state.customSource
                ? `Impor Kustom (${meta.label})`
                : meta.label;

        if (el.modeBadge) el.modeBadge.textContent = modeText;
        if (el.cluesBadge) el.cluesBadge.textContent = `${clues} petunjuk`;
        if (el.hintsBadge) el.hintsBadge.textContent = `Hint: ${state.hintsUsed}`;
        if (el.timer) el.timer.textContent = formatClock(state.elapsedSec);
        if (el.printMeta) el.printMeta.textContent = `${modeText} | ${clues} petunjuk`;
        if (el.diffSelect && DIFFICULTY_META[state.difficulty]) {
            el.diffSelect.value = state.difficulty;
        }
        if (el.dailyBtn) el.dailyBtn.classList.toggle("active", Boolean(state.isDaily));
        if (el.dailyLabel) {
            const stats = loadStats();
            const today = getLocalDateKey();
            const solvedToday = stats.lastDailyWinDate === today;
            el.dailyLabel.textContent = solvedToday ? `Harian (${today} Selesai)` : `Harian ${today}`;
        }

        if (el.pauseCurtain) el.pauseCurtain.classList.toggle("hidden", !state.paused);
        if (el.pauseIcon) {
            el.pauseIcon.className = state.paused ? "ri-play-line" : "ri-pause-line";
        }
        if (el.notesBtn) el.notesBtn.setAttribute("aria-pressed", state.notesMode ? "true" : "false");
        if (el.undoBtn) el.undoBtn.disabled = state.history.length === 0 || state.paused;
        if (el.redoBtn) el.redoBtn.disabled = state.future.length === 0 || state.paused;

        if (el.victoryBanner) {
            el.victoryBanner.classList.toggle("hidden", !state.won);
        }
        if (el.victorySummary && state.won) {
            el.victorySummary.textContent = `Selesai dalam ${formatClock(state.elapsedSec)} dengan ${state.hintsUsed} hint.`;
        }

        if (el.soundBtn) {
            const on = audio.isEnabled();
            el.soundBtn.setAttribute("aria-pressed", on ? "true" : "false");
            if (el.soundIcon) {
                el.soundIcon.className = on ? "ri-volume-up-line" : "ri-volume-mute-line";
            }
        }
    }

    function render() {
        if (!state) return;
        renderBoard(focus.visibleConflicts(state.board));
        renderNumpad();
        renderCoach();
        renderStatusAndControls();
    }

    function startNewDifficultyGame(difficulty) {
        const data = generatePuzzle(difficulty);
        commitState(createGameState(data));
        showToast(`Papan ${DIFFICULTY_META[data.difficulty].label} siap.`);
    }

    function startDailyGame() {
        const today = getLocalDateKey();
        const data = generateDailyPuzzle(today);
        commitState(createGameState(data));
        showToast(`Tantangan Harian ${today} dimuat.`);
    }

    function renderImportMiniGrid() {
        for (let i = 0; i < 81; i += 1) {
            const btn = miniCellButtons[i];
            if (!btn) continue;
            btn.classList.toggle("is-selected", i === importSelected);
            btn.textContent = importGrid[i] > 0 ? String(importGrid[i]) : "";
        }
    }

    function validateImportInput(rawString) {
        const parsed = parseGridString(rawString);
        validatedImport = null;
        if (el.importPlayBtn) el.importPlayBtn.disabled = true;
        if (el.importCoachBtn) el.importCoachBtn.disabled = true;

        if (!parsed) {
            if (el.importValidation) {
                el.importValidation.className = "sdk-validation-box";
                el.importValidation.textContent = "Masukkan tepat 81 karakter angka 1-9 atau 0/titik.";
            }
            return;
        }

        importGrid = parsed;
        renderImportMiniGrid();

        const clues = countGivens(parsed);
        if (clues < 17) {
            if (el.importValidation) {
                el.importValidation.className = "sdk-validation-box is-invalid";
                el.importValidation.textContent = `Hanya ${clues} petunjuk terdeteksi. Papan Sudoku standar membutuhkan minimal 17 petunjuk untuk memiliki solusi unik.`;
            }
            return;
        }

        const exact = solveExact(parsed, 2);
        if (exact.status === "invalid") {
            if (el.importValidation) {
                el.importValidation.className = "sdk-validation-box is-invalid";
                el.importValidation.textContent = "Papan tidak valid: terdapat bentrokan angka atau tidak memiliki solusi.";
            }
            return;
        }

        if (exact.status === "multiple") {
            if (el.importValidation) {
                el.importValidation.className = "sdk-validation-box is-invalid";
                el.importValidation.textContent = `Papan memiliki lebih dari satu solusi (${clues} petunjuk). Tambahkan petunjuk agar solusinya unik.`;
            }
            return;
        }

        const grade = gradePuzzle(parsed);
        const tierLabel = DIFFICULTY_META[grade.difficulty]?.label || "Sedang";
        validatedImport = {
            puzzle: parsed,
            solution: exact.solution,
            difficulty: grade.difficulty,
            customSource: true
        };
        if (el.importPlayBtn) el.importPlayBtn.disabled = false;
        if (el.importCoachBtn) el.importCoachBtn.disabled = false;
        if (el.importValidation) {
            el.importValidation.className = "sdk-validation-box is-valid";
            el.importValidation.textContent = `Solusi Unik Terverifikasi (${clues} petunjuk) - Estimasi tingkat: ${tierLabel} (Teknik puncak: ${grade.maxTechniqueId}).`;
        }
    }

    function openImportModal(prefillText = "") {
        if (!el.importModal) return;
        el.importModal.classList.remove("hidden");
        const initialText = prefillText || "";
        if (el.importTextarea) el.importTextarea.value = initialText;
        if (initialText) {
            validateImportInput(initialText);
        } else {
            importGrid = new Uint8Array(81);
            renderImportMiniGrid();
            validateImportInput("");
        }
    }

    function closeImportModal() {
        el.importModal?.classList.add("hidden");
    }

    function launchImportedGame(openCoach) {
        if (!validatedImport) return;
        closeImportModal();
        let next = createGameState(validatedImport);
        commitState(next);
        if (openCoach) {
            handleHintAction();
        }
    }

    function openStatsModal() {
        if (!el.statsModal || !el.statsBody) return;
        const stats = loadStats();
        const rows = DIFFICULTY_ORDER.map((tier) => {
            const meta = DIFFICULTY_META[tier];
            const entry = stats.winsByTier[tier];
            const bestText = entry.bestSec === null ? "-" : formatClock(entry.bestSec);
            return `<tr><td>${meta.label}</td><td>${entry.wins}</td><td>${bestText}</td></tr>`;
        }).join("");

        el.statsBody.innerHTML = `
            <div class="sdk-stats-summary">
                <div class="sdk-stat-tile"><strong>${stats.totalWins}</strong><span>Total Selesai</span></div>
                <div class="sdk-stat-tile"><strong>${stats.dailyStreak}</strong><span>Streak Harian</span></div>
                <div class="sdk-stat-tile"><strong>${stats.bestDailyStreak}</strong><span>Streak Terbaik</span></div>
            </div>
            <table class="sdk-stats-table">
                <thead><tr><th>Tingkat</th><th>Menang</th><th>Waktu Terbaik</th></tr></thead>
                <tbody>${rows}</tbody>
            </table>
        `;
        el.statsModal.classList.remove("hidden");
    }

    function closeStatsModal() {
        el.statsModal?.classList.add("hidden");
    }

    function moveSelection(dr, dc) {
        const r = (ROW_OF[state.selectedCell] + dr + 9) % 9;
        const c = (COL_OF[state.selectedCell] + dc + 9) % 9;
        state = { ...state, selectedCell: r * 9 + c };
        render();
    }

    function handleKeydown(e) {
        if (focus.dialogOpen || e.defaultPrevented) return;
        if (e.key === " " && e.target?.id === "sdk-focus-btn") return;
        if (focus.active && e.key === "Escape") return focus.exit();
        const modalOpen = el.importModal && !el.importModal.classList.contains("hidden");
        const statsOpen = el.statsModal && !el.statsModal.classList.contains("hidden");

        if (e.key === "Escape") {
            if (modalOpen) {
                closeImportModal();
                return;
            }
            if (statsOpen) {
                closeStatsModal();
                return;
            }
            if (state && state.activeHint) {
                state = { ...state, activeHint: null, hintStage: 0 };
                render();
                return;
            }
        }

        if (modalOpen && el.importPanelGrid && !el.importPanelGrid.classList.contains("hidden")) {
            if (e.key >= "1" && e.key <= "9") {
                e.preventDefault();
                importGrid[importSelected] = Number(e.key);
                const s = serializeGrid(importGrid);
                if (el.importTextarea) el.importTextarea.value = s;
                validateImportInput(s);
                return;
            }
            if (e.key === "0" || e.key === "Backspace" || e.key === "Delete") {
                e.preventDefault();
                importGrid[importSelected] = 0;
                const s = serializeGrid(importGrid);
                if (el.importTextarea) el.importTextarea.value = s;
                validateImportInput(s);
                return;
            }
        }

        const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : "";
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || modalOpen || statsOpen) {
            return;
        }

        if (!state) return;

        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
            e.preventDefault();
            if (e.shiftKey) {
                commitState(redoMove(state));
            } else {
                commitState(undoMove(state));
            }
            return;
        }

        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
            e.preventDefault();
            commitState(redoMove(state));
            return;
        }

        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
            const selectedText = typeof window !== "undefined" && window.getSelection ? String(window.getSelection()) : "";
            if (!selectedText) {
                e.preventDefault();
                copyText(serializeGrid(state.board), "81 digit papan disalin.");
            }
            return;
        }

        const lower = e.key.toLowerCase();
        if (lower === "p") {
            e.preventDefault();
            state = { ...state, paused: !state.paused };
            render();
            return;
        }

        if (state.paused) return;

        if (e.key === "ArrowUp" || lower === "w") {
            e.preventDefault();
            moveSelection(-1, 0);
        } else if (e.key === "ArrowDown" || lower === "s") {
            e.preventDefault();
            moveSelection(1, 0);
        } else if (e.key === "ArrowLeft" || lower === "a") {
            e.preventDefault();
            moveSelection(0, -1);
        } else if (e.key === "ArrowRight" || lower === "d") {
            e.preventDefault();
            moveSelection(0, 1);
        } else if (e.key >= "1" && e.key <= "9") {
            e.preventDefault();
            applyDigitInput(Number(e.key));
        } else if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") {
            e.preventDefault();
            eraseSelected();
        } else if (!focus.active && (e.key === " " || lower === "n")) {
            e.preventDefault();
            state = { ...state, notesMode: !state.notesMode };
            render();
        } else if (!focus.active && lower === "h") {
            e.preventDefault();
            handleHintAction();
        }
    }

    function bindEvents() {
        focus.init();
        el.dailyBtn?.addEventListener("click", startDailyGame);
        el.newBtn?.addEventListener("click", () => startNewDifficultyGame(el.diffSelect?.value || "sedang"));
        el.diffSelect?.addEventListener("change", (e) => startNewDifficultyGame(e.target.value));
        el.importBtn?.addEventListener("click", () => openImportModal(""));
        el.statsBtn?.addEventListener("click", openStatsModal);
        el.printBtn?.addEventListener("click", () => {
            if (typeof window !== "undefined" && typeof window.print === "function") {
                window.print();
            }
        });
        el.soundBtn?.addEventListener("click", () => {
            const next = !audio.isEnabled();
            audio.setEnabled(next);
            savePrefs({ soundEnabled: next });
            if (next) audio.playTap();
            renderStatusAndControls();
        });

        el.pauseBtn?.addEventListener("click", () => {
            state = { ...state, paused: !state.paused };
            render();
        });
        el.resumeBtn?.addEventListener("click", () => {
            state = { ...state, paused: false };
            render();
        });

        el.undoBtn?.addEventListener("click", () => commitState(undoMove(state)));
        el.redoBtn?.addEventListener("click", () => commitState(redoMove(state)));
        el.eraseBtn?.addEventListener("click", eraseSelected);
        el.notesBtn?.addEventListener("click", () => {
            state = { ...state, notesMode: !state.notesMode };
            render();
        });
        el.autoNotesBtn?.addEventListener("click", () => {
            commitState(autoFillNotes(state));
            audio.playNote();
            showToast("Kandidat otomatis diisi ke sel kosong.");
        });
        el.checkBtn?.addEventListener("click", () => {
            if (focus.active) {
                if (!state.paused) focus.check(state.board);
                return;
            }
            const next = checkBoard(state);
            if (next.wrongCells.size > 0) {
                audio.playConflict();
                showToast(`${next.wrongCells.size} sel tidak cocok dengan solusi unik.`);
            } else {
                audio.playTap();
                showToast("Semua angka isian sejauh ini benar.");
            }
            commitState(next);
        });
        el.hintBtn?.addEventListener("click", handleHintAction);

        el.coachNextBtn?.addEventListener("click", handleHintAction);
        el.coachApplyBtn?.addEventListener("click", () => {
            if (!state.activeHint) return;
            const next = applyHintStep(state, state.activeHint);
            audio.playTap();
            commitState(next);
        });
        el.coachCloseBtn?.addEventListener("click", () => {
            state = { ...state, activeHint: null, hintStage: 0 };
            render();
        });

        el.copyLinkBtn?.addEventListener("click", () => {
            const s = serializeGrid(state.puzzle);
            const origin = typeof window !== "undefined" ? window.location.origin : "https://meteor.fqh.workers.dev";
            copyText(`${origin}/sudoku?s=${s}`, "Tautan papan disalin ke clipboard.");
        });
        el.copyGridBtn?.addEventListener("click", () => {
            copyText(serializeGrid(state.board), "81 digit papan disalin.");
        });
        el.restartBtn?.addEventListener("click", () => {
            commitState(restartGame(state));
            showToast("Papan dikembalikan ke kondisi awal.");
        });

        el.victoryNewBtn?.addEventListener("click", () => {
            if (focus.active) focus.openDialog();
            else startNewDifficultyGame(state.difficulty);
        });
        el.victoryShareBtn?.addEventListener("click", () => {
            const meta = DIFFICULTY_META[state.difficulty]?.label || "Sedang";
            const summary = `Meteor Sudoku (${meta}) selesai dalam ${formatClock(state.elapsedSec)} (${state.hintsUsed} hint).`;
            copyText(summary, "Ringkasan hasil disalin.");
        });

        el.importCloseBtn?.addEventListener("click", closeImportModal);
        el.importTabText?.addEventListener("click", () => {
            el.importTabText.classList.add("active");
            el.importTabText.setAttribute("aria-selected", "true");
            el.importTabGrid?.classList.remove("active");
            el.importTabGrid?.setAttribute("aria-selected", "false");
            el.importPanelText?.classList.remove("hidden");
            el.importPanelGrid?.classList.add("hidden");
        });
        el.importTabGrid?.addEventListener("click", () => {
            el.importTabGrid.classList.add("active");
            el.importTabGrid.setAttribute("aria-selected", "true");
            el.importTabText?.classList.remove("active");
            el.importTabText?.setAttribute("aria-selected", "false");
            el.importPanelGrid?.classList.remove("hidden");
            el.importPanelText?.classList.add("hidden");
            renderImportMiniGrid();
        });
        el.importTextarea?.addEventListener("input", (e) => validateImportInput(e.target.value));
        el.importSampleBtn?.addEventListener("click", () => {
            if (el.importTextarea) el.importTextarea.value = SAMPLE_XWING_GRID;
            validateImportInput(SAMPLE_XWING_GRID);
        });
        el.importClearBtn?.addEventListener("click", () => {
            importGrid = new Uint8Array(81);
            if (el.importTextarea) el.importTextarea.value = "";
            renderImportMiniGrid();
            validateImportInput("");
        });
        el.importPlayBtn?.addEventListener("click", () => launchImportedGame(false));
        el.importCoachBtn?.addEventListener("click", () => launchImportedGame(true));

        el.statsCloseBtn?.addEventListener("click", closeStatsModal);
        el.importModal?.addEventListener("click", (e) => {
            if (e.target === el.importModal) closeImportModal();
        });
        el.statsModal?.addEventListener("click", (e) => {
            if (e.target === el.statsModal) closeStatsModal();
        });

        doc.addEventListener("keydown", handleKeydown);
        doc.addEventListener("paste", (e) => {
            if (focus.active) return;
            const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : "";
            if (tag === "INPUT" || tag === "TEXTAREA") return;
            const text = e.clipboardData?.getData("text") || "";
            if (parseGridString(text)) {
                e.preventDefault();
                openImportModal(text.trim());
            }
        });
    }

    function loadInitialGame() {
        let forceDaily = false;
        if (typeof window !== "undefined" && window.location && window.location.search) {
            const params = new URLSearchParams(window.location.search);
            const rawShared = params.get("s");
            if (rawShared) {
                const parsed = parseGridString(rawShared);
                if (parsed) {
                    const exact = solveExact(parsed, 2);
                    if (exact.status === "unique") {
                        const grade = gradePuzzle(parsed);
                        state = createGameState({
                            puzzle: parsed,
                            solution: exact.solution,
                            difficulty: grade.difficulty,
                            customSource: true
                        });
                        return;
                    }
                }
            }
            if (params.get("mode") === "daily") {
                forceDaily = true;
            }
        }

        const todayKey = getLocalDateKey();
        const saved = loadGameState();
        if (forceDaily) {
            if (saved && saved.isDaily && saved.dateKey === todayKey) {
                state = saved;
                return;
            }
            state = createGameState(generateDailyPuzzle(todayKey));
            return;
        }

        if (saved) {
            state = saved;
            return;
        }

        state = createGameState(generateDailyPuzzle(todayKey));
    }

    function startClock() {
        if (timerId) clearInterval(timerId);
        timerId = setInterval(() => {
            if (!state || state.paused || state.won) return;
            const modalOpen = (el.importModal && !el.importModal.classList.contains("hidden"))
                || (el.statsModal && !el.statsModal.classList.contains("hidden"));
            if (modalOpen || focus.dialogOpen) return;
            state = { ...state, elapsedSec: state.elapsedSec + 1 };
            if (el.timer) el.timer.textContent = formatClock(state.elapsedSec);
            if (state.elapsedSec % 5 === 0) {
                saveGameState(state);
            }
        }, 1000);
    }

    function init() {
        if (autoMountShell) {
            mountMeteorShell(doc, {
                activeNav: "think",
                subLinks: [
                    { label: "Overview", href: "/think" },
                    { label: "Literacy L5", href: "/literacy" },
                    { label: "Radar Konsensus", href: "/radar" },
                    { label: "Exoskeleton", href: "/exoskeleton" },
                    { label: "Sudoku", href: "/sudoku", active: true }
                ]
            });
        }
        buildBoardDOM();
        buildNumpadDOM();
        buildImportMiniGridDOM();
        loadInitialGame();
        bindEvents();
        render();
        startClock();
    }

    function destroy() {
        if (timerId) clearInterval(timerId);
        if (toastTimerId) clearTimeout(toastTimerId);
        doc.removeEventListener("keydown", handleKeydown);
        focus.destroy();
    }

    return {
        init,
        destroy,
        getState: () => state,
        startNewDifficultyGame,
        startDailyGame,
        openImportModal,
        openStatsModal
    };
}

if (typeof document !== "undefined" && document.getElementById("sudoku-root")) {
    const app = createSudokuApp(document);
    app.init();
}

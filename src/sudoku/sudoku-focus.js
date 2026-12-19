import { findConflicts } from "./sudoku-core.js";

export function createFocusMode(doc, el, { render, showToast, startNewDifficultyGame }) {
    const mobile = doc.defaultView.matchMedia?.("(max-width: 860px)");
    const toggle = doc.getElementById("sdk-focus-btn");
    const dialog = doc.getElementById("sdk-focus-dialog");
    const difficulty = doc.getElementById("sdk-focus-difficulty");
    const newButton = doc.getElementById("sdk-focus-new");
    const cancel = doc.getElementById("sdk-focus-cancel");
    const confirm = doc.getElementById("sdk-focus-confirm");
    const checkLabel = el.checkBtn.querySelector("span");
    const originalLabel = checkLabel.textContent;
    const originalTitle = el.checkBtn.title;
    let active = false;
    let checkedBoard = null;
    let conflicts = new Set();

    function setActive(next) {
        if (next === active || (next && !mobile?.matches)) return;
        if (dialog.open) dialog.close();
        active = next;
        checkedBoard = null;
        showToast("");
        doc.body.classList.toggle("sdk-focus", active);
        toggle.setAttribute("aria-label", active ? "Keluar dari mode fokus" : "Masuk mode fokus");
        toggle.querySelector("i").className = active ? "ri-fullscreen-exit-line" : "ri-fullscreen-line";
        checkLabel.textContent = active ? "Cek bentrok" : originalLabel;
        el.checkBtn.title = active ? "Periksa angka ganda di baris, kolom, dan blok" : originalTitle;
        render();
        if (!active && !mobile.matches) el.board.querySelector(".is-selected")?.focus();
        else toggle.focus();
    }

    function toggleMode() {
        setActive(!active);
    }

    function exit() {
        setActive(false);
    }

    function openDialog() {
        difficulty.value = el.diffSelect.value;
        dialog.showModal();
    }

    function cancelDialog() {
        dialog.close();
    }

    function confirmDialog() {
        if (!dialog.open || !difficulty.value) return;
        dialog.close();
        startNewDifficultyGame(difficulty.value);
        newButton.focus();
    }

    function check(board) {
        checkedBoard = board;
        conflicts = findConflicts(board);
        render();
        showToast(conflicts.size ? `${conflicts.size} sel bentrok.` : "Tidak ada bentrok.", conflicts.size > 0);
    }

    function visibleConflicts(board) {
        if (!active) return findConflicts(board);
        if (checkedBoard && checkedBoard !== board) {
            checkedBoard = null;
            showToast("");
        }
        return checkedBoard ? conflicts : null;
    }

    function init() {
        difficulty.replaceChildren(...Array.from(el.diffSelect.options, option => option.cloneNode(true)));
        mobile?.addEventListener("change", exit);
        toggle.addEventListener("click", toggleMode);
        newButton.addEventListener("click", openDialog);
        cancel.addEventListener("click", cancelDialog);
        confirm.addEventListener("click", confirmDialog);
    }

    function destroy() {
        mobile?.removeEventListener("change", exit);
        toggle.removeEventListener("click", toggleMode);
        newButton.removeEventListener("click", openDialog);
        cancel.removeEventListener("click", cancelDialog);
        confirm.removeEventListener("click", confirmDialog);
        exit();
    }

    return {
        init, destroy, exit, check, visibleConflicts, openDialog,
        get active() { return active; },
        get dialogOpen() { return dialog.open; }
    };
}

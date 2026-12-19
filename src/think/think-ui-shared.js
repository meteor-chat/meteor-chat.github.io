export function el(doc, tag, className = "", text = "") {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null && text !== "") node.textContent = String(text);
    return node;
}

export function thinkSubLinks(activeId) {
    return [
        { label: "Overview", href: "/think", active: activeId === "overview" },
        { label: "Literacy L5", href: "/literacy", active: activeId === "literacy" },
        { label: "Radar Konsensus", href: "/radar", active: activeId === "radar" },
        { label: "Exoskeleton", href: "/exoskeleton", active: activeId === "exoskeleton" },
        { label: "Sudoku", href: "/sudoku", active: activeId === "sudoku" }
    ];
}

export function setPressedGroup(buttons, activeEl) {
    for (const btn of buttons) {
        const on = btn === activeEl;
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-pressed", on ? "true" : "false");
    }
}

const CONFIDENCE_OPTIONS = Object.freeze([
    { id: "ragu", label: "Ragu (40%)" },
    { id: "yakin", label: "Yakin (70%)" },
    { id: "sangat_yakin", label: "Sangat Yakin (95%)" }
]);

export function createConfidenceBar(doc, onSelect) {
    const wrap = el(doc, "div", "think-conf-wrap");
    const title = el(doc, "div", "think-axis-label", "Seberapa yakin Anda sebelum melihat pembahasan?");
    const bar = el(doc, "div", "think-conf-bar");
    const btns = [];

    for (const opt of CONFIDENCE_OPTIONS) {
        const btn = el(doc, "button", "think-mini-pill", opt.label);
        btn.type = "button";
        btn.dataset.conf = opt.id;
        btn.setAttribute("aria-pressed", "false");
        btn.addEventListener("click", () => {
            if (btn.disabled) return;
            setPressedGroup(btns, btn);
            onSelect(opt.id);
        });
        btns.push(btn);
        bar.appendChild(btn);
    }

    wrap.append(title, bar);
    return { wrap, buttons: btns };
}

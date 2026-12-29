import { LADDER_RUNGS, findRung, findItem } from "./ladder-data.js";

function el(doc, tag, className = "", text = "") {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null && text !== "") {
        node.textContent = String(text);
    }
    return node;
}

function renderFormula(doc, latex, fallbackText) {
    const wrap = el(doc, "div", "ladder-formula");
    if (typeof globalThis.katex?.render === "function" && latex) {
        try {
            globalThis.katex.render(latex, wrap, { throwOnError: false, displayMode: false });
            return wrap;
        } catch {}
    }
    wrap.textContent = fallbackText || latex || "";
    return wrap;
}

function syncUrl(historyApi, locationObj, rungId, itemId) {
    if (!historyApi?.replaceState || !locationObj) return;
    try {
        const params = new URLSearchParams(locationObj.search || "");
        if (rungId) params.set("step", rungId);
        else params.delete("step");
        if (itemId) params.set("item", itemId);
        else params.delete("item");
        const query = params.toString();
        const nextUrl = `${locationObj.pathname || "/ladder"}${query ? `?${query}` : ""}`;
        historyApi.replaceState(null, "", nextUrl);
    } catch {}
}

function readInitialSelection(locationObj) {
    if (!locationObj?.search) return { rungId: null, itemId: null };
    try {
        const params = new URLSearchParams(locationObj.search);
        const itemParam = params.get("item");
        if (itemParam) {
            const hit = findItem(itemParam);
            if (hit) return { rungId: hit.rung.id, itemId: hit.item.id };
        }
        const stepParam = params.get("step");
        if (stepParam && findRung(stepParam)) {
            return { rungId: stepParam, itemId: null };
        }
    } catch {}
    return { rungId: null, itemId: null };
}

export function createLadderApp(
    doc = document,
    {
        historyApi = doc.defaultView?.history,
        locationObj = doc.defaultView?.location
    } = {}
) {
    const mainEl = doc.getElementById("ladder-main");
    const listEl = doc.getElementById("ladder-list");
    const panelEl = doc.getElementById("ladder-panel");
    if (!mainEl || !listEl || !panelEl) return null;

    const orderedRungs = [...LADDER_RUNGS].reverse();
    const buttonMap = new Map();
    let activeRungId = null;
    let activeItemId = null;
    let lastTriggerRungId = null;

    function buildLinkGroup(label, ids, onJump) {
        const cleanHits = ids.map((id) => findItem(id)).filter(Boolean);
        if (cleanHits.length === 0) return null;
        const row = el(doc, "div", "ladder-link-row");
        row.appendChild(el(doc, "span", "ladder-link-label", label));
        const chips = el(doc, "div", "ladder-chip-list");
        for (const hit of cleanHits) {
            const chip = el(doc, "button", "ladder-chip", `${hit.rung.step}. ${hit.item.title}`);
            chip.type = "button";
            chip.dataset.jumpRung = hit.rung.id;
            chip.dataset.jumpItem = hit.item.id;
            chip.addEventListener("click", () => onJump(hit.rung.id, hit.item.id));
            chips.appendChild(chip);
        }
        row.appendChild(chips);
        return row;
    }

    function syncRungButtons() {
        for (const [id, btn] of buttonMap.entries()) {
            const isOpen = id === activeRungId;
            btn.classList.toggle("active", isOpen);
            btn.setAttribute("aria-expanded", isOpen ? "true" : "false");
            if (isOpen) btn.setAttribute("aria-current", "true");
            else btn.removeAttribute("aria-current");
        }
    }

    function renderList() {
        listEl.textContent = "";
        buttonMap.clear();
        orderedRungs.forEach((rung, idx) => {
            const li = el(doc, "li", "ladder-step-item");
            const visualOffset = orderedRungs.length - 1 - idx;
            li.style.setProperty("--rung-pos", String(visualOffset));
            li.dataset.tier = rung.tier.toLowerCase();

            const btn = el(doc, "button", "ladder-step-btn");
            btn.type = "button";
            btn.id = `ladder-btn-${rung.id}`;
            btn.dataset.rungId = rung.id;
            btn.setAttribute("aria-expanded", "false");
            btn.setAttribute("aria-controls", "ladder-panel");

            const lead = el(doc, "span", "ladder-step-lead");
            const num = el(doc, "span", "ladder-step-num", String(rung.step));
            const label = el(doc, "span", "ladder-step-label", rung.label);
            lead.append(num, label);

            const meta = el(doc, "span", "ladder-step-meta", rung.tier === "Fondasi" ? "Fondasi" : `${rung.items.length}`);

            btn.append(lead, meta);
            btn.addEventListener("click", () => {
                if (activeRungId === rung.id) {
                    closePanel(true);
                } else {
                    openRung(rung.id, null, { moveFocus: true });
                }
            });
            btn.addEventListener("keydown", (event) => handleRungKeydown(event, idx));

            buttonMap.set(rung.id, btn);
            li.appendChild(btn);
            listEl.appendChild(li);
        });
    }

    function handleRungKeydown(event, idx) {
        const key = event.key;
        let nextIdx = -1;
        if (key === "ArrowUp") nextIdx = idx - 1;
        else if (key === "ArrowDown") nextIdx = idx + 1;
        else if (key === "Home") nextIdx = 0;
        else if (key === "End") nextIdx = orderedRungs.length - 1;
        if (nextIdx < 0 || nextIdx >= orderedRungs.length) return;
        event.preventDefault();
        const target = buttonMap.get(orderedRungs[nextIdx].id);
        target?.focus();
    }

    function renderPanel(rung) {
        panelEl.textContent = "";

        const topbar = el(doc, "div", "ladder-panel-topbar");
        const backBtn = el(doc, "button", "ladder-panel-back", "7 Tangga");
        backBtn.type = "button";
        backBtn.addEventListener("click", () => closePanel(true));

        const headMeta = el(doc, "div", "ladder-panel-meta");
        headMeta.appendChild(el(doc, "span", "ladder-tier-badge", `Tangga ${rung.step} / 7 · ${rung.tier}`));

        const controls = el(doc, "div", "ladder-panel-controls");
        const prevRung = findRungByStep(rung.step - 1);
        const nextRung = findRungByStep(rung.step + 1);

        const prevBtn = el(doc, "button", "ladder-icon-btn", "‹");
        prevBtn.type = "button";
        prevBtn.dataset.stepNav = "prev";
        prevBtn.setAttribute("aria-label", prevRung ? `Turun ke ${prevRung.label}` : "Sudah di tangga terbawah");
        prevBtn.disabled = !prevRung;
        prevBtn.addEventListener("click", () => {
            if (prevRung) openRung(prevRung.id, null, { moveFocus: true });
        });

        const nextBtn = el(doc, "button", "ladder-icon-btn", "›");
        nextBtn.type = "button";
        nextBtn.dataset.stepNav = "next";
        nextBtn.setAttribute("aria-label", nextRung ? `Naik ke ${nextRung.label}` : "Sudah di tangga tertinggi");
        nextBtn.disabled = !nextRung;
        nextBtn.addEventListener("click", () => {
            if (nextRung) openRung(nextRung.id, null, { moveFocus: true });
        });

        const closeBtn = el(doc, "button", "ladder-close-btn", "Tutup");
        closeBtn.type = "button";
        closeBtn.setAttribute("aria-label", "Tutup panel tangga");
        closeBtn.addEventListener("click", () => closePanel(true));

        controls.append(prevBtn, nextBtn, closeBtn);
        topbar.append(backBtn, headMeta, controls);

        const header = el(doc, "div", "ladder-panel-header");
        const title = el(doc, "h2", "ladder-panel-title", rung.label);
        title.id = "ladder-panel-title";
        title.tabIndex = -1;
        const tagline = el(doc, "p", "ladder-panel-tagline", rung.tagline);
        header.append(title, tagline);

        const analogyBox = el(doc, "div", "ladder-analogy");
        analogyBox.append(
            el(doc, "div", "ladder-analogy-title", rung.analogyTitle),
            el(doc, "p", "ladder-analogy-text", rung.analogy)
        );

        const itemsWrap = el(doc, "div", "ladder-items");
        for (const item of rung.items) {
            const card = el(doc, "article", "ladder-item-card");
            card.id = `item-${item.id}`;
            card.dataset.itemId = item.id;
            if (item.id === activeItemId) card.classList.add("is-target");

            const cardHead = el(doc, "div", "ladder-item-head");
            cardHead.appendChild(el(doc, "h3", "ladder-item-title", item.title));
            card.appendChild(cardHead);

            if (item.formulaLatex || item.formulaText) {
                card.appendChild(renderFormula(doc, item.formulaLatex, item.formulaText));
            }

            card.appendChild(el(doc, "p", "ladder-item-summary", item.summary));
            if (item.note) {
                card.appendChild(el(doc, "p", "ladder-item-note", item.note));
            }

            const fromRow = buildLinkGroup("Dari", item.fromIds, (rId, iId) => openRung(rId, iId, { moveFocus: true }));
            const toRow = buildLinkGroup("Menuju", item.toIds, (rId, iId) => openRung(rId, iId, { moveFocus: true }));
            if (fromRow || toRow) {
                const links = el(doc, "div", "ladder-item-links");
                if (fromRow) links.appendChild(fromRow);
                if (toRow) links.appendChild(toRow);
                card.appendChild(links);
            }

            if (item.externalHref) {
                const ext = el(doc, "a", "ladder-ext-link", "Coba di Math Lab");
                ext.href = item.externalHref;
                card.appendChild(ext);
            }

            itemsWrap.appendChild(card);
        }

        panelEl.append(topbar, header, analogyBox, itemsWrap);
    }

    function findRungByStep(stepNum) {
        return LADDER_RUNGS.find((r) => r.step === stepNum) || null;
    }

    function openRung(rungId, itemId = null, { moveFocus = false, skipUrl = false } = {}) {
        const rung = findRung(rungId);
        if (!rung) return;
        activeRungId = rung.id;
        activeItemId = itemId;
        lastTriggerRungId = rung.id;

        mainEl.dataset.open = "true";
        panelEl.classList.remove("hidden");
        renderPanel(rung);
        syncRungButtons();
        if (!skipUrl) syncUrl(historyApi, locationObj, activeRungId, activeItemId);

        const targetCard = activeItemId ? doc.getElementById(`item-${activeItemId}`) : null;
        if (targetCard) {
            targetCard.scrollIntoView?.({ block: "nearest" });
        } else {
            panelEl.scrollTop = 0;
        }

        if (moveFocus) {
            const titleEl = doc.getElementById("ladder-panel-title");
            if (targetCard) {
                targetCard.tabIndex = -1;
                targetCard.focus({ preventScroll: true });
            } else {
                titleEl?.focus({ preventScroll: true });
            }
        }
    }

    function closePanel(restoreFocus = false) {
        const prevId = lastTriggerRungId || activeRungId;
        activeRungId = null;
        activeItemId = null;
        mainEl.dataset.open = "false";
        panelEl.classList.add("hidden");
        panelEl.textContent = "";
        syncRungButtons();
        syncUrl(historyApi, locationObj, null, null);
        if (restoreFocus && prevId) {
            buttonMap.get(prevId)?.focus();
        }
    }

    doc.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && activeRungId) {
            event.preventDefault();
            closePanel(true);
        }
    });

    renderList();

    const initial = readInitialSelection(locationObj);
    if (initial.rungId) {
        openRung(initial.rungId, initial.itemId, { moveFocus: false, skipUrl: true });
    }

    return {
        openRung,
        closePanel,
        getState: () => ({ rungId: activeRungId, itemId: activeItemId })
    };
}

if (typeof document !== "undefined" && document.getElementById("ladder-list")) {
    createLadderApp(document);
}

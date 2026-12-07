import {
    getCategoryUrl,
    parseCategoryUrl,
    getScientistsUrl,
    getScientistUrl,
    parseScientistUrl
} from "./math-routes.js";
import {
    SCIENTISTS,
    getScientistBySlug,
    getScientistsForFormula,
    getScientistFormulaCount,
    matchesScientistQuery
} from "./math-scientists.js";
import { FORMULA_NAMES } from "./math-formula-names.js";
import {
    renderScientistSubFilters,
    updateScientistSubFilterState,
    renderScientistGrid,
    renderScientistDetail,
    destroyConstellationObserver,
    redrawActiveConstellation
} from "./math-scientists-ui.js";
import { openLandmarkModal, closeLandmarkModal } from "./math-landmark-modal.js";

let buttons = [];
let cards = [];
let activeFilter = null;
let activeMode = "subjects";
let activeScientistGroup = null;
let activeScientistSlug = null;
let searchQuery = "";

let searchInput = null;
let searchClearBtn = null;
let counterEl = null;
let emptyStateEl = null;
let emptyResetBtn = null;
let modeSwitcherEl = null;
let subjectsPanelEl = null;
let scientistsPanelEl = null;
let scientistFilterWrapEl = null;
let scientistFilterContainerEl = null;
let scientistGridEl = null;
let scientistDetailEl = null;

let boundContainer = null;
let boundSearchInput = null;
let boundClearBtn = null;
let boundResetBtn = null;
let boundModeSwitcher = null;
let windowBound = false;
let formulaHandlers = { onOpen: null, onWarm: null };

export { redrawActiveConstellation };

function ensureElements() {
    if (buttons.length === 0 || !buttons[0]?.isConnected) {
        buttons = Array.from(document.querySelectorAll("#math-filter-container .math-filter-btn"));
    }
    if (cards.length === 0 || !cards[0]?.isConnected) {
        cards = Array.from(document.querySelectorAll(".math-grid .math-card[data-formula]"));
    }
    if (!searchInput || !searchInput.isConnected) {
        searchInput = document.getElementById("math-search-input");
    }
    if (!searchClearBtn || !searchClearBtn.isConnected) {
        searchClearBtn = document.getElementById("math-search-clear");
    }
    if (!counterEl || !counterEl.isConnected) {
        counterEl = document.getElementById("math-search-counter");
    }
    if (!emptyStateEl || !emptyStateEl.isConnected) {
        emptyStateEl = document.getElementById("math-empty-state");
    }
    if (!emptyResetBtn || !emptyResetBtn.isConnected) {
        emptyResetBtn = document.getElementById("math-empty-reset");
    }
    if (!modeSwitcherEl || !modeSwitcherEl.isConnected) {
        modeSwitcherEl = document.getElementById("math-mode-switcher");
    }
    if (!subjectsPanelEl || !subjectsPanelEl.isConnected) {
        subjectsPanelEl = document.getElementById("math-subjects-panel");
    }
    if (!scientistsPanelEl || !scientistsPanelEl.isConnected) {
        scientistsPanelEl = document.getElementById("math-scientists-panel");
    }
    if (!scientistFilterWrapEl || !scientistFilterWrapEl.isConnected) {
        scientistFilterWrapEl = document.getElementById("math-scientist-filter-wrap");
    }
    if (!scientistFilterContainerEl || !scientistFilterContainerEl.isConnected) {
        scientistFilterContainerEl = document.getElementById("math-scientist-filter-container");
    }
    if (!scientistGridEl || !scientistGridEl.isConnected) {
        scientistGridEl = document.getElementById("math-scientist-grid");
    }
    if (!scientistDetailEl || !scientistDetailEl.isConnected) {
        scientistDetailEl = document.getElementById("math-scientist-detail");
    }
}

function updateUrlHistory(targetUrl, stateObj, options = {}) {
    if (options.pushHistory === true) {
        if (window.location.pathname !== targetUrl && window.location.pathname !== targetUrl + "/") {
            history.pushState(stateObj, "", targetUrl);
        }
    } else if (options.replaceHistory === true) {
        if (window.location.pathname !== targetUrl && window.location.pathname !== targetUrl + "/") {
            history.replaceState(stateObj, "", targetUrl);
        }
    }
}

function syncModeUi() {
    ensureElements();
    const isScientists = activeMode === "scientists";

    if (modeSwitcherEl) {
        modeSwitcherEl.querySelectorAll(".math-mode-tab").forEach((tab) => {
            const tabMode = tab.dataset.mode || "subjects";
            const selected = tabMode === activeMode;
            tab.classList.toggle("active", selected);
            tab.setAttribute("aria-selected", String(selected));
            tab.setAttribute("tabindex", selected ? "0" : "-1");
        });
    }

    if (subjectsPanelEl) subjectsPanelEl.classList.toggle("hidden", isScientists);
    if (scientistsPanelEl) scientistsPanelEl.classList.toggle("hidden", !isScientists);

    if (searchInput) {
        searchInput.placeholder = isScientists
            ? "Cari ilmuwan, bidang, atau rumus... (tekan /)"
            : "Cari rumus, kategori, atau ilmuwan... (tekan /)";
    }
}

export function setFormulaHandlers(handlers = {}) {
    formulaHandlers = {
        onOpen: handlers.onOpen || null,
        onWarm: handlers.onWarm || null
    };
}

export function getActiveFilter() {
    return activeFilter;
}

export function getSearchQuery() {
    return searchQuery;
}

export function getViewState() {
    return {
        mode: activeMode,
        category: activeFilter,
        scientistGroup: activeScientistGroup,
        scientistSlug: activeScientistSlug
    };
}

function updateCardVisibility() {
    ensureElements();
    const query = (searchQuery || "").trim().toLowerCase();
    let visibleCount = 0;

    cards.forEach((card) => {
        const cat = card.dataset.category || "";
        const formulaId = card.dataset.formula || "";
        const titleEl = card.querySelector(".math-card-title");
        const keywords = card.dataset.keywords || card.getAttribute("aria-label") || "";
        const title = (titleEl ? titleEl.textContent : "") || keywords;
        const aria = keywords.toLowerCase();

        const catMatches = !activeFilter || cat === activeFilter;
        let searchMatches = true;

        if (query.length > 0) {
            const idMatch = formulaId === query || `#${formulaId}` === query || `#0${formulaId}` === query;
            const titleMatch = title.toLowerCase().includes(query);
            const catSearchMatch = cat.toLowerCase().includes(query);
            const ariaMatch = aria.includes(query);
            const scientistMatch = getScientistsForFormula(Number(formulaId)).some(
                (s) => s.name.toLowerCase().includes(query) || s.shortName.toLowerCase().includes(query)
            );
            searchMatches = idMatch || titleMatch || catSearchMatch || ariaMatch || scientistMatch;
        }

        const isVisible = catMatches && searchMatches;
        if (card.classList.contains("math-hidden") !== !isVisible) {
            card.classList.toggle("math-hidden", !isVisible);
        }
        if (isVisible) visibleCount++;
    });

    const comingSoonCard = document.querySelector(".math-grid .math-card.disabled");
    if (comingSoonCard) {
        const hideSoon = Boolean(activeFilter || query.length > 0);
        if (comingSoonCard.classList.contains("math-hidden") !== hideSoon) {
            comingSoonCard.classList.toggle("math-hidden", hideSoon);
        }
    }

    if (activeMode === "subjects") {
        if (counterEl) {
            const nextCounter = !activeFilter && query.length === 0
                ? `Menampilkan ${cards.length} rumus`
                : `Menampilkan ${visibleCount} dari ${cards.length} rumus`;
            if (counterEl.textContent !== nextCounter) counterEl.textContent = nextCounter;
        }

        if (emptyStateEl) {
            const hideEmpty = visibleCount > 0;
            if (emptyStateEl.classList.contains("hidden") !== hideEmpty) {
                emptyStateEl.classList.toggle("hidden", hideEmpty);
            }
        }
    }
}

function updateScientistsVisibility() {
    ensureElements();
    if (activeMode !== "scientists") return;

    if (activeScientistSlug) {
        const scientist = getScientistBySlug(activeScientistSlug);
        if (scientist && scientistDetailEl) {
            if (scientistFilterWrapEl) scientistFilterWrapEl.classList.add("hidden");
            if (scientistGridEl) scientistGridEl.classList.add("hidden");
            scientistDetailEl.classList.remove("hidden");
            if (emptyStateEl) emptyStateEl.classList.add("hidden");
            if (counterEl) {
                const count = getScientistFormulaCount(scientist);
                counterEl.textContent = `Menampilkan ${count} rumus oleh ${scientist.shortName}`;
            }
            return;
        }
        activeScientistSlug = null;
    }

    if (scientistDetailEl) scientistDetailEl.classList.add("hidden");
    if (scientistFilterWrapEl) scientistFilterWrapEl.classList.remove("hidden");
    if (scientistGridEl) scientistGridEl.classList.remove("hidden");

    const filtered = SCIENTISTS.filter((s) => {
        const groupMatches = !activeScientistGroup || s.group === activeScientistGroup;
        const queryMatches = matchesScientistQuery(s, searchQuery, FORMULA_NAMES);
        return groupMatches && queryMatches;
    });

    if (scientistFilterContainerEl) {
        updateScientistSubFilterState(scientistFilterContainerEl, activeScientistGroup);
    }

    const visibleCount = renderScientistGrid(scientistGridEl, filtered, (slug) => {
        openScientist(slug, { pushHistory: true });
    });

    if (counterEl) {
        const nextCounter = !activeScientistGroup && !searchQuery
            ? `Menampilkan ${SCIENTISTS.length} ilmuwan`
            : `Menampilkan ${visibleCount} dari ${SCIENTISTS.length} ilmuwan`;
        if (counterEl.textContent !== nextCounter) counterEl.textContent = nextCounter;
    }

    if (emptyStateEl) {
        const hideEmpty = visibleCount > 0;
        if (emptyStateEl.classList.contains("hidden") !== hideEmpty) {
            emptyStateEl.classList.toggle("hidden", hideEmpty);
        }
    }
}

export function applyScientistGroup(group) {
    ensureElements();
    activeScientistGroup = group || null;
    activeScientistSlug = null;
    destroyConstellationObserver();
    updateScientistsVisibility();
}

export function openScientist(slug, options = {}) {
    ensureElements();
    const scientist = getScientistBySlug(slug);
    if (!scientist) {
        closeScientist(options);
        return;
    }

    activeMode = "scientists";
    activeScientistSlug = scientist.slug;
    syncModeUi();

    if (scientistDetailEl) {
        closeLandmarkModal();
        renderScientistDetail(scientistDetailEl, scientist, {
            onBack: () => closeScientist({ pushHistory: true }),
            onOpenFormula: (id, btn) => {
                if (formulaHandlers.onOpen) formulaHandlers.onOpen(id, btn);
            },
            onWarmFormula: (id) => {
                if (formulaHandlers.onWarm) formulaHandlers.onWarm(id);
            },
            onOpenLandmark: (key, btn) => {
                openLandmarkModal(key, {
                    activeScientistSlug: scientist.slug,
                    onSelectScientist: (targetSlug) => openScientist(targetSlug, { pushHistory: true }),
                    triggerEl: btn
                });
            }
        });
    }

    updateScientistsVisibility();
    document.title = `${scientist.name} - Meteor`;

    const targetUrl = getScientistUrl(scientist.slug);
    updateUrlHistory(targetUrl, { mode: "scientists", scientistSlug: scientist.slug }, options);
}

export function closeScientist(options = {}) {
    ensureElements();
    closeLandmarkModal();
    activeScientistSlug = null;
    destroyConstellationObserver();

    if (activeMode === "scientists") {
        updateScientistsVisibility();
        document.title = "Ilmuwan - Meteor";
        updateUrlHistory(getScientistsUrl(), { mode: "scientists", scientistSlug: null }, options);
    }
}

export function setViewMode(mode, options = {}) {
    ensureElements();
    closeLandmarkModal();
    const nextMode = mode === "scientists" ? "scientists" : "subjects";
    activeMode = nextMode;

    if (nextMode === "subjects") {
        activeScientistSlug = null;
        destroyConstellationObserver();
        syncModeUi();
        updateCardVisibility();
        document.title = activeFilter ? `${activeFilter} - Meteor` : "Math - Meteor";
        const targetUrl = activeFilter ? getCategoryUrl(activeFilter) : "/math";
        updateUrlHistory(targetUrl, { mode: "subjects", category: activeFilter }, options);
        return;
    }

    const requestedSlug = options.slug !== undefined ? options.slug : activeScientistSlug;
    if (requestedSlug && getScientistBySlug(requestedSlug)) {
        openScientist(requestedSlug, options);
        return;
    }

    activeScientistSlug = null;
    destroyConstellationObserver();
    syncModeUi();
    updateScientistsVisibility();
    document.title = "Ilmuwan - Meteor";
    updateUrlHistory(getScientistsUrl(), { mode: "scientists", scientistSlug: null }, options);
}

export function setSearchQuery(query) {
    ensureElements();
    searchQuery = (query || "").trim();
    if (searchInput && searchInput.value !== searchQuery) {
        searchInput.value = searchQuery;
    }
    if (searchClearBtn) {
        searchClearBtn.classList.toggle("hidden", searchQuery.length === 0);
    }

    if (activeMode === "scientists") {
        if (searchQuery.length > 0 && activeScientistSlug) {
            closeScientist({ pushHistory: true });
            return;
        }
        updateScientistsVisibility();
    } else {
        updateCardVisibility();
    }
}

export function applyFilter(category, options = {}) {
    ensureElements();
    activeFilter = category || null;
    if (activeMode !== "subjects") {
        activeMode = "subjects";
        activeScientistSlug = null;
        destroyConstellationObserver();
        syncModeUi();
    }

    buttons.forEach((b) => {
        const bFilter = b.dataset.filter || null;
        const isActive = activeFilter ? bFilter === activeFilter : (!bFilter || bFilter === "");
        b.classList.toggle("active", isActive);
        b.setAttribute("aria-pressed", String(isActive));
    });

    updateCardVisibility();

    if (activeFilter) {
        document.title = `${activeFilter} - Meteor`;
    } else {
        document.title = "Math - Meteor";
    }

    const targetUrl = activeFilter ? getCategoryUrl(activeFilter) : "/math";
    updateUrlHistory(targetUrl, { mode: "subjects", category: activeFilter }, options);
}

export function resetAllFilters() {
    setSearchQuery("");
    if (activeMode === "scientists") {
        activeScientistGroup = null;
        closeScientist({ pushHistory: true });
    } else {
        applyFilter(null, { pushHistory: true });
    }
}

export function initFilters() {
    const container = document.getElementById("math-filter-container");
    const grid = document.querySelector(".math-grid");
    if (!container || !grid) return;

    buttons = Array.from(container.querySelectorAll(".math-filter-btn"));
    cards = Array.from(grid.querySelectorAll(".math-card[data-formula]"));
    searchInput = document.getElementById("math-search-input");
    searchClearBtn = document.getElementById("math-search-clear");
    counterEl = document.getElementById("math-search-counter");
    emptyStateEl = document.getElementById("math-empty-state");
    emptyResetBtn = document.getElementById("math-empty-reset");
    modeSwitcherEl = document.getElementById("math-mode-switcher");
    subjectsPanelEl = document.getElementById("math-subjects-panel");
    scientistsPanelEl = document.getElementById("math-scientists-panel");
    scientistFilterWrapEl = document.getElementById("math-scientist-filter-wrap");
    scientistFilterContainerEl = document.getElementById("math-scientist-filter-container");
    scientistGridEl = document.getElementById("math-scientist-grid");
    scientistDetailEl = document.getElementById("math-scientist-detail");

    activeFilter = null;
    activeMode = "subjects";
    activeScientistGroup = null;
    activeScientistSlug = null;
    searchQuery = "";
    destroyConstellationObserver();

    buttons.forEach((b) => {
        const cat = b.dataset.filter;
        const countSpan = b.querySelector(".math-filter-count");
        if (countSpan) {
            const nextVal = !cat
                ? String(cards.length)
                : String(cards.filter((c) => c.dataset.category === cat).length);
            if (countSpan.textContent !== nextVal) countSpan.textContent = nextVal;
        }
    });

    if (scientistFilterContainerEl) {
        renderScientistSubFilters(scientistFilterContainerEl, activeScientistGroup, (nextGroup) => {
            applyScientistGroup(nextGroup);
        });
    }

    const scientistRoute = parseScientistUrl(window.location.pathname);
    if (scientistRoute) {
        setViewMode("scientists", { slug: scientistRoute.slug, pushHistory: false });
    } else {
        const initialRoute = parseCategoryUrl(window.location.pathname);
        if (initialRoute) {
            applyFilter(initialRoute.category, { pushHistory: false });
        } else {
            syncModeUi();
            updateCardVisibility();
        }
    }

    if (boundContainer !== container) {
        boundContainer = container;
        container.addEventListener("click", (e) => {
            const btn = e.target.closest(".math-filter-btn");
            if (!btn) return;
            const category = btn.dataset.filter || null;
            const next = activeFilter === category ? null : category;
            applyFilter(next, { pushHistory: true });
        });
    }

    if (modeSwitcherEl && boundModeSwitcher !== modeSwitcherEl) {
        boundModeSwitcher = modeSwitcherEl;
        modeSwitcherEl.addEventListener("click", (e) => {
            const tab = e.target.closest(".math-mode-tab");
            if (!tab) return;
            const nextMode = tab.dataset.mode || "subjects";
            if (nextMode !== activeMode) {
                setViewMode(nextMode, { slug: null, pushHistory: true });
            } else if (nextMode === "scientists" && activeScientistSlug) {
                closeScientist({ pushHistory: true });
            }
        });

        modeSwitcherEl.addEventListener("keydown", (e) => {
            const tabs = Array.from(modeSwitcherEl.querySelectorAll(".math-mode-tab"));
            if (tabs.length < 2) return;
            const currentIdx = tabs.indexOf(e.target.closest(".math-mode-tab"));
            if (currentIdx < 0) return;

            let nextIdx = -1;
            if (e.key === "ArrowRight") nextIdx = (currentIdx + 1) % tabs.length;
            else if (e.key === "ArrowLeft") nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
            else if (e.key === "Home") nextIdx = 0;
            else if (e.key === "End") nextIdx = tabs.length - 1;

            if (nextIdx >= 0) {
                e.preventDefault();
                const targetTab = tabs[nextIdx];
                setViewMode(targetTab.dataset.mode || "subjects", { slug: null, pushHistory: true });
                targetTab.focus();
            }
        });
    }

    if (searchInput && boundSearchInput !== searchInput) {
        boundSearchInput = searchInput;
        let debounceTimer = null;
        searchInput.addEventListener("input", (e) => {
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => {
                setSearchQuery(e.target.value);
            }, 120);
        });

        searchInput.addEventListener("keydown", (e) => {
            if (e.key === "Escape") {
                setSearchQuery("");
                searchInput.blur();
            }
        });
    }

    if (searchClearBtn && boundClearBtn !== searchClearBtn) {
        boundClearBtn = searchClearBtn;
        searchClearBtn.addEventListener("click", () => {
            setSearchQuery("");
            if (searchInput) searchInput.focus();
        });
    }

    if (emptyResetBtn && boundResetBtn !== emptyResetBtn) {
        boundResetBtn = emptyResetBtn;
        emptyResetBtn.addEventListener("click", () => {
            resetAllFilters();
        });
    }

    if (!windowBound) {
        windowBound = true;
        window.addEventListener("keydown", (e) => {
            if (e.key === "/" && !["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) {
                const menuView = document.getElementById("math-menu-view");
                if (searchInput && (!menuView || !menuView.classList.contains("hidden"))) {
                    e.preventDefault();
                    searchInput.focus();
                }
            }
        });
    }
}

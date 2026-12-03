import { CATALOG, HUBS, featuresByHub, sectionsOf } from "./catalog.js";

function buildCard(doc, feature) {
    const card = doc.createElement("a");
    card.className = "hub-card";
    card.href = feature.href;
    card.setAttribute("aria-label", `${feature.title}. ${feature.summary}`);

    const header = doc.createElement("div");
    header.className = "hub-card-header";

    const title = doc.createElement("div");
    title.className = "hub-card-title";
    const titleText = doc.createElement("span");
    titleText.textContent = feature.title;
    const arrow = doc.createElement("span");
    arrow.className = "arrow";
    arrow.setAttribute("aria-hidden", "true");
    arrow.textContent = "\u2192";
    title.append(titleText, arrow);

    const badge = doc.createElement("span");
    badge.className = "hub-badge";
    badge.textContent = feature.badge;

    header.append(title, badge);

    const desc = doc.createElement("p");
    desc.className = "hub-card-desc";
    desc.textContent = feature.summary;

    card.append(header, desc);
    card.dataset.hub = feature.hub;
    card.dataset.keywords = `${feature.title} ${feature.summary} ${feature.keywords.join(" ")}`.toLowerCase();
    return card;
}

export function renderHub(doc, hubId, mountId = "hub-grid") {
    const mount = doc.getElementById(mountId);
    if (!mount) return [];
    mount.textContent = "";
    const cards = [];
    for (const section of sectionsOf(hubId)) {
        const wrap = doc.createElement("section");
        wrap.className = "hub-section";
        if (section.title) {
            const heading = doc.createElement("h2");
            heading.className = "hub-section-title";
            heading.textContent = section.title;
            wrap.appendChild(heading);
        }
        const grid = doc.createElement("div");
        grid.className = "hub-grid";
        for (const feature of section.items) {
            const card = buildCard(doc, feature);
            grid.appendChild(card);
            cards.push(card);
        }
        wrap.appendChild(grid);
        mount.appendChild(wrap);
    }
    return cards;
}

export function renderAllFeatures(doc, mountId = "hub-grid") {
    const mount = doc.getElementById(mountId);
    if (!mount) return [];
    mount.textContent = "";
    const grid = doc.createElement("div");
    grid.className = "hub-grid";
    const cards = [];
    for (const feature of CATALOG) {
        const card = buildCard(doc, feature);
        grid.appendChild(card);
        cards.push(card);
    }
    mount.appendChild(grid);
    return cards;
}

export function setupHubSearch(doc, { searchId = "hub-search", countId = "hub-search-count", emptyId = "hub-empty", filterSelector = ".hub-filter-btn" } = {}) {
    const input = doc.getElementById(searchId);
    const countEl = doc.getElementById(countId);
    const emptyEl = doc.getElementById(emptyId);
    const filterBtns = [...doc.querySelectorAll(filterSelector)];
    const cards = [...doc.querySelectorAll(".hub-card")];
    let activeHub = "all";

    function apply() {
        const q = (input?.value || "").trim().toLowerCase();
        let visible = 0;
        for (const card of cards) {
            const matchHub = activeHub === "all" || card.dataset.hub === activeHub;
            const matchQuery = !q || (card.dataset.keywords || "").includes(q);
            const show = matchHub && matchQuery;
            card.classList.toggle("hidden", !show);
            if (show) visible++;
        }
        for (const section of doc.querySelectorAll(".hub-section")) {
            const anyVisible = [...section.querySelectorAll(".hub-card")].some((c) => !c.classList.contains("hidden"));
            section.classList.toggle("hidden", !anyVisible);
        }
        if (countEl) countEl.textContent = `${visible}/${cards.length}`;
        if (emptyEl) emptyEl.classList.toggle("hidden", visible > 0);
    }

    for (const btn of filterBtns) {
        btn.addEventListener("click", () => {
            activeHub = btn.dataset.hub || "all";
            for (const b of filterBtns) {
                const on = b === btn;
                b.classList.toggle("active", on);
                b.setAttribute("aria-selected", String(on));
            }
            apply();
        });
    }
    if (input) {
        input.addEventListener("input", apply);
        doc.addEventListener("keydown", (e) => {
            if (e.key === "/" && doc.activeElement !== input) {
                e.preventDefault();
                input.focus();
            } else if (e.key === "Escape" && doc.activeElement === input) {
                input.value = "";
                input.blur();
                apply();
            }
        });
    }
    apply();
    return { apply };
}

export function hubNavLinks() {
    return Object.values(HUBS).map((hub) => ({ title: hub.title, href: hub.href }));
}

export { featuresByHub };

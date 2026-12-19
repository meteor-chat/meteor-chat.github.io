import { setupCommandPalette } from "./command-palette.js";

const THEME_KEY = "meteor_theme";
const VALID_THEMES = new Set(["dark", "light", "system"]);

export function resolveTheme(pref, prefersDark = true) {
    if (pref === "light") return "light";
    if (pref === "dark") return "dark";
    return prefersDark ? "dark" : "light";
}

export function getSavedTheme() {
    try {
        const saved = localStorage.getItem(THEME_KEY);
        return VALID_THEMES.has(saved) ? saved : "dark";
    } catch {
        return "dark";
    }
}

export function applyTheme(pref = getSavedTheme(), doc = document) {
    const clean = VALID_THEMES.has(pref) ? pref : "dark";
    try {
        localStorage.setItem(THEME_KEY, clean);
    } catch {}
    const prefersDark = typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)").matches
        : true;
    const resolved = resolveTheme(clean, prefersDark);
    doc.documentElement.setAttribute("data-theme", resolved);
    doc.documentElement.setAttribute("data-theme-pref", clean);
    return { pref: clean, resolved };
}

export function mountMeteorShell(doc = document, { activeNav = "tools", subLinks = [] } = {}) {
    applyTheme(getSavedTheme(), doc);
    const cmdk = setupCommandPalette(doc);

    const header = doc.createElement("header");
    header.className = "mui-header";

    const brand = doc.createElement("a");
    brand.href = "/";
    brand.className = "mui-brand";
    const dot = doc.createElement("span");
    dot.className = "mui-brand-dot";
    dot.setAttribute("aria-hidden", "true");
    const brandText = doc.createElement("span");
    brandText.textContent = "Meteor";
    brand.append(dot, brandText);

    const nav = doc.createElement("nav");
    nav.className = "mui-nav";
    nav.setAttribute("aria-label", "Main navigation");
    const links = [
        { id: "home", label: "Home", href: "/" },
        { id: "tools", label: "Tools", href: "/tools" },
        { id: "learn", label: "Learn", href: "/learn" },
        { id: "explore", label: "Explore", href: "/explore" },
        { id: "think", label: "Think", href: "/think" },
        { id: "all", label: "All", href: "/lab" }
    ];
    for (const item of links) {
        const a = doc.createElement("a");
        a.href = item.href;
        a.textContent = item.label;
        a.className = `mui-nav-link${item.id === activeNav ? " active" : ""}`;
        if (item.id === activeNav) a.setAttribute("aria-current", "page");
        nav.appendChild(a);
    }

    const actions = doc.createElement("div");
    actions.className = "mui-actions";

    const searchBtn = doc.createElement("button");
    searchBtn.type = "button";
    searchBtn.className = "mui-icon-btn";
    searchBtn.setAttribute("aria-label", "Search Meteor (Ctrl+K)");
    searchBtn.textContent = "Ctrl+K";
    searchBtn.addEventListener("click", () => cmdk?.open());

    const settingsBtn = doc.createElement("button");
    settingsBtn.type = "button";
    settingsBtn.className = "mui-icon-btn";
    settingsBtn.setAttribute("aria-label", "Theme settings");
    settingsBtn.textContent = "Theme";

    const popover = doc.createElement("div");
    popover.className = "mui-popover hidden";
    const popTitle = doc.createElement("span");
    popTitle.className = "mui-pop-title";
    popTitle.textContent = "Appearance";
    const seg = doc.createElement("div");
    seg.className = "mui-seg";
    const modes = [
        { id: "system", label: "System" },
        { id: "light", label: "Light" },
        { id: "dark", label: "Dark" }
    ];
    const segBtns = [];
    const syncSeg = (current) => {
        for (const b of segBtns) {
            b.classList.toggle("active", b.dataset.themeMode === current);
        }
    };
    for (const m of modes) {
        const b = doc.createElement("button");
        b.type = "button";
        b.className = "mui-seg-btn";
        b.dataset.themeMode = m.id;
        b.textContent = m.label;
        b.addEventListener("click", () => {
            const res = applyTheme(m.id, doc);
            syncSeg(res.pref);
        });
        segBtns.push(b);
        seg.appendChild(b);
    }
    syncSeg(getSavedTheme());
    popover.append(popTitle, seg);

    settingsBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        popover.classList.toggle("hidden");
    });
    doc.addEventListener("click", (e) => {
        if (!popover.contains(e.target) && e.target !== settingsBtn) {
            popover.classList.add("hidden");
        }
    });

    const burgerBtn = doc.createElement("button");
    burgerBtn.type = "button";
    burgerBtn.className = "mui-icon-btn mui-burger";
    burgerBtn.setAttribute("aria-label", "Toggle menu");
    burgerBtn.textContent = "≡";

    const drawer = doc.createElement("nav");
    drawer.className = "mui-mobile-drawer hidden";
    for (const item of links) {
        const a = doc.createElement("a");
        a.href = item.href;
        a.textContent = item.label;
        a.className = `mui-nav-link${item.id === activeNav ? " active" : ""}`;
        drawer.appendChild(a);
    }
    burgerBtn.addEventListener("click", () => drawer.classList.toggle("hidden"));

    actions.append(searchBtn, settingsBtn, burgerBtn, popover);
    header.append(brand, nav, actions);

    doc.body.prepend(drawer);
    doc.body.prepend(header);

    if (Array.isArray(subLinks) && subLinks.length > 0) {
        const subnav = doc.createElement("nav");
        subnav.className = "mui-subnav";
        subnav.setAttribute("aria-label", "Section navigation");
        for (const s of subLinks) {
            const a = doc.createElement("a");
            a.href = s.href;
            a.textContent = s.label;
            a.className = `mui-sub-link${s.active ? " active" : ""}`;
            subnav.appendChild(a);
        }
        header.insertAdjacentElement("afterend", subnav);
    }

    return { header, applyTheme: (t) => applyTheme(t, doc) };
}

import { refs } from "../core/dom-refs.js";
import { state } from "../core/app-state.js";
import { showError, hideError } from "../core/error-view.js";
import { FORMULAS } from "./math-formulas.js";
import { bindMathRefs, FORM_COUNT } from "./math-refs.js";
import { bindMathInputs } from "./math-inputs.js";
import { loadForm, hasForm } from "./math-modules.js?v=74";
import { FORMULA_NAMES } from "./math-formula-names.js";
import { getFormulaUrl, getCategoryUrl, getScientistsUrl, getScientistUrl } from "./math-routes.js";
import { getViewState, redrawActiveConstellation } from "./math-filter.js";
import { getScientistBySlug } from "./math-scientists.js";

let ready = false;
let openToken = 0;

function ensureStylesheet(id, href) {
    if (typeof document === "undefined" || !document.head) return;
    if (document.getElementById(id) || document.querySelector(`link[rel="stylesheet"][href="${href}"]`)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = href;
    document.head.appendChild(link);
}

function ensureCalcStyles(n) {
    if (typeof document === "undefined") return;
    const themeStyle = document.getElementById("math-theme-css");
    if (!themeStyle || !themeStyle.textContent.includes(".mono-page")) {
        ensureStylesheet("math-calc-theme-css", "./styles/math.css?v=74");
    }
    if (n === 23 || n === 24) {
        ensureStylesheet("math-cube-css", "./styles/cube.css");
    }
}

function clearMonographTheme() {
    if (typeof document === "undefined") return;
    delete document.documentElement.dataset.monoTheme;
    if (document.body) document.body.classList.remove("mono-page-active");
}

function unwrapCalcTemplates() {
    if (typeof document === "undefined") return;
    const tpl = document.getElementById("math-calc-templates");
    if (tpl && tpl.content) {
        tpl.replaceWith(tpl.content);
    }
}

function setup() {
    if (ready) return;
    unwrapCalcTemplates();
    bindMathRefs();
    bindMathInputs();
    for (let i = 1; i <= FORM_COUNT; i++) {
        const back = document.getElementById(i === 1 ? "btn-math-calc-back" : `btn-math-calc-back-${i}`);
        if (back) back.addEventListener("click", () => closeForm());
    }
    ready = true;
}

function renderFormula(n) {
    const box = refs[`mathFormulaDisplay${n === 1 ? "" : n}`];
    if (box && FORMULAS[n] && typeof katex !== "undefined") {
        katex.render(FORMULAS[n], box, { throwOnError: false, displayMode: false });
    }
}

function showForm(n) {
    if (n !== 39 && n !== 40 && n !== 43 && n !== 44) clearMonographTheme();
    refs.mathMenu.classList.add("hidden");
    refs.mathCalc.classList.remove("hidden");
    for (let i = 1; i <= FORM_COUNT; i++) {
        if (refs[`form${i}`]) refs[`form${i}`].classList.toggle("hidden", i !== n);
    }
    state.currentView = "math-calc";
    if (FORMULA_NAMES[n]) document.title = `${FORMULA_NAMES[n]} - Meteor`;
    window.scrollTo(0, 0);
}

export function prefetchForm(n) {
    if (!hasForm(n)) return;
    loadForm(n).catch(() => {});
}

export async function openForm(n, card, options = {}) {
    if (!hasForm(n)) return;
    ensureCalcStyles(n);
    setup();
    const token = ++openToken;
    if (card) card.setAttribute("aria-busy", "true");
    try {
        const form = await loadForm(n);
        if (token !== openToken) return;
        hideError();
        showForm(n);
        renderFormula(n);
        form.open();
        const url = getFormulaUrl(n);
        if (options.pushHistory !== false) {
            if (window.location.pathname !== url) {
                history.pushState({ formulaId: n }, "", url);
            }
        } else if (!history.state || history.state.formulaId !== n) {
            history.replaceState({ formulaId: n }, "", url);
        }
    } catch (e) {
        showError(`Kalkulator gagal dimuat: ${e.message}`);
    } finally {
        if (card) card.removeAttribute("aria-busy");
    }
}

export function closeForm(options = {}) {
    openToken++;
    clearMonographTheme();
    refs.mathCalc.classList.add("hidden");
    refs.mathMenu.classList.remove("hidden");
    state.currentView = "math-menu";

    const view = getViewState();
    if (view.mode === "scientists") {
        const scientist = view.scientistSlug ? getScientistBySlug(view.scientistSlug) : null;
        document.title = scientist ? `${scientist.name} - Meteor` : "Ilmuwan - Meteor";
        if (scientist && typeof requestAnimationFrame === "function") {
            requestAnimationFrame(() => redrawActiveConstellation());
        } else if (scientist) {
            redrawActiveConstellation();
        }
        if (options.pushHistory !== false) {
            const targetUrl = scientist ? getScientistUrl(scientist.slug) : getScientistsUrl();
            if (window.location.pathname !== targetUrl && window.location.pathname !== targetUrl + "/") {
                history.pushState(
                    { formulaId: null, mode: "scientists", scientistSlug: scientist ? scientist.slug : null },
                    "",
                    targetUrl
                );
            }
        }
        return;
    }

    const active = view.category;
    document.title = active ? `${active} - Meteor` : "Math - Meteor";
    if (options.pushHistory !== false) {
        const targetUrl = active ? getCategoryUrl(active) : "/math";
        if (window.location.pathname !== targetUrl && window.location.pathname !== targetUrl + "/") {
            history.pushState({ formulaId: null, mode: "subjects", category: active }, "", targetUrl);
        }
    }
}

import { refs } from "../../core/dom-refs.js";
import { DEFAULT_FIB_INPUTS, computeFibonacciTrace } from "./math-calc-42-engine.js";
import { renderFibSteps, drawFibFlowLines } from "./math-calc-42-cards.js";

let resizeAttached = false;

export function initMath42() {
    const root = document.getElementById("math-calc-form-42");
    const inN = refs.m42InN || document.getElementById("math42-in-n");
    if (root && root.dataset.fibBound !== "1") {
        root.dataset.fibBound = "1";
        if (inN) {
            if (!inN.value) inN.value = String(DEFAULT_FIB_INPUTS[0]);
            inN.addEventListener("input", calculateMath42);
        }
        if (!resizeAttached && typeof window !== "undefined") {
            resizeAttached = true;
            window.addEventListener("resize", drawFibFlowLines);
        }
    }
    calculateMath42();
}

export function calculateMath42() {
    const inN = refs.m42InN || document.getElementById("math42-in-n");
    const raw = inN ? inN.value : String(DEFAULT_FIB_INPUTS[0]);
    const res = computeFibonacciTrace(raw);
    renderFibSteps(res);
}

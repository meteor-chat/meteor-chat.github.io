export {
    DT_PRESETS,
    WEEK11_VAL_8,
    CBP2_SELF_CHECK_QUESTIONS,
    generateBeginnerDtDataset
} from "./math-calc-43-data.js";

export function fmtFixed(val, digits = 4) {
    if (!Number.isFinite(val)) return "0";
    const clean = Math.abs(val) < 1e-11 ? 0 : val;
    return clean.toFixed(digits);
}

export function fmtTrim(val, digits = 4) {
    if (!Number.isFinite(val)) return "0";
    const clean = Math.abs(val) < 1e-11 ? 0 : val;
    const s = clean.toFixed(digits);
    return digits > 0 ? s.replace(/\.?0+$/, "") : s;
}

export function computeEntropy(passCount, failCount) {
    const pass = Math.max(0, Number(passCount) || 0);
    const fail = Math.max(0, Number(failCount) || 0);
    const n = pass + fail;
    if (n === 0) {
        return {
            pass: 0,
            fail: 0,
            n: 0,
            pPass: 0,
            pFail: 0,
            lnPass: 0,
            lnFail: 0,
            log2Pass: 0,
            log2Fail: 0,
            termPass: 0,
            termFail: 0,
            H: 0,
            isPure: true,
            isCoinFlip: false,
            sumP: 0
        };
    }
    const pPass = pass / n;
    const pFail = fail / n;
    const lnPass = pPass > 0 ? Math.log(pPass) : 0;
    const lnFail = pFail > 0 ? Math.log(pFail) : 0;
    const log2Pass = pPass > 0 ? Math.log2(pPass) : 0;
    const log2Fail = pFail > 0 ? Math.log2(pFail) : 0;
    const termPass = pPass > 0 ? -pPass * log2Pass : 0;
    const termFail = pFail > 0 ? -pFail * log2Fail : 0;
    const H = termPass + termFail;
    const isPure = pass === 0 || fail === 0;
    const isCoinFlip = pass > 0 && pass === fail;
    return {
        pass,
        fail,
        n,
        pPass,
        pFail,
        lnPass,
        lnFail,
        log2Pass,
        log2Fail,
        termPass,
        termFail,
        H,
        isPure,
        isCoinFlip,
        sumP: pPass + pFail
    };
}

export function computeGini(passCount, failCount) {
    const pass = Math.max(0, Number(passCount) || 0);
    const fail = Math.max(0, Number(failCount) || 0);
    const n = pass + fail;
    if (n === 0) {
        return { pass: 0, fail: 0, n: 0, pPass: 0, pFail: 0, pPassSq: 0, pFailSq: 0, gini: 0 };
    }
    const pPass = pass / n;
    const pFail = fail / n;
    const pPassSq = pPass * pPass;
    const pFailSq = pFail * pFail;
    return {
        pass,
        fail,
        n,
        pPass,
        pFail,
        pPassSq,
        pFailSq,
        gini: 1 - (pPassSq + pFailSq)
    };
}

function normalizeCategoricalRows(rows, featureDefs) {
    if (!Array.isArray(rows)) return [];
    const clean = [];
    for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (!r) continue;
        const outcome = String(r.outcome ?? "").trim().toLowerCase();
        if (outcome !== "pass" && outcome !== "fail") continue;
        let hasAll = true;
        const cleanRow = {
            id: String(r.id ?? `R${clean.length + 1}`).trim() || `R${clean.length + 1}`,
            outcome
        };
        for (let j = 0; j < featureDefs.length; j++) {
            const f = featureDefs[j];
            if (f.isSyntheticId) continue;
            const val = String(r[f.key] ?? "").trim();
            if (!val) {
                hasAll = false;
                break;
            }
            cleanRow[f.key] = val;
        }
        if (hasAll) clean.push(cleanRow);
    }
    return clean;
}

function getOrderedBranchValues(rows, featureDef) {
    const seen = new Set();
    const order = [];
    if (Array.isArray(featureDef.options)) {
        featureDef.options.forEach((opt) => {
            if (rows.some((r) => String(r[featureDef.key]) === opt) && !seen.has(opt)) {
                seen.add(opt);
                order.push(opt);
            }
        });
    }
    rows.forEach((r) => {
        const val = featureDef.isSyntheticId ? r.id : String(r[featureDef.key]);
        if (!seen.has(val)) {
            seen.add(val);
            order.push(val);
        }
    });
    return order;
}

export function evaluateFeatureSplit(rows, featureDef, criterion = "entropy") {
    const n = rows.length;
    let pass = 0;
    let fail = 0;
    rows.forEach((r) => {
        if (r.outcome === "pass") pass += 1;
        else fail += 1;
    });
    const parentEnt = computeEntropy(pass, fail);
    const parentGini = computeGini(pass, fail);
    const parentImpurity = criterion === "gini" ? parentGini.gini : parentEnt.H;

    const branchValues = getOrderedBranchValues(rows, featureDef);
    const branches = [];
    let weightedEntropy = 0;
    let weightedGini = 0;
    let splitInfo = 0;
    let branchSumN = 0;
    let weightSum = 0;

    branchValues.forEach((val) => {
        const subset = rows.filter((r) => (featureDef.isSyntheticId ? r.id === val : String(r[featureDef.key]) === val));
        const bN = subset.length;
        let bPass = 0;
        let bFail = 0;
        subset.forEach((r) => {
            if (r.outcome === "pass") bPass += 1;
            else bFail += 1;
        });
        const ent = computeEntropy(bPass, bFail);
        const gini = computeGini(bPass, bFail);
        const weight = n > 0 ? bN / n : 0;
        const wEnt = weight * ent.H;
        const wGini = weight * gini.gini;
        const siLog2 = weight > 0 ? Math.log2(weight) : 0;
        const siTerm = weight > 0 ? -weight * siLog2 : 0;

        weightedEntropy += wEnt;
        weightedGini += wGini;
        splitInfo += siTerm;
        branchSumN += bN;
        weightSum += weight;

        branches.push({
            value: val,
            ids: subset.map((r) => r.id),
            rows: subset,
            pass: bPass,
            fail: bFail,
            n: bN,
            weight,
            ent,
            gini,
            entropy: ent.H,
            giniImpurity: gini.gini,
            weightedEntropyTerm: wEnt,
            weightedGiniTerm: wGini,
            siLog2,
            siTerm
        });
    });

    const gainEntropy = parentEnt.H - weightedEntropy;
    const gainGini = parentGini.gini - weightedGini;
    const weightedImpurity = criterion === "gini" ? weightedGini : weightedEntropy;
    const gain = criterion === "gini" ? gainGini : gainEntropy;
    const gainRatio = splitInfo > 1e-11 ? gainEntropy / splitInfo : 0;

    return {
        featureKey: featureDef.key,
        featureLabel: featureDef.label,
        shortLabel: featureDef.shortLabel || featureDef.label,
        isSyntheticId: Boolean(featureDef.isSyntheticId),
        n,
        pass,
        fail,
        parentEntropy: parentEnt.H,
        parentGini: parentGini.gini,
        parentImpurity,
        branches,
        branchSizesLabel: featureDef.isSyntheticId ? `1 x ${n}` : branches.map((b) => b.n).join(", "),
        weightedEntropy,
        weightedGini,
        weightedImpurity,
        gainEntropy,
        gainGini,
        gain,
        splitInfo,
        maxSplitInfo: branchValues.length > 0 ? Math.log2(branchValues.length) : 0,
        gainRatio,
        checks: {
            sumN: branchSumN,
            sumMatchesParent: branchSumN === n,
            weightSum,
            weightSumsToOne: Math.abs(weightSum - 1) < 1e-6,
            gainNonNegative: gain >= -1e-9,
            siWithinLog2: splitInfo <= (branchValues.length > 0 ? Math.log2(branchValues.length) : 0) + 1e-6
        }
    };
}

export function evaluateAllFeatures(rawRows, featureDefs, criterion = "entropy", includeStudentId = false) {
    const defs = includeStudentId
        ? [...featureDefs, { key: "__studentId", label: "student ID", shortLabel: "ID", isSyntheticId: true }]
        : featureDefs.slice();
    const cleanRows = normalizeCategoricalRows(rawRows, featureDefs);
    if (cleanRows.length < 2) {
        return {
            valid: false,
            code: "too_few_rows",
            reason: "Minimal 2 baris data lengkap diperlukan untuk mengevaluasi split.",
            n: cleanRows.length,
            rows: cleanRows,
            features: []
        };
    }
    if (featureDefs.length === 0) {
        return {
            valid: false,
            code: "no_features",
            reason: "Minimal 1 fitur diperlukan.",
            n: cleanRows.length,
            rows: cleanRows,
            features: []
        };
    }

    let pass = 0;
    let fail = 0;
    cleanRows.forEach((r) => {
        if (r.outcome === "pass") pass += 1;
        else fail += 1;
    });
    const rootEnt = computeEntropy(pass, fail);
    const rootGini = computeGini(pass, fail);
    const evaluations = defs.map((f) => evaluateFeatureSplit(cleanRows, f, criterion));

    let best = evaluations[0];
    evaluations.forEach((ev) => {
        if (ev.gain > best.gain + 1e-9) best = ev;
    });

    const maxGain = best ? best.gain : 0;
    const isXorTie = !rootEnt.isPure && evaluations.every((ev) => Math.abs(ev.gain) < 1e-7);

    const avgGain = evaluations.length > 0
        ? evaluations.reduce((acc, ev) => acc + ev.gainEntropy, 0) / evaluations.length
        : 0;
    const eligibleForC45 = evaluations.filter((ev) => ev.gainEntropy >= avgGain - 1e-9);
    const grSorted = evaluations.slice().sort((a, b) => b.gainRatio - a.gainRatio);
    let c45Best = eligibleForC45[0] || grSorted[0];
    eligibleForC45.forEach((ev) => {
        if (ev.gainRatio > c45Best.gainRatio + 1e-9) c45Best = ev;
    });

    const realOnly = evaluations.filter((ev) => !ev.isSyntheticId);
    const realAvgGain = realOnly.length > 0
        ? realOnly.reduce((acc, ev) => acc + ev.gainEntropy, 0) / realOnly.length
        : 0;
    const realEligible = realOnly.filter((ev) => ev.gainEntropy >= realAvgGain - 1e-9);
    let realC45Best = realEligible[0] || realOnly[0];
    realEligible.forEach((ev) => {
        if (ev.gainRatio > realC45Best.gainRatio + 1e-9) realC45Best = ev;
    });

    return {
        valid: true,
        n: cleanRows.length,
        rows: cleanRows,
        pass,
        fail,
        rootEnt,
        rootGini,
        rootEntropy: rootEnt.H,
        rootGiniVal: rootGini.gini,
        criterion,
        features: evaluations,
        winner: best,
        maxGain,
        isXorTie,
        avgGain,
        c45RawWinner: grSorted[0],
        c45TwoStageWinner: c45Best,
        c45RealWinner: realC45Best
    };
}

function computeMajorityClass(passCount, failCount, fallbackClass = "pass") {
    if (passCount > failCount) return "pass";
    if (failCount > passCount) return "fail";
    return fallbackClass;
}

export function buildDecisionTree(rawRows, featureDefs, options = {}) {
    const cleanRows = normalizeCategoricalRows(rawRows, featureDefs);
    const criterion = options.criterion === "gini" ? "gini" : "entropy";
    const maxDepth = Number.isFinite(options.maxDepth) ? Math.max(0, Math.floor(options.maxDepth)) : Infinity;
    const minSamplesSplit = Number.isFinite(options.minSamplesSplit) ? Math.max(2, Math.floor(options.minSamplesSplit)) : 2;
    const minSamplesLeaf = Number.isFinite(options.minSamplesLeaf) ? Math.max(1, Math.floor(options.minSamplesLeaf)) : 1;
    const minGain = Number.isFinite(options.minGain) ? Math.max(0, options.minGain) : 1e-9;
    const pruneNodeIds = options.pruneNodeIds instanceof Set ? options.pruneNodeIds : new Set(options.pruneNodeIds || []);

    const nodes = [];
    let counter = 0;

    function buildNode(subset, availDefs, depth, parentId, branchLabel, pathConds, fallbackClass) {
        counter += 1;
        const id = `N${counter}`;
        let pass = 0;
        let fail = 0;
        subset.forEach((r) => {
            if (r.outcome === "pass") pass += 1;
            else fail += 1;
        });
        const ent = computeEntropy(pass, fail);
        const gini = computeGini(pass, fail);
        const prediction = computeMajorityClass(pass, fail, fallbackClass);
        const baseNode = {
            id,
            depth,
            parentId,
            branchLabel,
            pathLabel: pathConds.length === 0 ? "root" : pathConds.map((c) => `${c.shortLabel}=${c.value}`).join(", "),
            pathConds: pathConds.slice(),
            rows: subset,
            rowIds: subset.map((r) => r.id),
            n: subset.length,
            pass,
            fail,
            ent,
            gini,
            entropy: ent.H,
            giniVal: gini.gini,
            prediction,
            isLeaf: true,
            stopReason: null,
            splitFeature: null,
            splitFeatureLabel: null,
            splitShortLabel: null,
            splitGain: 0,
            evaluations: [],
            children: []
        };
        nodes.push(baseNode);

        if (pruneNodeIds.has(baseNode.pathLabel) || pruneNodeIds.has(id)) {
            baseNode.stopReason = "pruned";
            return baseNode;
        }
        if (ent.isPure) {
            baseNode.stopReason = "pure";
            return baseNode;
        }
        if (availDefs.length === 0) {
            baseNode.stopReason = "no_features";
            return baseNode;
        }
        if (depth >= maxDepth) {
            baseNode.stopReason = "max_depth";
            return baseNode;
        }
        if (subset.length < minSamplesSplit) {
            baseNode.stopReason = "min_samples_split";
            return baseNode;
        }

        const evals = availDefs.map((f) => evaluateFeatureSplit(subset, f, criterion));
        baseNode.evaluations = evals;
        let bestEval = null;
        evals.forEach((ev) => {
            const validLeafSizes = ev.branches.every((b) => b.n >= minSamplesLeaf);
            if (!validLeafSizes) return;
            if (!bestEval || ev.gain > bestEval.gain + 1e-9) {
                bestEval = ev;
            }
        });

        if (!bestEval || bestEval.gain <= minGain) {
            baseNode.stopReason = !bestEval ? "min_samples_leaf" : "zero_gain";
            return baseNode;
        }

        const bestDef = availDefs.find((f) => f.key === bestEval.featureKey);
        const remainingDefs = availDefs.filter((f) => f.key !== bestEval.featureKey);

        baseNode.isLeaf = false;
        baseNode.stopReason = null;
        baseNode.splitFeature = bestEval.featureKey;
        baseNode.splitFeatureLabel = bestEval.featureLabel;
        baseNode.splitShortLabel = bestEval.shortLabel;
        baseNode.splitGain = bestEval.gain;
        baseNode.chosenEval = bestEval;

        bestEval.branches.forEach((b) => {
            const nextConds = [...pathConds, { key: bestDef.key, label: bestDef.label, shortLabel: bestDef.shortLabel || bestDef.label, value: b.value }];
            const child = buildNode(b.rows, remainingDefs, depth + 1, id, b.value, nextConds, prediction);
            baseNode.children.push(child);
        });

        return baseNode;
    }

    if (cleanRows.length === 0) {
        return { valid: false, root: null, nodes: [], rules: [], leafCount: 0, maxDepthReached: 0, nonZeroEntropyCount: 0, trainAccuracy: 0, trainCorrect: 0, n: 0 };
    }

    const root = buildNode(cleanRows, featureDefs, 0, null, null, [], "pass");
    const rules = [];
    let maxDepthReached = 0;

    function collectLeaves(node) {
        if (node.depth > maxDepthReached) maxDepthReached = node.depth;
        if (node.isLeaf) {
            const errors = node.rows.filter((r) => r.outcome !== node.prediction).length;
            rules.push({
                nodeId: node.id,
                conditions: node.pathConds,
                prediction: node.prediction,
                support: node.n,
                pass: node.pass,
                fail: node.fail,
                errors
            });
            return;
        }
        node.children.forEach(collectLeaves);
    }
    collectLeaves(root);

    const evalTrain = evaluateTreeAccuracy(root, cleanRows);
    const nonZeroEntropyCount = nodes.filter((nd) => nd.entropy > 1e-9).length;

    return {
        valid: true,
        criterion,
        n: cleanRows.length,
        root,
        nodes,
        rules,
        leafCount: rules.length,
        internalCount: nodes.length - rules.length,
        nodeCount: nodes.length,
        maxDepthReached,
        nonZeroEntropyCount,
        trainCorrect: evalTrain.correct,
        trainAccuracy: evalTrain.accuracy
    };
}

export function predictTreeRow(root, row) {
    if (!root) return { prediction: "pass", pathNodeIds: [], leafId: null };
    const pathNodeIds = [root.id];
    let cur = root;
    while (cur && !cur.isLeaf) {
        const val = String(row[cur.splitFeature] ?? "");
        const next = cur.children.find((ch) => String(ch.branchLabel) === val);
        if (!next) break;
        pathNodeIds.push(next.id);
        cur = next;
    }
    return {
        prediction: cur ? cur.prediction : "pass",
        pathNodeIds,
        leafId: cur ? cur.id : null
    };
}

export function evaluateTreeAccuracy(root, rows) {
    if (!root || !Array.isArray(rows) || rows.length === 0) {
        return { correct: 0, total: 0, accuracy: 0, details: [] };
    }
    let correct = 0;
    const details = rows.map((r) => {
        const pred = predictTreeRow(root, r);
        const ok = pred.prediction === r.outcome;
        if (ok) correct += 1;
        return {
            id: r.id,
            row: r,
            actual: r.outcome,
            predicted: pred.prediction,
            ok,
            pathNodeIds: pred.pathNodeIds
        };
    });
    return {
        correct,
        total: rows.length,
        accuracy: (correct / rows.length) * 100,
        details
    };
}

export function computeRepScenarios(trainRows, featureDefs, valRows) {
    const configs = [
        { id: "full", label: "Full Tree", prune: [], note: "Pohon penuh dari ID3 (tanpa pangkas)." },
        { id: "pruneA", label: "Prune A", prune: ["GPA=high, att=low"], note: "Pangkas node A (GPA=high, att=low) menjadi daun PASS." },
        { id: "pruneB", label: "Prune B", prune: ["GPA=low, att=high"], note: "Pangkas node B (GPA=low, att=high) menjadi daun PASS." },
        { id: "pruneAB", label: "Prune A & B", prune: ["GPA=high, att=low", "GPA=low, att=high"], note: "Pangkas A dan B; fitur assignment gugur seluruhnya." }
    ];

    return configs.map((cfg) => {
        const tree = buildDecisionTree(trainRows, featureDefs, { pruneNodeIds: new Set(cfg.prune) });
        const valEval = evaluateTreeAccuracy(tree.root, valRows);
        let effectiveRules = tree.leafCount;
        if (cfg.id === "pruneAB" && tree.valid) {
            const topGpaHigh = tree.root.children.find((c) => c.branchLabel === "high");
            if (topGpaHigh && topGpaHigh.children.length > 0 && topGpaHigh.children.every((l) => l.isLeaf && l.prediction === "pass")) {
                effectiveRules = tree.leafCount - (topGpaHigh.children.length - 1);
            }
        }
        return {
            id: cfg.id,
            label: cfg.label,
            note: cfg.note,
            tree,
            leafCount: tree.leafCount,
            effectiveRules,
            trainCorrect: tree.trainCorrect,
            trainTotal: tree.n,
            trainAcc: tree.trainAccuracy,
            valCorrect: valEval.correct,
            valTotal: valEval.total,
            valAcc: valEval.accuracy,
            valDetails: valEval.details
        };
    });
}

function collectLeafErrors(node) {
    if (!node) return 0;
    if (node.isLeaf) {
        return node.rows.filter((r) => r.outcome !== node.prediction).length;
    }
    return node.children.reduce((acc, ch) => acc + collectLeafErrors(ch), 0);
}

function countSubtreeLeaves(node) {
    if (!node) return 0;
    if (node.isLeaf) return 1;
    return node.children.reduce((acc, ch) => acc + countSubtreeLeaves(ch), 0);
}

export function computeCcpCandidates(tree, totalTrainN) {
    if (!tree || !tree.valid || totalTrainN <= 0) return [];
    const out = [];
    tree.nodes.forEach((nd) => {
        if (nd.isLeaf) return;
        const leavesCount = countSubtreeLeaves(nd);
        if (leavesCount <= 1) return;
        const misAsLeaf = nd.rows.filter((r) => r.outcome !== nd.prediction).length;
        const misAsSubtree = collectLeafErrors(nd);
        const rLeaf = misAsLeaf / totalTrainN;
        const rSubtree = misAsSubtree / totalTrainN;
        const alpha = (rLeaf - rSubtree) / (leavesCount - 1);
        out.push({
            nodeId: nd.id,
            depth: nd.depth,
            pathLabel: nd.pathLabel,
            splitFeatureLabel: nd.splitFeatureLabel,
            rowIds: nd.rowIds,
            n: nd.n,
            leafPrediction: nd.prediction,
            misAsLeaf,
            misAsSubtree,
            totalTrainN,
            rLeaf,
            rSubtree,
            leavesCount,
            alpha
        });
    });
    return out.sort((a, b) => (a.alpha !== b.alpha ? a.alpha - b.alpha : a.n - b.n));
}

export function normalizeRegressionRows(rows) {
    if (!Array.isArray(rows)) return [];
    const clean = [];
    for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (!r) continue;
        const x = Number(typeof r.x === "string" ? r.x.trim() : r.x);
        const y = Number(typeof r.y === "string" ? r.y.trim() : r.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        const id = String(r.id ?? `S${clean.length + 1}`).trim() || `S${clean.length + 1}`;
        clean.push({ id, x, y });
    }
    return clean;
}

export function computeSse(rows) {
    const n = rows.length;
    if (n === 0) return { n: 0, sum: 0, mean: 0, items: [], sse: 0 };
    const sum = rows.reduce((acc, r) => acc + r.y, 0);
    const mean = sum / n;
    let sse = 0;
    const items = rows.map((r) => {
        const diff = r.y - mean;
        const sq = diff * diff;
        sse += sq;
        return { id: r.id, x: r.x, y: r.y, diff, sq };
    });
    return { n, sum, mean, items, sse };
}

function evaluateOrderedRegressionSplits(sortedRows) {
    const parent = computeSse(sortedRows);
    const candidates = [];
    for (let i = 0; i < sortedRows.length - 1; i++) {
        const xA = sortedRows[i].x;
        const xB = sortedRows[i + 1].x;
        if (Math.abs(xA - xB) < 1e-11) continue;
        const t = (xA + xB) / 2;
        const leftRows = sortedRows.filter((r) => r.x <= t);
        const rightRows = sortedRows.filter((r) => r.x > t);
        const left = computeSse(leftRows);
        const right = computeSse(rightRows);
        const sseAfter = left.sse + right.sse;
        const reduction = parent.sse - sseAfter;
        candidates.push({
            t,
            left,
            right,
            leftRows,
            rightRows,
            sseAfter,
            reduction,
            isWinner: false
        });
    }
    let maxRed = -Infinity;
    candidates.forEach((c) => {
        if (c.reduction > maxRed) maxRed = c.reduction;
    });
    const winners = candidates.filter((c) => Math.abs(c.reduction - maxRed) < 1e-7);
    winners.forEach((w) => {
        w.isWinner = true;
    });
    return {
        valid: candidates.length > 0,
        parent,
        candidates,
        winners,
        bestSplit: winners[0] || null
    };
}

export function evaluateRegressionSplits(rawRows) {
    const clean = normalizeRegressionRows(rawRows);
    if (clean.length < 2) {
        return {
            valid: false,
            reason: "Minimal 2 baris data numerik (x, y) diperlukan.",
            n: clean.length,
            rows: clean,
            candidates: []
        };
    }
    const sorted = clean.slice().sort((a, b) => a.x - b.x);
    const rootEval = evaluateOrderedRegressionSplits(sorted);
    if (rootEval.candidates.length === 0) {
        return {
            valid: false,
            reason: "Seluruh nilai fitur x sama sehingga tidak ada ambang midpoint t.",
            n: sorted.length,
            rows: sorted,
            parent: rootEval.parent,
            candidates: []
        };
    }
    const best = rootEval.bestSplit;
    const level2Left = best && best.leftRows.length >= 2 ? evaluateOrderedRegressionSplits(best.leftRows) : null;
    const level2Right = best && best.rightRows.length >= 2 ? evaluateOrderedRegressionSplits(best.rightRows) : null;
    return {
        valid: true,
        n: sorted.length,
        rows: sorted,
        minX: sorted[0].x,
        maxX: sorted[sorted.length - 1].x,
        parent: rootEval.parent,
        candidates: rootEval.candidates,
        winners: rootEval.winners,
        bestSplit: best,
        level2Left,
        level2Right
    };
}

export function predictRegressionSplit(split, queryX, minX, maxX) {
    if (!split) return { prediction: 0, side: "left", isExtrapolating: false };
    const side = queryX <= split.t ? "left" : "right";
    const prediction = side === "left" ? split.left.mean : split.right.mean;
    const isExtrapolating = Number.isFinite(queryX) && (queryX < minX || queryX > maxX);
    return { prediction, side, isExtrapolating };
}

export function parseNumericAnswer(raw) {
    const text = String(raw ?? "").trim().replace(",", ".");
    if (!text) return NaN;
    if (text.includes("/")) {
        const parts = text.split("/");
        if (parts.length !== 2) return NaN;
        const num = Number(parts[0].trim());
        const den = Number(parts[1].trim());
        if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return NaN;
        return num / den;
    }
    const val = Number(text);
    return Number.isFinite(val) ? val : NaN;
}

export function evaluateDtPracticeAnswer(kind, rawInput, expected, ctx = {}) {
    const parsed = parseNumericAnswer(rawInput);
    if (!Number.isFinite(parsed)) {
        return { ok: false, code: "empty", parsed: NaN, expected };
    }
    const tol = Number.isFinite(ctx.tol) ? ctx.tol : 0.0025;
    if (Math.abs(parsed - expected) <= tol) {
        return { ok: true, code: "ok", parsed, expected };
    }

    if (Number.isFinite(ctx.num) && Number.isFinite(ctx.den) && ctx.den > 0) {
        const exactRatio = ctx.num / ctx.den;
        const p2 = Number(exactRatio.toFixed(2));
        const p1 = Math.trunc(exactRatio * 10) / 10;
        const r1 = Number(exactRatio.toFixed(1));
        if (Math.abs(parsed - p1) < 1e-6 || Math.abs(parsed - r1) < 1e-6 || (Math.abs(exactRatio - p2) > 0.003 && Math.abs(parsed - p2) < 1e-6)) {
            return { ok: false, code: "short_rounding", parsed, expected };
        }
    }

    if ((kind === "log2" || kind === "term" || kind === "entropy" || kind === "gain" || kind === "splitInfo" || kind === "gainRatio" || kind === "sseReduction") && expected > 0 && Math.abs(parsed + expected) <= tol) {
        return { ok: false, code: "missing_minus", parsed, expected };
    }

    if (kind === "log2" && expected < 0 && Math.abs(parsed - Math.abs(expected)) <= tol) {
        return { ok: false, code: "missing_minus", parsed, expected };
    }

    if (kind === "term" && Number.isFinite(ctx.pSelf) && Number.isFinite(ctx.logOther)) {
        const crossed = -ctx.pSelf * ctx.logOther;
        if (Math.abs(parsed - crossed) <= Math.max(tol, 0.01)) {
            return { ok: false, code: "cross_row", parsed, expected };
        }
    }

    if (kind === "weightedH" && Array.isArray(ctx.branchEntropies) && ctx.branchEntropies.length > 0) {
        const unweightedSum = ctx.branchEntropies.reduce((a, b) => a + b, 0);
        const unweightedMean = unweightedSum / ctx.branchEntropies.length;
        if (Math.abs(parsed - unweightedSum) <= 0.01 || Math.abs(parsed - unweightedMean) <= 0.01) {
            return { ok: false, code: "missing_weight", parsed, expected };
        }
    }

    if (kind === "splitInfo" && Number.isFinite(ctx.parentEntropy) && Math.abs(parsed - ctx.parentEntropy) <= 0.01) {
        return { ok: false, code: "si_class_labels", parsed, expected };
    }

    if (kind === "sseAfter" && Number.isFinite(ctx.weightedSse) && Math.abs(parsed - ctx.weightedSse) <= 0.05) {
        return { ok: false, code: "weighted_sse", parsed, expected };
    }

    return { ok: false, code: "wrong", parsed, expected };
}

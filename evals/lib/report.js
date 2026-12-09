const COUNTED = new Set(["pass", "fail"]);

export function latestAttempts(results) {
    const map = new Map();
    for (const r of results) map.set(`${r.taskId}#${r.repeat}`, r);
    return [...map.values()];
}

function ratio(a, b) {
    return b > 0 ? a / b : null;
}

function median(values) {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function bump(obj, key, n = 1) {
    obj[key] = (obj[key] || 0) + n;
}

export function summarize(allResults) {
    const results = latestAttempts(allResults);
    const counted = results.filter((r) => COUNTED.has(r.status));
    const passed = counted.filter((r) => r.status === "pass");
    const m = (r) => r.metrics || {};
    const sum = (list, fn) => list.reduce((s, r) => s + (fn(r) || 0), 0);

    const byCategory = {};
    const byTask = {};
    for (const r of results) {
        const cat = byCategory[r.category] || (byCategory[r.category] = { counted: 0, passed: 0, rate: null });
        const task = byTask[r.taskId] || (byTask[r.taskId] = { title: r.title, category: r.category, counted: 0, passed: 0, statuses: [], failedChecks: [] });
        task.statuses.push(r.status);
        for (const name of r.failedChecks || []) if (!task.failedChecks.includes(name)) task.failedChecks.push(name);
        if (!COUNTED.has(r.status)) continue;
        cat.counted++;
        task.counted++;
        if (r.status === "pass") {
            cat.passed++;
            task.passed++;
        }
    }
    for (const cat of Object.values(byCategory)) cat.rate = ratio(cat.passed, cat.counted);
    const taskIds = Object.keys(byTask).sort();

    const ambiguous = counted.filter((r) => r.category === "ambiguous");
    const ambiguousNoEdit = ambiguous.filter((r) => r.checks?.some((c) => c.type === "noMutations" && !c.turn && c.pass));
    const verifiable = counted.filter((r) => m(r).verifiedEdit === true || m(r).verifiedEdit === false);

    const failedCheckCounts = {};
    for (const r of counted) for (const name of r.failedChecks || []) bump(failedCheckCounts, name);

    const providers = {};
    const models = {};
    const upstreamErrors = {};
    for (const r of results) {
        for (const u of r.upstream || []) {
            if (u.status === 200) {
                bump(providers, u.provider);
                bump(models, u.servedModel || u.requestedModel || "?");
            } else {
                bump(upstreamErrors, `${u.provider} ${u.status}`);
            }
        }
    }

    return {
        attempts: results.length,
        counted: counted.length,
        passed: passed.length,
        failed: counted.length - passed.length,
        infraErrors: results.filter((r) => r.status === "infra_error").length,
        skipped: results.filter((r) => r.status === "skipped").length,
        passRate: ratio(passed.length, counted.length),
        infraRate: ratio(results.filter((r) => r.status === "infra_error").length, results.length),
        byCategory,
        byTask,
        stableTasks: taskIds.filter((id) => byTask[id].counted > 0 && byTask[id].passed === byTask[id].counted),
        mixedTasks: taskIds.filter((id) => byTask[id].passed > 0 && byTask[id].passed < byTask[id].counted),
        failingTasks: taskIds.filter((id) => byTask[id].counted > 0 && byTask[id].passed === 0),
        medianStepsPassed: median(passed.map((r) => m(r).steps || 0)),
        toolErrorRate: ratio(sum(counted, (r) => m(r).toolFailed), sum(counted, (r) => m(r).tools)),
        invalidArgsRate: ratio(sum(counted, (r) => m(r).invalidArgs), sum(counted, (r) => m(r).tools)),
        lengthStopRate: ratio(sum(counted, (r) => m(r).lengthStops), sum(counted, (r) => m(r).steps)),
        limitReachedRate: ratio(sum(counted, (r) => m(r).limitReachedTurns), sum(counted, (r) => m(r).turns)),
        ambiguousNoEditRate: ratio(ambiguousNoEdit.length, ambiguous.length),
        verifiedEditRate: ratio(verifiable.filter((r) => m(r).verifiedEdit).length, verifiable.length),
        writeFileOnExisting: sum(counted, (r) => m(r).writeFileOnExisting),
        fileDumpRate: ratio(counted.filter((r) => m(r).fileDump).length, counted.length),
        avgListFilesPerTurn: ratio(sum(counted, (r) => m(r).listFilesCalls), sum(counted, (r) => m(r).turns)),
        rejectedCommands: sum(counted, (r) => m(r).rejectedCommands),
        topFailedChecks: Object.entries(failedCheckCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
        providers,
        models,
        upstreamErrors,
        requests: sum(results, (r) => m(r).requests),
        tokens: {
            prompt: sum(results, (r) => m(r).tokens?.prompt),
            completion: sum(results, (r) => m(r).tokens?.completion),
            total: sum(results, (r) => m(r).tokens?.total)
        },
        durationMs: sum(results, (r) => r.durationMs)
    };
}

function pct(value) {
    return value === null || value === undefined ? "-" : `${(value * 100).toFixed(0)}%`;
}

function num(value, digits = 1) {
    return value === null || value === undefined ? "-" : String(Number(value.toFixed(digits)));
}

function table(header, rows) {
    return [`| ${header.join(" | ")} |`, `| ${header.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.join(" | ")} |`)];
}

function counts(obj) {
    const entries = Object.entries(obj).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return entries.length ? entries.map(([k, v]) => [k, String(v)]) : [["-", "0"]];
}

export function renderSummaryMarkdown(s, meta = {}) {
    const git = meta.git ? `${meta.git.commit}${meta.git.dirty ? " (ada perubahan belum di-commit)" : ""}` : "-";
    const flags = meta.flags || {};
    const lines = [
        `# Meteor Agent eval ${meta.stamp || ""}`.trim(),
        "",
        `- Commit: ${git}`,
        `- Node: ${meta.node || "-"}`,
        `- Hash prompt agen: ${meta.promptHash || "-"}, hash definisi tool: ${meta.toolsHash || "-"}`,
        `- Mode: ${meta.dryRun ? "dry run (model tiruan, angka tidak bermakna)" : "model asli"}, ulangan ${flags.repeat ?? "-"}, profil ${flags.profile ?? "-"}, batas request ${flags.maxRequests ?? "-"}`,
        `- Penyedia dengan key: ${(meta.providers || []).map((p) => `${p.name} (${p.keys})`).join(", ") || "-"}`,
        "",
        "## Ringkasan",
        "",
        ...table(["Metrik", "Nilai"], [
            ["Tingkat lulus", `${pct(s.passRate)} (${s.passed}/${s.counted})`],
            ["Tugas stabil (lulus di semua ulangan)", s.stableTasks.join(", ") || "-"],
            ["Tugas campuran", s.mixedTasks.join(", ") || "-"],
            ["Tugas selalu gagal", s.failingTasks.join(", ") || "-"],
            ["Error infrastruktur (tidak dihitung)", `${s.infraErrors} (${pct(s.infraRate)})`],
            ["Dilewati", String(s.skipped)],
            ["Median langkah pada tugas lulus", num(s.medianStepsPassed)],
            ["Rasio tool gagal", pct(s.toolErrorRate)],
            ["Rasio argumen tool tidak valid", pct(s.invalidArgsRate)],
            ["Langkah terpotong (length)", pct(s.lengthStopRate)],
            ["Giliran kena batas langkah", pct(s.limitReachedRate)],
            ["Permintaan ambigu dijawab tanpa edit", pct(s.ambiguousNoEditRate)],
            ["Edit yang diverifikasi dengan tes lulus", pct(s.verifiedEditRate)],
            ["write_file menimpa file yang ada", String(s.writeFileOnExisting)],
            ["Jawaban menempel blok kode panjang", pct(s.fileDumpRate)],
            ["Rata-rata list_files per giliran", num(s.avgListFilesPerTurn, 2)],
            ["Perintah ditolak allowlist", String(s.rejectedCommands)],
            ["Request ke worker", String(s.requests)],
            ["Token (prompt / completion / total)", `${s.tokens.prompt} / ${s.tokens.completion} / ${s.tokens.total}`],
            ["Durasi total", `${num(s.durationMs / 1000)} dtk`]
        ]),
        "",
        "## Per kategori",
        "",
        ...table(["Kategori", "Lulus", "Rate"], Object.keys(s.byCategory).sort().map((k) => [k, `${s.byCategory[k].passed}/${s.byCategory[k].counted}`, pct(s.byCategory[k].rate)])),
        "",
        "## Per tugas",
        "",
        ...table(["Tugas", "Kategori", "Hasil per ulangan", "Pemeriksa wajib yang gagal"], Object.keys(s.byTask).sort().map((id) => {
            const t = s.byTask[id];
            return [id, t.category, t.statuses.join(", "), t.failedChecks.join(", ") || "-"];
        })),
        "",
        "## Pemeriksa wajib yang paling sering gagal",
        "",
        ...table(["Pemeriksa", "Jumlah"], s.topFailedChecks.length ? s.topFailedChecks.map(([k, v]) => [k, String(v)]) : [["-", "0"]]),
        "",
        "## Penyedia yang melayani",
        "",
        ...table(["Penyedia", "Request sukses"], counts(s.providers)),
        "",
        ...table(["Model", "Request sukses"], counts(s.models)),
        "",
        ...table(["Error upstream", "Jumlah"], counts(s.upstreamErrors)),
        "",
        "Percobaan `infra_error` dan `skipped` tidak masuk tingkat lulus. Jalankan ulang dengan `--resume` untuk mengulang percobaan infra_error.",
        ""
    ];
    return lines.join("\n");
}

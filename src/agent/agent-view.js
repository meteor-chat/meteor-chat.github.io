export function renderFileTree(container, items, { filter = "", activePath = "", modifiedSet = new Set(), onSelect, onCite }) {
    container.textContent = "";
    const q = String(filter || "").trim().toLowerCase();
    const visible = items.filter((item) => !q || item.path.toLowerCase().includes(q));
    if (visible.length === 0) {
        const empty = document.createElement("div");
        empty.className = "ag-hint";
        empty.style.padding = "10px";
        empty.textContent = "Tidak ada file yang cocok.";
        container.appendChild(empty);
        return;
    }
    for (const item of visible) {
        const row = document.createElement("button");
        row.type = "button";
        row.className = `ag-tree-item${item.type === "dir" ? " dir" : ""}${item.path === activePath ? " active" : ""}`;
        const label = document.createElement("span");
        label.textContent = item.type === "dir" ? `${item.path}/` : item.path;
        row.appendChild(label);
        if (modifiedSet.has(item.path)) {
            const mod = document.createElement("span");
            mod.className = "ag-mod-badge";
            mod.textContent = "M";
            row.appendChild(mod);
        }
        row.addEventListener("click", () => {
            if (item.type === "file") onSelect?.(item.path);
            else onCite?.(item.path);
        });
        container.appendChild(row);
    }
}

export function renderCodeLines(container, text) {
    container.textContent = "";
    if (typeof text !== "string") {
        const empty = document.createElement("div");
        empty.className = "ag-hint";
        empty.style.padding = "14px";
        empty.textContent = "Pilih file di panel kiri untuk melihat isinya.";
        container.appendChild(empty);
        return;
    }
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const row = document.createElement("div");
        row.className = "ag-code-row";
        const ln = document.createElement("span");
        ln.className = "ag-ln";
        ln.textContent = String(i + 1);
        const lc = document.createElement("span");
        lc.className = "ag-lc";
        lc.textContent = lines[i];
        row.append(ln, lc);
        container.appendChild(row);
    }
}

export function renderDiffRows(container, rows) {
    container.textContent = "";
    if (!Array.isArray(rows) || rows.length === 0) {
        const empty = document.createElement("div");
        empty.className = "ag-hint";
        empty.style.padding = "14px";
        empty.textContent = "Belum ada perubahan diff untuk file ini.";
        container.appendChild(empty);
        return;
    }
    for (const r of rows) {
        const row = document.createElement("div");
        row.className = `ag-code-row${r.type === "add" ? " add" : r.type === "del" ? " del" : ""}`;
        const ln = document.createElement("span");
        ln.className = "ag-ln";
        ln.textContent = r.type === "add" ? `+${r.newLine || ""}` : r.type === "del" ? `-${r.oldLine || ""}` : String(r.newLine || r.oldLine || "");
        const lc = document.createElement("span");
        lc.className = "ag-lc";
        lc.textContent = r.text;
        row.append(ln, lc);
        container.appendChild(row);
    }
}

export function createToolCard(name, args, onInspect) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ag-tool-card";
    const left = document.createElement("span");
    const target = args?.path || args?.command || args?.query || args?.dir || ".";
    left.textContent = `${name} -> ${String(target).slice(0, 60)}`;
    const right = document.createElement("span");
    right.textContent = "running";
    btn.append(left, right);
    btn.addEventListener("click", () => onInspect?.());
    return {
        el: btn,
        finish(ok, meta = "") {
            btn.classList.add(ok ? "ok" : "err");
            right.textContent = meta || (ok ? "ok" : "gagal");
        }
    };
}

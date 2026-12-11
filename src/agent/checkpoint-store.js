export function createCheckpointStore() {
    const turns = [];
    let current = null;
    let rollingBack = false;

    return {
        beginTurn(label = "Agent Turn") {
            current = {
                id: `cp_${Date.now()}_${turns.length + 1}`,
                label,
                createdAt: Date.now(),
                files: new Map()
            };
            return current;
        },
        recordBefore(path, previousContent) {
            if (!current) this.beginTurn();
            if (!current.files.has(path)) {
                current.files.set(path, previousContent);
            }
        },
        commitTurn() {
            if (current && current.files.size > 0) {
                turns.push(current);
            }
            const committed = current;
            current = null;
            return committed;
        },
        discardCurrent() {
            current = null;
        },
        count() {
            return turns.length;
        },
        isRollingBack() {
            return rollingBack;
        },
        list() {
            return turns.map((t) => ({
                id: t.id,
                label: t.label,
                createdAt: t.createdAt,
                paths: [...t.files.keys()]
            }));
        },
        async rollbackLast(workspace) {
            if (rollingBack || turns.length === 0) return null;
            rollingBack = true;
            const turn = turns[turns.length - 1];
            const restored = [];
            try {
                for (const [path, previous] of turn.files.entries()) {
                    if (previous === null) {
                        if (typeof workspace.deleteFile === "function") {
                            await workspace.deleteFile(path);
                            restored.push({ path, action: "deleted" });
                        }
                    } else {
                        await workspace.writeFile({ path, content: previous });
                        restored.push({ path, action: "restored", content: previous });
                    }
                }
                turns.pop();
                return { turnId: turn.id, label: turn.label, restored };
            } finally {
                rollingBack = false;
            }
        },
        clear() {
            turns.length = 0;
            current = null;
        }
    };
}

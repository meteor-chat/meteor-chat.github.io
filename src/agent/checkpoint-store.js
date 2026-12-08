export function createCheckpointStore() {
    const turns = [];
    let current = null;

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
        list() {
            return turns.map((t) => ({
                id: t.id,
                label: t.label,
                createdAt: t.createdAt,
                paths: [...t.files.keys()]
            }));
        },
        async rollbackLast(workspace) {
            const turn = turns.pop();
            if (!turn) return null;
            const restored = [];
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
            return { turnId: turn.id, label: turn.label, restored };
        },
        clear() {
            turns.length = 0;
            current = null;
        }
    };
}

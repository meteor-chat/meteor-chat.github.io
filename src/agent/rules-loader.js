const MAX_RULES_CHARS = 3500;

function extractSkillSummary(raw, path) {
    const lines = String(raw || "").split(/\r?\n/).slice(0, 12);
    let name = "";
    let desc = "";
    for (const line of lines) {
        if (!name && line.startsWith("name:")) name = line.slice(5).trim();
        else if (!desc && line.startsWith("description:")) desc = line.slice(12).trim();
    }
    if (!name) name = path.split("/").slice(-2, -1)[0] || path;
    return `- ${name}: ${desc ? desc.slice(0, 140) : path}`;
}

export async function loadWorkspaceRules(workspace, treeItems = []) {
    const sections = [];
    const candidates = ["AGENTS.md", "README.md"];
    for (const rel of candidates) {
        if (!treeItems.some((item) => item.type === "file" && item.path === rel)) continue;
        try {
            const res = await workspace.readFile({ path: rel, startLine: 1, endLine: rel === "AGENTS.md" ? 100 : 40 });
            if (res?.raw) {
                sections.push(`[${rel}]\n${res.raw.slice(0, rel === "AGENTS.md" ? 2000 : 800)}`);
            }
        } catch {}
    }

    const skillFiles = treeItems
        .filter((item) => item.type === "file" && item.path.startsWith(".agents/skills/") && item.path.endsWith("/SKILL.md"))
        .slice(0, 12);

    if (skillFiles.length > 0) {
        const summaries = [];
        for (const item of skillFiles) {
            try {
                const res = await workspace.readFile({ path: item.path, startLine: 1, endLine: 15 });
                summaries.push(extractSkillSummary(res?.raw, item.path));
            } catch {}
        }
        if (summaries.length > 0) {
            sections.push(`[Installed Skills (${summaries.length})]\n${summaries.join("\n")}`);
        }
    }

    const joined = sections.join("\n\n");
    return {
        text: joined.slice(0, MAX_RULES_CHARS),
        hasAgentsMd: treeItems.some((item) => item.type === "file" && item.path === "AGENTS.md"),
        skillsCount: skillFiles.length
    };
}

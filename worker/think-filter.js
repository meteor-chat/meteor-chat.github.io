const OPEN_TAG = /<(think|thought|reasoning)>/i;
const OPEN_TAGS = Object.freeze(["<think>", "<thought>", "<reasoning>"]);

function partialSuffixLength(text, tag) {
    const lower = text.toLowerCase();
    for (let k = Math.min(tag.length - 1, lower.length); k > 0; k--) {
        if (lower.endsWith(tag.slice(0, k))) return k;
    }
    return 0;
}

function pendingOpenLength(text) {
    let best = 0;
    for (const tag of OPEN_TAGS) best = Math.max(best, partialSuffixLength(text, tag));
    return best;
}

export function createThinkFilter() {
    let buffer = "";
    let closeTag = null;

    return {
        push(text) {
            buffer += typeof text === "string" ? text : "";
            let visible = "";
            let hidden = "";
            while (buffer) {
                if (closeTag) {
                    const idx = buffer.toLowerCase().indexOf(closeTag);
                    if (idx === -1) {
                        const keep = partialSuffixLength(buffer, closeTag);
                        hidden += buffer.slice(0, buffer.length - keep);
                        buffer = buffer.slice(buffer.length - keep);
                        break;
                    }
                    hidden += buffer.slice(0, idx);
                    buffer = buffer.slice(idx + closeTag.length);
                    closeTag = null;
                    continue;
                }
                const match = OPEN_TAG.exec(buffer);
                if (match) {
                    visible += buffer.slice(0, match.index);
                    buffer = buffer.slice(match.index + match[0].length);
                    closeTag = `</${match[1].toLowerCase()}>`;
                    continue;
                }
                const keep = pendingOpenLength(buffer);
                visible += buffer.slice(0, buffer.length - keep);
                buffer = buffer.slice(buffer.length - keep);
                break;
            }
            return { visible, hidden };
        },
        flush() {
            const rest = buffer;
            buffer = "";
            if (closeTag) {
                closeTag = null;
                return { visible: "", hidden: rest };
            }
            return { visible: rest, hidden: "" };
        }
    };
}

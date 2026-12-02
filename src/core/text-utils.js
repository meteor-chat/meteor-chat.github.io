export function escapeHTML(text) {
    return (text || "").replace(/[&<>"']/g, function(m) {
        switch (m) {
            case "&": return "&amp;";
            case "<": return "&lt;";
            case ">": return "&gt;";
            case '"': return "&quot;";
            case "'": return "&#039;";
            default: return m;
        }
    });
}

function stripRawThinking(text) {
    if (!text) return text;
    const markerRegex = /^(?:\*{0,2}(?:Here(?:'s| is) a thinking process|Thinking Process|Thought Process)\*{0,2}:?\s*)/i;
    if (!markerRegex.test(text.trim())) {
        return text;
    }
    const withoutMarker = text.trim().replace(markerRegex, "");
    const explicitMatch = withoutMarker.match(/\n\n(?:(?:Final )?Answer|Response|Jawaban):\s*([\s\S]*)$/i);
    if (explicitMatch && explicitMatch[1].trim()) {
        return explicitMatch[1].trim();
    }
    const paragraphs = withoutMarker.split(/\n\s*\n/);
    const metaKeywords = [
        "analyze", "constraint", "guideline", "system note", "user says",
        "i need to", "i should", "i could", "i can't", "let's ", "rules summary",
        "the user", "my identity", "opening sentences", "thinking process"
    ];
    let answerParagraphs = [];
    let inAnswer = false;
    for (let i = 0; i < paragraphs.length; i += 1) {
        const p = paragraphs[i].trim();
        if (!p) continue;
        const lower = p.toLowerCase();
        const hasMeta = metaKeywords.some((kw) => lower.includes(kw));
        if (!hasMeta && i > 0) {
            inAnswer = true;
        }
        if (inAnswer) {
            answerParagraphs.push(p);
        }
    }
    if (answerParagraphs.length > 0) {
        return answerParagraphs.join("\n\n").trim();
    }
    return "";
}

export function stripThinkTags(text) {
    if (!text) return text;
    let cleaned = text
        .replace(/<(think|thought|reasoning)>[\s\S]*?<\/\1>/gi, "")
        .replace(/\[(?:Thinking|Thought Process):[\s\S]*?\]/gi, "");

    const tags = ["think", "thought", "reasoning"];
    for (let i = 0; i < tags.length; i += 1) {
        const tag = tags[i];
        const openTag = `<${tag}>`;
        const closeTag = `</${tag}>`;
        const openIdx = cleaned.toLowerCase().lastIndexOf(openTag);
        if (openIdx !== -1 && cleaned.toLowerCase().indexOf(closeTag, openIdx) === -1) {
            cleaned = cleaned.substring(0, openIdx);
        }
        const closeIdx = cleaned.toLowerCase().indexOf(closeTag);
        if (closeIdx !== -1 && cleaned.toLowerCase().indexOf(openTag) === -1) {
            cleaned = cleaned.substring(closeIdx + closeTag.length);
        }
    }

    const lastOpenAngle = cleaned.lastIndexOf("<");
    if (lastOpenAngle !== -1) {
        const partial = cleaned.substring(lastOpenAngle).toLowerCase();
        if ("<think>".startsWith(partial) || "<thought>".startsWith(partial) || "<reasoning>".startsWith(partial)) {
            cleaned = cleaned.substring(0, lastOpenAngle);
        }
    }

    return stripRawThinking(cleaned).trim();
}

const CHOICE_PATTERNS = [
    /\blebih\s+baik\b/i,
    /\bmending\b/i,
    /\bsebaiknya\b/i,
    /\bbagusan\b/i,
    /\benakan\b/i,
    /\bvs\b/i,
    /\bversus\b/i,
    /\bdibandingkan?\b/i,
    /\bperbedaan\b/i,
    /\bbedanya\b/i,
    /\bpilih\s+(yang\s+)?mana\b/i,
    /\S+\s+atau\s+(?!tidak\b|bukan\b)\S+\s+(untuk|buat|di)\b/i,
    /^(?!ya\b|benar\b|salah\b)[\w.#+-]+\s+atau\s+(?!tidak\b|bukan\b|salah\b|benar\b)[\w.#+-]+\s*\?*$/i
];

export function isChoiceQuery(text) {
    const trimmed = (text || "").trim();
    if (!trimmed) return false;
    return CHOICE_PATTERNS.some((pattern) => pattern.test(trimmed));
}

const TUTOR_PATTERNS = [
    /\b(mulai\s+belajar|belajar\s+.+\s+dari\s+nol|belajar\s+pelan)\b/i,
    /\b(ajari|ajarin|bimbing|tuntun)\b/i,
    /\b(pelan[\s-]+pelan|step\s+by\s+step|langkah\s+demi\s+langkah|dari\s+nol)\b/i,
    /\b(latihan\s+soal|kasih\s+latihan|buat\s+data\s+baru|kasih\s+soal|coba\s+buat\s+data)\b/i,
    /\b(aku\s+(tidak|nggak|gak|ga)\s+tahu\s+apa\s+itu|kenapa\s+tiba[\s-]+tiba|belum\s+paham|masih\s+bingung)\b/i
];

const TUTOR_ASSISTANT_PROMPT = /\b(giliranmu|berapa\s+hasilnya|sudah\s+paham|mau\s+lanjut|lanjut\s+iterasi|hitung\s+untuk|kerjakan\s+pelan)\b/i;
const TUTOR_USER_CONTINUATION = /^(oke\s*)?(lanjut|paham|siap|mengerti|gas|step|iterasi|1|2)\b|[=+\-*/]\s*-?\d/i;

export function isTutorQuery(text, messages = []) {
    const trimmed = (text || "").trim();
    if (!trimmed) return false;
    if (TUTOR_PATTERNS.some((pattern) => pattern.test(trimmed))) return true;
    if (Array.isArray(messages) && messages.length > 0) {
        for (let i = messages.length - 1; i >= Math.max(0, messages.length - 3); i--) {
            if (messages[i]?.role === "assistant") {
                if (TUTOR_ASSISTANT_PROMPT.test(messages[i].content || "") && TUTOR_USER_CONTINUATION.test(trimmed)) {
                    return true;
                }
                break;
            }
        }
    }
    return false;
}
export function getQueryType(text) {
    const trimmed = (text || "").trim();
    if (!trimmed) return "micro";
    const lower = trimmed.toLowerCase();
    const heavyKeywords = [
        "kode", "code", "program", "script", "buatkan", "implementasi",
        "lanjutkan", "proyek", "lengkap", "buatlah", "bikin", "algoritma"
    ];
    const isHeavy = heavyKeywords.some((kw) => {
        const regex = new RegExp(`\\b${kw}\\b`, "i");
        return regex.test(lower);
    });
    if (isHeavy) return "heavy";

    const explainKeywords = [
        "jelaskan", "explain", "mengapa", "kenapa", "bagaimana", "bandingkan",
        "analisis", "uraikan", "ceritakan", "langkah", "steps", "cara", "resep",
        "tutorial", "panduan", "tahapan", "metode", "tips"
    ];
    const wantsExplanation = explainKeywords.some((kw) => {
        const regex = new RegExp(`\\b${kw}\\b`, "i");
        return regex.test(lower);
    });
    if (wantsExplanation || isChoiceQuery(trimmed) || isTutorQuery(trimmed)) return "standard";

    const words = trimmed.split(/\s+/);
    if (words.length <= 6 && trimmed.length <= 45) {
        return "micro";
    }

    return "standard";
}

const LOGIC_MATH_PATTERNS = [
    /\b(algebra|logic|logika|puzzle|riddle|teka[\s-]+teki|proof|prove|buktikan|equation|persamaan|integral|matrix|matriks|probability|probabilitas|combinatorics|kombinatorika)\b/i,
    /\b(whole\s+numbers|positive\s+integers|bilangan\s+bulat|product\s+is|sum\s+is|switches|light\s+bulbs|saklar|bola\s+lampu|your\s+mission)\b/i,
    /\b(paradox|paradoks|kontradiksi|contradiction|self[\s-]+referential|referensi[\s-]+diri|silogisme|syllogism|deduksi|deduction|premis|premise|fallacy|sesat\s+pikir|truth\s+table|tabel\s+kebenaran|bukti\s+formal|penalaran\s+formal|formal\s+proof|formal\s+reasoning)\b/i,
    /\bjika\b[\s\S]{1,160}\b(berarti|maka)\b[\s\S]{1,120}\b(salah|benar)\b[\s\S]{1,160}\bjika\b/i,
    /\bif\b[\s\S]{1,160}\b(then|means)\b[\s\S]{1,120}\b(true|false)\b[\s\S]{1,160}\bif\b/i,
    /\b(tentukan\s+apakah|determine\s+whether|jangan\s+menggunakan\s+jawaban\s+ambigu|without\s+ambiguity|no\s+ambiguous\s+answer)\b/i
];

export function isLogicOrMathQuery(text) {
    const trimmed = (text || "").trim();
    if (!trimmed) return false;
    return LOGIC_MATH_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function getMaxTokens(text) {
    const type = getQueryType(text);
    if (type === "heavy") return 2560;
    if (type === "micro") return 384;
    return 1024;
}

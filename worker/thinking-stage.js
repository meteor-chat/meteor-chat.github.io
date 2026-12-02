export const STAGES = Object.freeze(["understand", "explore", "verify", "conclude"]);

const STAGE_RULES = Object.freeze([
    {
        stage: "conclude",
        minChars: 1500,
        pattern: /\b(so the answer|therefore|final answer|in conclusion|to summarize|let me (write|draft|format|compose)|now (write|draft|format|compose)|jadi jawabannya|kesimpulan|jawaban akhir|menyusun jawaban)\b/i
    },
    {
        stage: "verify",
        minChars: 900,
        pattern: /\b(check|verify|double[\s-]?check|re-?check|confirm|sanity|validate|periksa|cek ulang|pastikan|verifikasi)\b/i
    },
    {
        stage: "explore",
        minChars: 200,
        pattern: /\b(try|trying|suppose|consider|case|alternatively|what if|option|approach|coba|misalkan|andaikan|kemungkinan|kasus|pendekatan)\b/i
    }
]);

const EXPLORE_BY_LENGTH = 1200;
const WINDOW = 400;

export function createStageTracker() {
    let index = 0;
    let chars = 0;
    let tail = "";

    const moveTo = (stage) => {
        const next = STAGES.indexOf(stage);
        if (next > index) index = next;
    };

    return {
        get stage() {
            return STAGES[index];
        },
        get chars() {
            return chars;
        },
        feed(text) {
            if (typeof text !== "string" || !text) return STAGES[index];
            chars += text.length;
            tail = (tail + text).slice(-WINDOW);
            for (const rule of STAGE_RULES) {
                if (chars >= rule.minChars && rule.pattern.test(tail)) {
                    moveTo(rule.stage);
                    break;
                }
            }
            if (chars >= EXPLORE_BY_LENGTH) moveTo("explore");
            return STAGES[index];
        }
    };
}

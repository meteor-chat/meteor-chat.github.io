const encoder = new TextEncoder();

export const DRY_RUN_ENV = Object.freeze({ GROQ_API_KEYS: "dry-run-key", OPENROUTER_API_KEYS: "dry-run-key" });
export const DRY_RUN_ANSWER = "Dry run: tidak ada perubahan yang dibuat.";

function sse(events) {
    const body = new ReadableStream({
        start(controller) {
            for (const ev of events) controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
            controller.close();
        }
    });
    return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

export function createDryRunUpstream() {
    return async (_url, init = {}) => {
        let messages = [];
        try {
            messages = JSON.parse(String(init.body || "{}")).messages || [];
        } catch {}
        const last = messages[messages.length - 1];
        const usage = { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 };
        if (last?.role === "tool") {
            return sse([{ model: "dry-run", choices: [{ delta: { content: DRY_RUN_ANSWER }, finish_reason: "stop" }], usage }]);
        }
        return sse([{
            model: "dry-run",
            choices: [{
                delta: { tool_calls: [{ index: 0, id: `dry_${messages.length}`, type: "function", function: { name: "list_files", arguments: "{\"dir\":\".\",\"max_depth\":2}" } }] },
                finish_reason: "tool_calls"
            }],
            usage
        }]);
    };
}

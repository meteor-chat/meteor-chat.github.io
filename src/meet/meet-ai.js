import { CHAT_ENDPOINT } from "../core/config.js";
import { classifyError } from "../chat/api/api-errors.js";
import { parseStream } from "../chat/api/api-stream.js";
import { stripThinkTags } from "../core/text-utils.js";
import { formatDuration, formatTimeClock } from "./meet-utils.js";

export async function summarizeMeetingChat({ roomCode, durationSec, participants, chatMessages, onChunk }) {
    if (!Array.isArray(chatMessages) || chatMessages.length === 0) {
        throw new Error("Belum ada pesan chat rapat untuk dirangkum. Tulis poin diskusi di kolom chat terlebih dahulu.");
    }

    const transcript = chatMessages
        .slice(-60)
        .map((m) => `[${formatTimeClock(m.ts)}] ${m.name}: ${m.text}`)
        .join("\n");

    const participantNames = participants.map((p) => p.name).join(", ") || "Peserta";
    const systemPrompt =
        "Kamu adalah Meteor AI, asisten notulensi rapat profesional berbahasa Indonesia. " +
        "Buat rangkuman rapat yang singkat, akurat, dan terstruktur dalam Bahasa Indonesia berdasarkan transkrip chat rapat. " +
        "DILARANG mengarang informasi yang tidak ada di transkrip. " +
        "Format jawaban:\n" +
        "1. Ringkasan Singkat (1-2 kalimat)\n" +
        "2. Poin Diskusi Utama (daftar poin ringkas)\n" +
        "3. Keputusan & Tindak Lanjut (jika ada, atau tulis 'Belum ada keputusan tertulis di chat').";

    const userPrompt =
        `Ruang Rapat: ${roomCode}\n` +
        `Durasi: ${formatDuration(durationSec)}\n` +
        `Peserta: ${participantNames}\n\n` +
        `Transkrip Chat Rapat:\n${transcript}`;

    const res = await fetch(CHAT_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            route: "summary",
            messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: userPrompt }
            ],
            stream: true,
            max_tokens: 1024,
            temperature: 0.4,
            top_p: 0.9,
            reasoning: "low"
        })
    });

    if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(classifyError(res.status, res.headers.get("Retry-After"), errText).message);
    }

    let fullText = "";
    await parseStream(res.body, (chunk) => {
        fullText += chunk;
        const clean = stripThinkTags(fullText);
        if (clean && typeof onChunk === "function") onChunk(clean);
    });

    const finalClean = stripThinkTags(fullText);
    if (!finalClean) throw new Error("Rangkuman kosong dari AI. Silakan coba lagi.");
    return finalClean;
}

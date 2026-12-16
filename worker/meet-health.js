import { getIceServers, hasTurnEntry } from "./meet-room-core.js";

const DISCORD_LIMIT = 2000;

export async function sendAlert(env, { subject, text }, fetchImpl = fetch) {
    const url = typeof env?.MEET_ALERT_WEBHOOK === "string" ? env.MEET_ALERT_WEBHOOK.trim() : "";
    if (!url) throw new Error("MEET_ALERT_WEBHOOK belum dipasang");
    const content = `**${subject}**\n${text}`.slice(0, DISCORD_LIMIT);
    const res = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content })
    });
    if (!res.ok) throw new Error(`webhook HTTP ${res.status}`);
}

function formatWib(ms) {
    return new Date(ms + 7 * 3600 * 1000).toISOString().replace("T", " ").slice(0, 16) + " WIB";
}

function buildMessage(prev, turnOk, now) {
    const time = formatWib(now);
    if (!prev) {
        return {
            subject: "[Meteor Meet] Pemantauan aktif",
            text: `${time}. Relay TURN saat ini ${turnOk ? "aktif" : "MATI"}. Pemeriksaan berjalan tiap 30 menit dan hanya mengirim pesan saat status berubah.`
        };
    }
    if (prev.turn_ok && !turnOk) {
        return {
            subject: "[Meteor Meet] Relay TURN mati",
            text: [
                `${time}. Cloudflare tidak lagi menerbitkan kredensial TURN. Pengguna di jaringan ketat tidak akan bisa tersambung.`,
                "Langkah:",
                "1. Buka dashboard Cloudflare > Realtime > TURN Server, pastikan key `meteor-meet` masih ada.",
                "2. Jalankan `npx.cmd wrangler tail meteor` dan cari log `[meet-ice]` untuk melihat penyebabnya.",
                "3. Kalau key hilang, buat key baru lalu pasang ulang secret `CF_TURN_TOKEN_ID` dan `CF_TURN_API_TOKEN`."
            ].join("\n")
        };
    }
    if (!prev.turn_ok && turnOk) {
        return { subject: "[Meteor Meet] Relay TURN pulih", text: `${time}. Kredensial TURN kembali diterbitkan.` };
    }
    return null;
}

export async function checkMeetHealth(env, { getIce = getIceServers, now = Date.now(), fetchImpl = fetch } = {}) {
    try {
        const turnOk = hasTurnEntry(await getIce(env)) ? 1 : 0;
        const prev = await env.DB.prepare("SELECT turn_ok, changed_at FROM meet_health WHERE id = 1").first();
        const message = buildMessage(prev, turnOk, now);

        if (message) {
            await sendAlert(env, message, fetchImpl);
        } else if (prev && prev.turn_ok === turnOk) {
            return;
        }

        await env.DB.prepare(
            "INSERT INTO meet_health (id, turn_ok, changed_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET turn_ok = excluded.turn_ok, changed_at = excluded.changed_at"
        )
            .bind(turnOk, now)
            .run();
    } catch (err) {
        console.warn("[meet-health] gagal", err?.message);
    }
}

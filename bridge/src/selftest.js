import { readClipboard, writeClipboard } from "./clipboard.js";

const MOVE_PROBE_PX = 40;
const SAMPLE_TEXT = "Meteor \u2713 \u00e9\u00f1 \u65e5\u672c \ud83d\ude80";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runSelfTest(driver, {
    clipboard = false,
    media = false,
    readClip = readClipboard,
    writeClip = writeClipboard,
    wait = sleep
} = {}) {
    const results = [];
    const add = (name, ok, detail) => results.push({ name, ok, detail });

    try {
        const before = driver.getPosition();
        const sign = before.x >= 100 ? -1 : 1;
        driver.moveBy(sign * MOVE_PROBE_PX, 0);
        await wait(40);
        const after = driver.getPosition();
        driver.moveBy(-sign * MOVE_PROBE_PX, 0);
        const measured = (after.x - before.x) * sign;
        const ok = Math.abs(measured - MOVE_PROBE_PX) <= 2;
        let detail = `bergeser ${measured}px dari ${MOVE_PROBE_PX}px yang diminta`;
        if (!ok && measured > 0) detail += `. Coba jalankan dengan --move-scale ${(MOVE_PROBE_PX / measured).toFixed(2)}`;
        if (!ok && measured <= 0) detail += ". Kursor tidak bergerak; periksa izin aksesibilitas atau jendela admin";
        add("Mouse relatif", ok, detail);
    } catch (err) {
        add("Mouse relatif", false, err?.message || String(err));
    }

    add("Keyboard", true, "dilewati: tes tidak mengetik ke jendela Anda tanpa izin");

    if (media) {
        try {
            driver.media("audio_vol_up");
            await wait(150);
            driver.media("audio_vol_down");
            add("Tombol media", true, "volume naik lalu turun terkirim; cek apakah indikator volume Windows muncul");
        } catch (err) {
            add("Tombol media", false, err?.message || String(err));
        }
    } else {
        add("Tombol media", true, "dilewati: tambahkan --media untuk menguji volume naik lalu turun");
    }

    if (clipboard) {
        let previous = null;
        try {
            previous = await readClip();
        } catch {}
        try {
            await writeClip(SAMPLE_TEXT);
            const readBack = await readClip();
            const ok = readBack.replace(/\r\n/g, "\n").trim() === SAMPLE_TEXT;
            add("Clipboard Unicode", ok, ok ? "teks Unicode tertulis dan terbaca kembali" : `isi berbeda: ${JSON.stringify(readBack.slice(0, 40))}`);
        } catch (err) {
            add("Clipboard Unicode", false, err?.message || String(err));
        }
        if (previous !== null) {
            try { await writeClip(previous); } catch {}
        }
    } else {
        add("Clipboard Unicode", true, "dilewati: tambahkan --clipboard (isi clipboard Anda dikembalikan setelah tes)");
    }

    return results;
}

export function formatSelfTest(results) {
    return results.map((r) => `${r.ok ? "[OK]   " : "[GAGAL]"} ${r.name}: ${r.detail}`);
}

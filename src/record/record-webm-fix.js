const MP4_CANDIDATES = [
    "video/mp4;codecs=avc1.64003E,mp4a.40.2",
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4;codecs=avc1.424028,mp4a.40.2",
    "video/mp4"
];

const WEBM_CANDIDATES = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm;codecs=h264,opus",
    "video/webm"
];

function labelForMime(mimeType) {
    if (mimeType.includes("mp4")) return "MP4 (H.264)";
    if (mimeType.includes("vp9")) return "WebM (VP9)";
    if (mimeType.includes("vp8")) return "WebM (VP8)";
    if (mimeType.includes("h264")) return "WebM (H.264)";
    return "WebM";
}

export function pickSupportedMimeType(preferred = "auto", recorderCtor = globalThis.MediaRecorder) {
    const order = preferred === "webm"
        ? [...WEBM_CANDIDATES, ...MP4_CANDIDATES]
        : [...MP4_CANDIDATES, ...WEBM_CANDIDATES];
    const supportsFn = typeof recorderCtor?.isTypeSupported === "function";
    if (supportsFn) {
        for (const mimeType of order) {
            if (recorderCtor.isTypeSupported(mimeType)) {
                return {
                    mimeType,
                    ext: mimeType.includes("mp4") ? "mp4" : "webm",
                    label: labelForMime(mimeType)
                };
            }
        }
    }
    return { mimeType: "video/webm", ext: "webm", label: "WebM" };
}

function readVint(bytes, offset, allowUnknown = true) {
    if (offset >= bytes.length) return null;
    const first = bytes[offset];
    if (first === 0) return null;
    let length = 1;
    let mask = 0x80;
    while (length <= 8 && (first & mask) === 0) {
        mask >>= 1;
        length++;
    }
    if (length > 8 || offset + length > bytes.length) return null;
    let value = allowUnknown ? (first & (mask - 1)) : first;
    let allOnes = (first & (mask - 1)) === (mask - 1);
    for (let i = 1; i < length; i++) {
        value = value * 256 + bytes[offset + i];
        if (bytes[offset + i] !== 0xff) allOnes = false;
    }
    return { value, length, unknown: allowUnknown && allOnes };
}

function writeVintSize(value, length) {
    const out = new Uint8Array(length);
    let v = value;
    for (let i = length - 1; i >= 0; i--) {
        out[i] = v & 0xff;
        v = Math.floor(v / 256);
    }
    out[0] |= 1 << (8 - length);
    return out;
}

function maxVintForLength(length) {
    if (length >= 7) return Number.MAX_SAFE_INTEGER;
    return Math.pow(2, 7 * length) - 2;
}

function findSequence(bytes, seq, start, end) {
    const limit = Math.min(end, bytes.length - seq.length);
    for (let i = start; i <= limit; i++) {
        let matched = true;
        for (let j = 0; j < seq.length; j++) {
            if (bytes[i + j] !== seq[j]) {
                matched = false;
                break;
            }
        }
        if (matched) return i;
    }
    return -1;
}

function readUintBE(bytes, offset, length) {
    let val = 0;
    for (let i = 0; i < length; i++) {
        val = val * 256 + bytes[offset + i];
    }
    return val;
}

function encodeFloat64BE(val) {
    const buf = new ArrayBuffer(8);
    new DataView(buf).setFloat64(0, val, false);
    return new Uint8Array(buf);
}

export async function patchWebmDuration(blob, durationMs) {
    if (!blob || !Number.isFinite(durationMs) || durationMs <= 0) return blob;
    const typeLower = String(blob.type || "").toLowerCase();
    if (!typeLower.includes("webm")) return blob;
    try {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const scanEnd = Math.min(bytes.length, 65536);
        const segIdx = findSequence(bytes, [0x18, 0x53, 0x80, 0x67], 0, scanEnd);
        if (segIdx < 0) return blob;
        const segSizeOffset = segIdx + 4;
        const segVint = readVint(bytes, segSizeOffset, true);
        if (!segVint) return blob;

        const infoIdx = findSequence(bytes, [0x15, 0x49, 0xa9, 0x66], segSizeOffset + segVint.length, scanEnd);
        if (infoIdx < 0) return blob;
        const infoSizeOffset = infoIdx + 4;
        const infoVint = readVint(bytes, infoSizeOffset, true);
        if (!infoVint || infoVint.unknown) return blob;

        const infoDataStart = infoSizeOffset + infoVint.length;
        const infoDataEnd = infoDataStart + infoVint.value;
        if (infoDataEnd > bytes.length) return blob;

        let pos = infoDataStart;
        let timecodeScale = 1000000;
        let durationOffset = -1;
        let durationLen = 0;

        while (pos < infoDataEnd) {
            const idVint = readVint(bytes, pos, false);
            if (!idVint) break;
            const elemId = idVint.value;
            const sizePos = pos + idVint.length;
            const sizeVint = readVint(bytes, sizePos, true);
            if (!sizeVint || sizeVint.unknown) break;
            const dataPos = sizePos + sizeVint.length;
            const dataEnd = dataPos + sizeVint.value;
            if (dataEnd > infoDataEnd) break;

            if (elemId === 0x2ad7b1 && sizeVint.value > 0 && sizeVint.value <= 8) {
                timecodeScale = readUintBE(bytes, dataPos, sizeVint.value) || 1000000;
            } else if (elemId === 0x4489) {
                durationOffset = dataPos;
                durationLen = sizeVint.value;
            }
            pos = dataEnd;
        }

        const scaledDuration = durationMs * (1000000 / timecodeScale);
        if (durationOffset >= 0 && (durationLen === 4 || durationLen === 8)) {
            const view = new DataView(bytes.buffer, bytes.byteOffset + durationOffset, durationLen);
            if (durationLen === 4) view.setFloat32(0, scaledDuration, false);
            else view.setFloat64(0, scaledDuration, false);
            return new Blob([bytes], { type: blob.type });
        }

        const newInfoVal = infoVint.value + 11;
        if (newInfoVal > maxVintForLength(infoVint.length)) return blob;

        const out = new Uint8Array(bytes.length + 11);
        out.set(bytes.subarray(0, infoDataEnd), 0);
        const durHeader = new Uint8Array([0x44, 0x89, 0x88]);
        out.set(durHeader, infoDataEnd);
        out.set(encodeFloat64BE(scaledDuration), infoDataEnd + 3);
        out.set(bytes.subarray(infoDataEnd), infoDataEnd + 11);

        out.set(writeVintSize(newInfoVal, infoVint.length), infoSizeOffset);
        if (!segVint.unknown) {
            const newSegVal = segVint.value + 11;
            if (newSegVal <= maxVintForLength(segVint.length)) {
                out.set(writeVintSize(newSegVal, segVint.length), segSizeOffset);
            }
        }
        return new Blob([out], { type: blob.type });
    } catch {
        return blob;
    }
}

export function formatRecordTime(ms) {
    const secs = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const hrs = Math.floor(secs / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    const rem = secs % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(rem)}` : `${pad(mins)}:${pad(rem)}`;
}

export function formatFileSize(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    if (n < 1024) return `${n} B`;
    if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
    return `${(n / 1073741824).toFixed(2)} GB`;
}

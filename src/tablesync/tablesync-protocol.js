export const EPHEMERAL_PACKET_BYTES = 14;
export const FILE_HEADER_BYTES = 16;

export const EPHEMERAL_TYPE = Object.freeze({
    CURSOR: 1,
    LASER: 2,
    LASER_END: 3
});

export const FILE_MSG_TYPE = 10;

export const GUEST_PALETTE = Object.freeze([
    "#38bdf8",
    "#f472b6",
    "#a78bfa",
    "#34d399",
    "#fbbf24",
    "#fb7185",
    "#2dd4bf",
    "#f97316"
]);

const ADJECTIVES = ["Amber", "Cyan", "Emerald", "Coral", "Indigo", "Silver", "Crimson", "Teal"];
const ANIMALS = ["Fox", "Lynx", "Falcon", "Otter", "Crane", "Wolf", "Finch", "Panda"];

export function makeGuestIdentity() {
    const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
    const ani = ANIMALS[Math.floor(Math.random() * ANIMALS.length)];
    const color = GUEST_PALETTE[Math.floor(Math.random() * GUEST_PALETTE.length)];
    return { name: `${adj} ${ani}`, color };
}

export function clamp01(val) {
    if (!Number.isFinite(val)) return 0;
    if (val < 0) return 0;
    if (val > 1) return 1;
    return val;
}

export function encodeEphemeralPacket({ msgType, peerIdx = 0, seq = 0, nx = 0, ny = 0, flags = 0 }) {
    const buf = new ArrayBuffer(EPHEMERAL_PACKET_BYTES);
    const view = new DataView(buf);
    view.setUint8(0, msgType & 0xff);
    view.setUint8(1, peerIdx & 0xff);
    view.setUint16(2, seq & 0xffff, true);
    view.setFloat32(4, clamp01(nx), true);
    view.setFloat32(8, clamp01(ny), true);
    view.setUint8(12, flags & 0xff);
    view.setUint8(13, 0);
    return buf;
}

export function decodeEphemeralPacket(buf) {
    if (!buf || buf.byteLength < EPHEMERAL_PACKET_BYTES) return null;
    const view = new DataView(buf);
    return {
        msgType: view.getUint8(0),
        peerIdx: view.getUint8(1),
        seq: view.getUint16(2, true),
        nx: clamp01(view.getFloat32(4, true)),
        ny: clamp01(view.getFloat32(8, true)),
        flags: view.getUint8(12)
    };
}

export function encodeFileChunk({ fileRev = 1, chunkIndex = 0, totalChunks = 1, payload }) {
    const bytes = payload instanceof Uint8Array ? payload : new Uint8Array(payload || 0);
    const buf = new ArrayBuffer(FILE_HEADER_BYTES + bytes.byteLength);
    const view = new DataView(buf);
    view.setUint8(0, FILE_MSG_TYPE);
    view.setUint16(1, fileRev & 0xffff, true);
    view.setUint32(3, chunkIndex >>> 0, true);
    view.setUint32(7, totalChunks >>> 0, true);
    view.setUint32(11, bytes.byteLength >>> 0, true);
    view.setUint8(15, 0);
    new Uint8Array(buf, FILE_HEADER_BYTES).set(bytes);
    return buf;
}

export function decodeFileChunk(buf) {
    if (!buf || buf.byteLength < FILE_HEADER_BYTES) return null;
    const view = new DataView(buf);
    if (view.getUint8(0) !== FILE_MSG_TYPE) return null;
    const fileRev = view.getUint16(1, true);
    const chunkIndex = view.getUint32(3, true);
    const totalChunks = view.getUint32(7, true);
    const payloadBytes = view.getUint32(11, true);
    if (FILE_HEADER_BYTES + payloadBytes > buf.byteLength) return null;
    const payload = new Uint8Array(buf, FILE_HEADER_BYTES, payloadBytes);
    return { fileRev, chunkIndex, totalChunks, payload };
}

export function screenToNormalized(clientX, clientY, pageRect) {
    if (!pageRect || pageRect.width <= 0 || pageRect.height <= 0) {
        return { nx: 0, ny: 0 };
    }
    return {
        nx: clamp01((clientX - pageRect.left) / pageRect.width),
        ny: clamp01((clientY - pageRect.top) / pageRect.height)
    };
}

export function normalizedToScreen(nx, ny, pageRect) {
    if (!pageRect) return { x: 0, y: 0 };
    return {
        x: pageRect.left + clamp01(nx) * pageRect.width,
        y: pageRect.top + clamp01(ny) * pageRect.height
    };
}

export function fitViewportToContainer(hostBox, basePageSize, containerSize) {
    const bw = Math.max(1, basePageSize?.width || 1);
    const bh = Math.max(1, basePageSize?.height || 1);
    const cw = Math.max(1, containerSize?.width || 1);
    const ch = Math.max(1, containerSize?.height || 1);

    const vw = Math.max(0.05, Math.min(1, hostBox?.vw || 1));
    const vh = Math.max(0.05, Math.min(1, hostBox?.vh || 1));
    const vx = clamp01(hostBox?.vx || 0);
    const vy = clamp01(hostBox?.vy || 0);

    const targetW = vw * bw;
    const targetH = vh * bh;
    const scale = Math.min(cw / targetW, ch / targetH);

    const centerNx = vx + vw * 0.5;
    const centerNy = vy + vh * 0.5;
    const offsetX = cw * 0.5 - centerNx * bw * scale;
    const offsetY = ch * 0.5 - centerNy * bh * scale;

    return { scale, offsetX, offsetY };
}

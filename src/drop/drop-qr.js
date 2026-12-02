const VERSION_SPECS = [
    null,
    { size: 21, maxBytes: 14, dataCodewords: 16, ecPerBlock: 10, blocks: 1, align: [] },
    { size: 25, maxBytes: 26, dataCodewords: 28, ecPerBlock: 16, blocks: 1, align: [6, 18] },
    { size: 29, maxBytes: 42, dataCodewords: 44, ecPerBlock: 26, blocks: 1, align: [6, 22] },
    { size: 33, maxBytes: 62, dataCodewords: 64, ecPerBlock: 18, blocks: 2, align: [6, 26] },
    { size: 37, maxBytes: 84, dataCodewords: 86, ecPerBlock: 24, blocks: 2, align: [6, 30] },
    { size: 41, maxBytes: 106, dataCodewords: 108, ecPerBlock: 16, blocks: 4, align: [6, 34] }
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(function initGalois() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
        GF_EXP[i] = x;
        GF_LOG[x] = i;
        x <<= 1;
        if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
        GF_EXP[i] = GF_EXP[i - 255];
    }
})();

function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
        const next = new Array(poly.length + 1).fill(0);
        const factor = GF_EXP[i];
        for (let j = 0; j < poly.length; j++) {
            next[j] ^= poly[j];
            next[j + 1] ^= gfMul(poly[j], factor);
        }
        poly = next;
    }
    return poly;
}

function rsEncode(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const msg = new Uint8Array(data.length + ecCount);
    msg.set(data);
    for (let i = 0; i < data.length; i++) {
        const coef = msg[i];
        if (coef !== 0) {
            for (let j = 1; j < gen.length; j++) {
                msg[i + j] ^= gfMul(gen[j], coef);
            }
        }
    }
    return msg.slice(data.length);
}

function pickVersion(byteLength) {
    for (let v = 1; v < VERSION_SPECS.length; v++) {
        if (byteLength <= VERSION_SPECS[v].maxBytes) return v;
    }
    throw new Error("Teks terlalu panjang untuk QR Code.");
}

function encodeCodewords(bytes, version) {
    const spec = VERSION_SPECS[version];
    const bits = [];
    const pushBits = (val, len) => {
        for (let i = len - 1; i >= 0; i--) {
            bits.push((val >>> i) & 1);
        }
    };

    pushBits(0b0100, 4);
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);

    const maxDataBits = spec.dataCodewords * 8;
    const termLen = Math.min(4, maxDataBits - bits.length);
    pushBits(0, termLen);
    while (bits.length % 8 !== 0) bits.push(0);

    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
        let byte = 0;
        for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
        data.push(byte);
    }

    const padBytes = [0xec, 0x11];
    let p = 0;
    while (data.length < spec.dataCodewords) {
        data.push(padBytes[p % 2]);
        p++;
    }

    const blockDataLen = spec.dataCodewords / spec.blocks;
    const dataBlocks = [];
    const ecBlocks = [];
    for (let b = 0; b < spec.blocks; b++) {
        const slice = data.slice(b * blockDataLen, (b + 1) * blockDataLen);
        dataBlocks.push(slice);
        ecBlocks.push(rsEncode(slice, spec.ecPerBlock));
    }

    const interleaved = [];
    for (let i = 0; i < blockDataLen; i++) {
        for (let b = 0; b < spec.blocks; b++) interleaved.push(dataBlocks[b][i]);
    }
    for (let i = 0; i < spec.ecPerBlock; i++) {
        for (let b = 0; b < spec.blocks; b++) interleaved.push(ecBlocks[b][i]);
    }

    const stream = [];
    for (const cw of interleaved) {
        for (let i = 7; i >= 0; i--) stream.push((cw >>> i) & 1);
    }
    return stream;
}

function makeBaseMatrix(version) {
    const spec = VERSION_SPECS[version];
    const size = spec.size;
    const grid = Array.from({ length: size }, () => new Uint8Array(size));
    const fixed = Array.from({ length: size }, () => new Uint8Array(size));

    const setMod = (r, c, dark) => {
        if (r < 0 || c < 0 || r >= size || c >= size) return;
        grid[r][c] = dark ? 1 : 0;
        fixed[r][c] = 1;
    };

    const drawFinder = (top, left) => {
        for (let dr = -1; dr <= 7; dr++) {
            for (let dc = -1; dc <= 7; dc++) {
                const r = top + dr;
                const c = left + dc;
                if (r < 0 || c < 0 || r >= size || c >= size) continue;
                const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
                const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
                const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
                setMod(r, c, inOuter && (isBorder || isCenter));
            }
        }
    };

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    for (let i = 8; i < size - 8; i++) {
        setMod(6, i, i % 2 === 0);
        setMod(i, 6, i % 2 === 0);
    }

    const pos = spec.align;
    for (const r of pos) {
        for (const c of pos) {
            if (fixed[r][c]) continue;
            for (let dr = -2; dr <= 2; dr++) {
                for (let dc = -2; dc <= 2; dc++) {
                    const dist = Math.max(Math.abs(dr), Math.abs(dc));
                    setMod(r + dr, c + dc, dist === 2 || dist === 0);
                }
            }
        }
    }

    for (let i = 0; i <= 8; i++) {
        if (!fixed[8][i]) fixed[8][i] = 1;
        if (!fixed[i][8]) fixed[i][8] = 1;
    }
    for (let i = size - 8; i < size; i++) {
        fixed[8][i] = 1;
        fixed[i][8] = 1;
    }
    setMod(size - 8, 8, true);

    return { grid, fixed, size };
}

function formatBitsForMask(mask) {
    const data = mask & 0x7;
    let rem = data << 10;
    const poly = 0x537;
    for (let i = 14; i >= 10; i--) {
        if ((rem >>> i) & 1) rem ^= poly << (i - 10);
    }
    return ((data << 10) | rem) ^ 0x5412;
}

function applyFormat(grid, size, mask) {
    const bits = formatBitsForMask(mask);
    const bit = (idx) => (bits >>> idx) & 1;

    const coords1 = [
        [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
        [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
    ];
    for (let i = 0; i < 15; i++) {
        const [r, c] = coords1[i];
        grid[r][c] = bit(14 - i);
    }

    for (let i = 0; i < 7; i++) {
        grid[size - 1 - i][8] = bit(14 - i);
    }
    for (let i = 0; i < 8; i++) {
        grid[8][size - 8 + i] = bit(7 - i);
    }
}

function maskPredicate(mask, r, c) {
    if (mask === 0) return (r + c) % 2 === 0;
    if (mask === 1) return r % 2 === 0;
    if (mask === 2) return c % 3 === 0;
    if (mask === 3) return (r + c) % 3 === 0;
    if (mask === 4) return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    if (mask === 5) return ((r * c) % 2) + ((r * c) % 3) === 0;
    if (mask === 6) return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
}

function penaltyScore(grid, size) {
    let score = 0;
    for (let r = 0; r < size; r++) {
        let run = 1;
        for (let c = 1; c < size; c++) {
            if (grid[r][c] === grid[r][c - 1]) {
                run++;
                if (run === 5) score += 3;
                else if (run > 5) score += 1;
            } else {
                run = 1;
            }
        }
    }
    for (let c = 0; c < size; c++) {
        let run = 1;
        for (let r = 1; r < size; r++) {
            if (grid[r][c] === grid[r - 1][c]) {
                run++;
                if (run === 5) score += 3;
                else if (run > 5) score += 1;
            } else {
                run = 1;
            }
        }
    }
    for (let r = 0; r < size - 1; r++) {
        for (let c = 0; c < size - 1; c++) {
            const v = grid[r][c];
            if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
                score += 3;
            }
        }
    }
    let dark = 0;
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) dark += grid[r][c];
    }
    const pct = (dark * 100) / (size * size);
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return score;
}

export function generateQrMatrix(text) {
    const bytes = new globalThis.TextEncoder().encode(String(text || ""));
    const version = pickVersion(bytes.length);
    const bitStream = encodeCodewords(bytes, version);
    const { grid: base, fixed, size } = makeBaseMatrix(version);

    let bitIdx = 0;
    let upward = true;
    for (let col = size - 1; col >= 1; col -= 2) {
        if (col === 6) col--;
        for (let step = 0; step < size; step++) {
            const row = upward ? size - 1 - step : step;
            for (let dx = 0; dx < 2; dx++) {
                const c = col - dx;
                if (!fixed[row][c]) {
                    base[row][c] = bitIdx < bitStream.length ? bitStream[bitIdx] : 0;
                    bitIdx++;
                }
            }
        }
        upward = !upward;
    }

    let bestGrid = null;
    let bestScore = Infinity;
    for (let mask = 0; mask < 8; mask++) {
        const candidate = base.map((row) => Uint8Array.from(row));
        for (let r = 0; r < size; r++) {
            for (let c = 0; c < size; c++) {
                if (!fixed[r][c] && maskPredicate(mask, r, c)) {
                    candidate[r][c] ^= 1;
                }
            }
        }
        applyFormat(candidate, size, mask);
        const sc = penaltyScore(candidate, size);
        if (sc < bestScore) {
            bestScore = sc;
            bestGrid = candidate;
        }
    }

    return { size, version, matrix: bestGrid };
}

export function renderQrSvg(text, quietZone = 3) {
    const { size, matrix } = generateQrMatrix(text);
    const total = size + quietZone * 2;
    const parts = [];
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            if (matrix[r][c]) {
                parts.push(`M${c + quietZone},${r + quietZone}h1v1h-1z`);
            }
        }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" role="img" aria-label="QR Code Meteor Drop" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${parts.join("")}" fill="#05070c"/></svg>`;
}

import { matchCommands } from "../core/command-palette.js";

const INTENT_RULES = [
    { re: /\b(merge|split|gabung|pisah)\s*pdf\b|\bpdf\s*(merge|split|studio)\b/i, href: "/doc?tab=pdf", title: "Meteor Doc: PDF Studio", badge: "Instant Tool" },
    { re: /\b(compress|kompres)\b.*\b(pdf|foto|kb|mb|200|500)\b|\btarget\s*kb\b/i, href: "/doc?tab=compress", title: "Meteor Doc: Compress to Target KB", badge: "Instant Tool" },
    { re: /\b(watermark|ktp|pinjol)\b/i, href: "/doc?tab=ktp", title: "Meteor Doc: Watermark KTP", badge: "Instant Tool" },
    { re: /\b(e-?sign|tanda\s*tangan|ttd)\b/i, href: "/doc?tab=sign", title: "Meteor Doc: e-Sign PDF", badge: "Instant Tool" },
    { re: /\b(pas\s*foto|pasfoto|3x4|4x6|2x3)\b/i, href: "/doc?tab=pasfoto", title: "Meteor Doc: Pas Foto & Print Sheet", badge: "Instant Tool" },
    { re: /\b(scan|fotokopi|shadow|bayangan|luruskan)\b/i, href: "/scan", title: "Meteor Scan: Fotokopian & Shadow Removal", badge: "Instant Tool" },
    { re: /\b(stitch|jahit|sensor|redact|bukti\s*chat)\b/i, href: "/scan?tab=stitch", title: "Meteor Scan: Stitch & Permanent Redact", badge: "Instant Tool" },
    { re: /\b(airdrop|kirim\s*file|transfer\s*file|meteor\s*drop)\b/i, href: "/drop", title: "Meteor Drop: P2P File Transfer", badge: "Instant Tool" },
    { re: /\b(video\s*call|meteor\s*meet|rapat\s*online|teleconference)\b/i, href: "/meet", title: "Meteor Meet: P2P Video Room", badge: "Instant Tool" },
    { re: /\b(tablesync|table\s*sync|sinkronisasi\s*layar|proyektor\s*qr|laser\s*pointer)\b/i, href: "/tablesync", title: "Meteor TableSync: QR Live Sync", badge: "Instant Tool" },
    { re: /\b(meteor\s*control|webcam\s*hp|hp\s*jadi\s*webcam|mic\s*hp|remote\s*mouse|trackpad\s*hp)\b/i, href: "/control", title: "Meteor Control: Phone Cam, Mic & HID", badge: "Instant Tool" },
    { re: /\b(meteor\s*agent|coding\s*agent|ai\s*agent|buka\s*agent|edit\s*folder|buka\s*ide)\b/i, href: "/agent", title: "Meteor Agent: AI Coding Workspace", badge: "Instant Agent" },
    { re: /\b(sudoku|main\s*sudoku|puzzle\s*sudoku|meteor\s*sudoku)\b/i, href: "/sudoku", title: "Meteor Sudoku: Daily & Logical Coach", badge: "Instant Puzzle" },
    { re: /\b(think\s*hub|latihan\s*kognitif|latihan\s*berpikir\s*kritis)\b/i, href: "/think", title: "Meteor Think: Cognitive Recovery Hub", badge: "Think Hub" },
    { re: /\b(think\s*literacy|latihan\s*literasi\s*pisa|pisa\s*level\s*5)\b/i, href: "/literacy", title: "Think Literacy: PISA Level 5", badge: "Think Arena" },
    { re: /\b(radar\s*(konsensus|ilusi|ai\s*slop)|ilusi\s*konsensus\s*radar)\b/i, href: "/radar", title: "Slop & Consensus Radar", badge: "Think Arena" },
    { re: /\b(lab\s*exoskeleton|exoskeleton\s*(think|audit)|audit\s*draf\s*otomatis)\b/i, href: "/exoskeleton", title: "AI Exoskeleton Lab", badge: "Think Arena" }
];

const THINK_UNPREFIXED_SKIP = new Set([
    "nav-think",
    "think-daily",
    "think-literacy",
    "think-radar",
    "think-exo",
    "literacy",
    "radar",
    "exoskeleton"
]);

export function matchToolIntent(query) {
    const q = String(query || "").trim();
    if (q.length < 2) return null;
    for (const rule of INTENT_RULES) {
        if (rule.re.test(q)) {
            return { title: rule.title, href: rule.href, badge: rule.badge };
        }
    }
    const lower = q.toLowerCase();
    const hits = matchCommands(lower, 3);
    if (hits.length > 0 && q.split(/\s+/).length <= 4) {
        const top = hits[0];
        if (THINK_UNPREFIXED_SKIP.has(top.id)) return null;
        const titleMatch = top.title.toLowerCase().includes(lower) || top.keywords.some((k) => k.toLowerCase() === lower);
        if (titleMatch) {
            return { title: top.title, href: top.href, badge: top.badge };
        }
    }
    return null;
}

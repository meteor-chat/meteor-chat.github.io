export const HUBS = Object.freeze({
    tools: { id: "tools", title: "Tools", href: "/tools", tagline: "Get real work done, 100% in your browser." },
    learn: { id: "learn", title: "Learn", href: "/learn", tagline: "Interactive STEM and algorithm playgrounds." },
    explore: { id: "explore", title: "Explore", href: "/explore", tagline: "3D worlds, simulations, and benchmarks to play with." },
    think: { id: "think", title: "Think", href: "/think", tagline: "Critical literacy, anti-slop forensics, and metacognition drills." }
});

export const CATALOG = Object.freeze([
    {
        id: "doc",
        title: "Meteor Doc",
        href: "/doc",
        hub: "tools",
        section: "Documents",
        badge: "PDF • KTP • e-Sign",
        summary: "Merge and split PDF, compress to a target KB, watermark an ID card, e-sign, and build passport photos.",
        keywords: ["pdf", "merge", "compress", "watermark", "ktp", "esign", "pas foto"]
    },
    {
        id: "scan",
        title: "Meteor Scan & Sensor",
        href: "/scan",
        hub: "tools",
        section: "Documents",
        badge: "Scan • Redact",
        summary: "Straighten a skewed document photo, remove shadows, stitch screenshots, and permanently censor sensitive areas.",
        keywords: ["scan", "fotokopi", "shadow", "stitch", "redact", "sensor", "bukti chat"]
    },
    {
        id: "drop",
        title: "Meteor Drop",
        href: "/drop",
        hub: "tools",
        section: "Share",
        badge: "AirDrop P2P",
        summary: "Send multi-GB files and clipboard across devices with no login and no server upload.",
        keywords: ["drop", "airdrop", "transfer", "file", "p2p", "share"]
    },
    {
        id: "meet",
        title: "Meteor Meet",
        href: "/meet",
        hub: "tools",
        section: "Share",
        badge: "Video P2P",
        summary: "Instant video and audio rooms with screen share and AI meeting summaries, no login required.",
        keywords: ["meet", "video call", "rapat", "screen share", "meeting"]
    },
    {
        id: "reader",
        title: "Web to Markdown",
        href: "/reader",
        hub: "tools",
        section: "Share",
        badge: "Reader Mode",
        summary: "Turn any article into clean Markdown with a live split-pane preview and AI summaries.",
        keywords: ["reader", "markdown", "article", "obsidian", "extract"]
    },
    {
        id: "plot",
        title: "Plot Studio",
        href: "/plot",
        hub: "tools",
        section: "Data",
        badge: "Charts",
        summary: "Build word clouds, bar, line, and pie charts from your own data.",
        keywords: ["plot", "chart", "word cloud", "bar", "line", "pie", "visualization"]
    },
    {
        id: "tablesync",
        title: "Meteor TableSync",
        href: "/tablesync",
        hub: "tools",
        section: "Share",
        badge: "QR • Live Sync",
        summary: "1 QR, all screens at the table sync live P2P for PDFs, laser pointers, and shared ink with no login.",
        keywords: ["tablesync", "qr", "sync", "proyektor", "laser", "presentasi", "kolaborasi"]
    },
    {
        id: "control",
        title: "Meteor Control",
        href: "/control",
        hub: "tools",
        section: "Share",
        badge: "Cam • Mic • HID",
        summary: "Turn your phone into an HD webcam, microphone, teleprompter, trackpad, keyboard, and full laptop remote.",
        keywords: ["control", "webcam", "mic", "trackpad", "keyboard", "remote", "hp jadi webcam"]
    },
    {
        id: "dl",
        title: "Meteor Downloader",
        href: "/dl",
        hub: "tools",
        section: "Media",
        badge: "Video • Audio",
        summary: "Download YouTube and web videos as MP4 or MP3 directly in your browser without a terminal.",
        keywords: ["download", "youtube", "ytdlp", "video", "mp4", "mp3", "audio", "media"]
    },
    {
        id: "record",
        title: "Meteor Record",
        href: "/record",
        hub: "tools",
        section: "Media",
        badge: "Screen • Cam",
        summary: "Record screen, webcam bubble, and system audio locally in your browser with trim and MP4 or WebM export.",
        keywords: ["record", "screen recorder", "rekam layar", "webcam", "video", "mp4", "webm", "capture"]
    },
    {
        id: "studio",
        title: "Meteor Studio",
        href: "/studio",
        hub: "tools",
        section: "Media",
        badge: "AI BG • Erase • 100x",
        summary: "Remove backgrounds in full resolution, erase objects, convert iPhone HEIC, and strip EXIF across 100 photos locally.",
        keywords: ["studio", "remove bg", "hapus latar", "hapus background", "magic erase", "hapus objek", "heic", "batch", "exif", "foto produk"]
    },
    {
        id: "agent",
        title: "Meteor Agent",
        href: "/agent",
        hub: "tools",
        section: "Workspace",
        badge: "AI Agent • Diff",
        summary: "Inspect local folders, edit multi-file projects with Fast Composer tool calls, review line diffs, and undo turns with checkpoints.",
        keywords: ["agent", "coding agent", "ai agent", "composer", "workspace", "diff", "patch", "terminal", "ide"]
    },
    {
        id: "math",
        title: "Math Lab",
        href: "/math",
        hub: "learn",
        section: "Core",
        badge: "42 Calculators",
        summary: "Forty-two interactive STEM calculators and 3D simulations across algebra, calculus, and probability.",
        keywords: ["math", "calculator", "calculus", "bayes", "integral", "matrix"]
    },
    {
        id: "dsa",
        title: "Data Structures & Algorithms",
        href: "/dsa",
        hub: "learn",
        section: "Core",
        badge: "DS • Sort • Search",
        summary: "Visualize stacks and queues, six sorting algorithms, and BFS, DFS, and Dijkstra pathfinding.",
        keywords: ["dsa", "stack", "queue", "sort", "search", "bfs", "dfs", "dijkstra"]
    },
    {
        id: "linear",
        title: "Linear Regression",
        href: "/linear",
        hub: "learn",
        section: "Machine Learning",
        badge: "ML Lab",
        summary: "Explore least squares, gradient descent, and R squared on an interactive 60 FPS canvas.",
        keywords: ["linear regression", "ols", "least squares", "gradient descent", "machine learning"]
    },
    {
        id: "logistic",
        title: "Logistic Regression",
        href: "/logistic",
        hub: "learn",
        section: "Machine Learning",
        badge: "ML Lab",
        summary: "Binary classification with the sigmoid field, BCE loss curve, decision boundary, and confusion matrix.",
        keywords: ["logistic regression", "sigmoid", "classification", "bce", "machine learning"]
    },
    {
        id: "cipher",
        title: "Caesar Cipher",
        href: "/cipher",
        hub: "learn",
        section: "More Math",
        badge: "Cryptography",
        summary: "An interactive cipher wheel with brute-force rotor and verified modular arithmetic.",
        keywords: ["cipher", "caesar", "cryptography", "modular", "encryption"]
    },
    {
        id: "patterns",
        title: "Number Patterns",
        href: "/patterns",
        hub: "learn",
        section: "More Math",
        badge: "100-Grid",
        summary: "Highlight primes, Fibonacci, multiples, and squares across an interactive 1 to 100 grid.",
        keywords: ["patterns", "prime", "fibonacci", "multiples", "number grid"]
    },
    {
        id: "centrality",
        title: "Betweenness Centrality",
        href: "/centrality",
        hub: "learn",
        section: "More Math",
        badge: "Graph Theory",
        summary: "Find information gatekeepers in a social graph with a Brandes centrality heat map.",
        keywords: ["centrality", "graph", "network", "gatekeeper", "brandes"]
    },
    {
        id: "lcg",
        title: "Linear Congruential Generator",
        href: "/lcg",
        hub: "learn",
        section: "More Math",
        badge: "PRNG",
        summary: "Visualize a classic pseudo-random generator, the Hull-Dobell theorem, and its modular cycle.",
        keywords: ["lcg", "prng", "random", "hull-dobell", "modular"]
    },
    {
        id: "voxel",
        title: "Voxel World",
        href: "/voxel",
        hub: "explore",
        section: "3D Worlds",
        badge: "WebGL 2.0",
        summary: "A procedural voxel world engine with greedy meshing, flood-fill lighting, caves, and water.",
        keywords: ["voxel", "minecraft", "webgl", "world", "procedural"]
    },
    {
        id: "gta",
        title: "Los Santos 3D",
        href: "/gta",
        hub: "explore",
        section: "3D Worlds",
        badge: "Three.js + Jolt",
        summary: "An open-world driving sandbox with four-wheel physics, wet-road drift, and on-foot movement.",
        keywords: ["gta", "los santos", "driving", "open world", "three.js", "jolt"]
    },
    {
        id: "solar",
        title: "Solar System 3D",
        href: "/solar-system",
        hub: "explore",
        section: "3D Worlds",
        badge: "Kepler 3D",
        summary: "An interactive solar system with an analytic Kepler solver, asteroid belt, and free camera.",
        keywords: ["solar system", "planet", "kepler", "space", "orbit"]
    },
    {
        id: "boids",
        title: "Boids Simulation",
        href: "/boids",
        hub: "explore",
        section: "Simulations",
        badge: "Swarm",
        summary: "Emergent flocking from three Reynolds rules running at 60 FPS.",
        keywords: ["boids", "flocking", "swarm", "emergence", "reynolds"]
    },
    {
        id: "crowd",
        title: "Obstacle Paradox",
        href: "/crowd",
        hub: "explore",
        section: "Simulations",
        badge: "Crowd Dynamics",
        summary: "A Social Force crowd model showing the faster-is-slower effect and how a pillar speeds evacuation.",
        keywords: ["crowd", "obstacle", "social force", "evacuation", "deadlock"]
    },
    {
        id: "multiwindow",
        title: "Multiple Window 3D",
        href: "/multiwindow",
        hub: "explore",
        section: "Simulations",
        badge: "Cross-Window",
        summary: "A 3D universe synced across browser windows with real-time desktop coordinates.",
        keywords: ["multiwindow", "cross window", "3d", "broadcast", "multi screen"]
    },
    {
        id: "ai",
        title: "AI Benchmarks",
        href: "/ai",
        hub: "explore",
        section: "Simulations",
        badge: "Leaderboard",
        summary: "Browse the Artificial Analysis intelligence index and compare frontier model scores.",
        keywords: ["ai", "benchmark", "leaderboard", "model", "intelligence index"]
    },
    {
        id: "literacy",
        title: "Think Literacy",
        href: "/literacy",
        hub: "think",
        section: "Critical Reading & Verification",
        badge: "PISA L5 • Deep Read",
        summary: "Train long-form comprehension and separate verified facts, opinions, and weak claims without instant summaries.",
        keywords: ["think literacy", "pisa level 5", "fakta vs opini", "bacaan panjang", "literasi kritis"]
    },
    {
        id: "radar",
        title: "Slop & Consensus Radar",
        href: "/radar",
        hub: "think",
        section: "Critical Reading & Verification",
        badge: "Anti-Slop • Forensics",
        summary: "Spot synthetic comment swarms, primitive emotion hooks, and missing denominators across realistic feeds and valid controls.",
        keywords: ["radar konsensus", "ilusi konsensus", "ai slop", "komentar bot", "audit konten"]
    },
    {
        id: "exoskeleton",
        title: "AI Exoskeleton Lab",
        href: "/exoskeleton",
        hub: "think",
        section: "Metacognition & Logic",
        badge: "Think-First • Audit",
        summary: "Lock in your own hypothesis before inspecting confident automated drafts, catch hidden flaws, and calibrate confidence.",
        keywords: ["exoskeleton", "audit jawaban", "metakognisi", "think first", "kalibrasi"]
    },
    {
        id: "sudoku",
        title: "Meteor Sudoku",
        href: "/sudoku",
        hub: "think",
        section: "Metacognition & Logic",
        badge: "Daily • Coach",
        summary: "Daily Sudoku with 7 difficulty tiers, an 11-technique logical coach, and unique-solution custom board import.",
        keywords: ["sudoku", "puzzle", "logika", "daily", "coach", "angka", "asah otak", "teka-teki"]
    },
    {
        id: "ladder",
        title: "7 Anak Tangga Keyakinan",
        href: "/ladder",
        hub: "think",
        section: "Metacognition & Logic",
        badge: "Logic • Framework",
        summary: "Explore the seven rungs of mathematical certainty from definitions and axioms through lemmas, theorems, and corollaries.",
        keywords: ["ladder", "tangga", "keyakinan", "definisi", "aksioma", "proposisi", "konjektur", "lema", "teorema", "korolari", "principia"]
    }
]);

export function hubOf(id) {
    return CATALOG.find((item) => item.id === id) || null;
}

export function featuresByHub(hubId) {
    return CATALOG.filter((item) => item.hub === hubId);
}

export function sectionsOf(hubId) {
    const sections = [];
    for (const item of featuresByHub(hubId)) {
        let group = sections.find((s) => s.title === item.section);
        if (!group) {
            group = { title: item.section, items: [] };
            sections.push(group);
        }
        group.items.push(item);
    }
    return sections;
}

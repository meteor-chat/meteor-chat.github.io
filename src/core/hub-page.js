import { renderHub } from "./hub-render.js";
import { setupCommandPalette } from "./command-palette.js";
import { mountMeteorShell } from "./meteor-shell.js";

const PAGE_HUB = document.body?.dataset?.hub;

if (PAGE_HUB === "tools") {
    mountMeteorShell(document, {
        activeNav: "tools",
        subLinks: [
            { label: "All Tools", href: "#tools-catalog", active: true },
            { label: "PDF Studio", href: "/doc" },
            { label: "Scanner", href: "/scan" },
            { label: "File Drop", href: "/drop" },
            { label: "Video Meet", href: "/meet" },
            { label: "Reader", href: "/reader" },
            { label: "Charts", href: "/plot" },
            { label: "TableSync", href: "/tablesync" },
            { label: "Control", href: "/control" },
            { label: "Record", href: "/record" },
            { label: "Studio", href: "/studio" }
        ]
    });
}

if (PAGE_HUB) {
    renderHub(document, PAGE_HUB);
}
if (PAGE_HUB !== "tools") {
    setupCommandPalette(document);
}

import { parseFormulaUrl, getFormulaUrl } from "../math/math-routes.js";

const p = window.location.pathname.replace(/\/+$/, "");
const route = parseFormulaUrl(p);
if (route) {
    window.location.replace(getFormulaUrl(route.id));
} else if (p.startsWith("/math")) {
    window.location.replace("/math");
} else if (p === "/centrality") {
    window.location.replace("/centrality.html");
} else if (p === "/patterns") {
    window.location.replace("/patterns.html");
} else if (p === "/boids") {
    window.location.replace("/boids.html");
} else if (p === "/cipher") {
    window.location.replace("/cipher.html");
} else if (p === "/lcg") {
    window.location.replace("/lcg.html");
} else if (p === "/lab") {
    window.location.replace("/lab.html");
} else if (p === "/dsa") {
    window.location.replace("/dsa.html");
} else if (p === "/ai") {
    window.location.replace("/ai.html");
} else if (p === "/plot") {
    window.location.replace("/plot.html");
} else if (p === "/plot/wordcloud") {
    window.location.replace("/plot/wordcloud.html");
} else if (p === "/plot/bar") {
    window.location.replace("/plot/bar.html");
} else if (p === "/plot/line") {
    window.location.replace("/plot/line.html");
} else if (p === "/plot/pie") {
    window.location.replace("/plot/pie.html");
} else if (p === "/solar-system" || p === "/lab/solar-system") {
    window.location.replace("/solar-system.html");
} else if (p === "/voxel" || p === "/lab/voxel") {
    window.location.replace("/voxel.html");
} else if (p === "/gta" || p === "/lab/gta" || p === "/los-santos") {
    window.location.replace("/gta.html");
} else if (p === "/crowd" || p === "/lab/crowd" || p === "/obstacle-paradox") {
    window.location.replace("/crowd.html");
} else if (p === "/multiwindow" || p === "/lab/multiwindow" || p === "/multiple-window") {
    window.location.replace("/multiwindow.html");
} else if (p === "/meet" || p === "/lab/meet") {
    window.location.replace("/meet.html" + window.location.search);
} else if (p.startsWith("/meet/")) {
    const code = p.slice(6).replace(/[^a-zA-Z0-9-]/g, "");
    window.location.replace(code ? `/meet.html?room=${encodeURIComponent(code)}` : "/meet.html");
} else if (p === "/tools") {
    window.location.replace("/tools.html");
} else if (p === "/learn") {
    window.location.replace("/learn.html");
} else if (p === "/pro") {
    window.location.replace("/pro.html" + window.location.search);
} else if (p === "/dl" || p === "/lab/dl") {
    window.location.replace("/dl.html" + window.location.search);
} else if (p === "/explore") {
    window.location.replace("/explore.html");
} else if (p === "/scan" || p === "/lab/scan") {
    window.location.replace("/scan.html");
} else if (p === "/doc" || p === "/lab/doc") {
    window.location.replace("/doc.html");
} else if (p === "/drop" || p === "/lab/drop") {
    window.location.replace("/drop.html" + window.location.search);
} else if (p.startsWith("/drop/")) {
    const code = p.slice(6).replace(/[^a-zA-Z0-9-]/g, "");
    window.location.replace(code ? `/drop.html?room=${encodeURIComponent(code)}` : "/drop.html");
} else {
    window.location.replace("/");
}

import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { getFormulaUrl, CATEGORY_SLUGS } from "../src/math/math-routes.js";
import { FORMULA_NAMES } from "../src/math/math-formula-names.js";
import { SCIENTISTS } from "../src/math/math-scientists.js";
import { getPmGuideHtml } from "../src/math/calculators/math-calc-pm-guide.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const mathHtml = readFileSync(join(root, "math.html"), "utf8");
const fullMathCss = readFileSync(join(root, "styles", "math.css"), "utf8").replace(/\r?\n+/g, " ").trim();
const MATH_THEME_STYLE = /(<style id="math-theme-css">)[\s\S]*?(<\/style>)/;

mkdirSync(join(root, "math"), { recursive: true });
writeFileSync(join(root, "math", "index.html"), mathHtml);

const staleDirs = [
    "math/14", "math/21", "math/22",
    "math/pt/10", "math/pt/11", "math/pt/12", "math/pt/13",
    "math/cal/15", "math/cal/16", "math/cal/17", "math/cal/18",
    "math/dm/19", "math/vm/20", "math/g/23", "math/g/24", "math/pm/25", "math/pm/26", "math/pm/27", "math/pm/28", "math/pm/29", "math/pm/30", "math/pm/31", "math/pm/32", "math/pm/33", "math/pm/34", "math/pm/35", "math/pm/36"
];
for (const dir of staleDirs) {
    const full = join(root, dir);
    if (existsSync(full)) rmSync(full, { recursive: true, force: true });
}

let catCount = 0;
for (const [category, slug] of Object.entries(CATEGORY_SLUGS)) {
    if (!slug) continue;
    const outDir = join(root, "math", slug);
    mkdirSync(outDir, { recursive: true });

    let html = mathHtml.replace(/<title>[\s\S]*?<\/title>/, `<title>${category} - Meteor</title>`);
    const oldBtn = `<button type="button" class="math-filter-btn" data-filter="${category}" aria-pressed="false">`;
    const newBtn = `<button type="button" class="math-filter-btn active" data-filter="${category}" aria-pressed="true">`;
    html = html.replace(oldBtn, newBtn);
    html = html.replace('<button type="button" class="math-filter-btn active" data-filter="" aria-pressed="true">', '<button type="button" class="math-filter-btn" data-filter="" aria-pressed="false">');

    html = html.replace(/<button\b([^>]*\bdata-category="([^"]+)"[^>]*)>/g, (match, attrs, cat) => {
        if (cat !== category) {
            return `<button${attrs.replace('class="math-card active"', 'class="math-card active math-hidden"')}>`;
        }
        return match;
    });
    html = html.replace(/class="math-card disabled"/g, 'class="math-card disabled math-hidden"');

    writeFileSync(join(outDir, "index.html"), html);
    catCount++;

    if (slug === "bm") {
        const mdDir = join(root, "math", "md");
        mkdirSync(mdDir, { recursive: true });
        writeFileSync(join(mdDir, "index.html"), html);
        catCount++;
    }
}

function buildScientistsHtml(titleText) {
    let html = mathHtml.replace(/<title>[\s\S]*?<\/title>/, `<title>${titleText} - Meteor</title>`);
    html = html.replace(
        'id="math-mode-tab-subjects" class="math-mode-tab active" role="tab" aria-selected="true" aria-controls="math-subjects-panel" tabindex="0"',
        'id="math-mode-tab-subjects" class="math-mode-tab" role="tab" aria-selected="false" aria-controls="math-subjects-panel" tabindex="-1"'
    );
    html = html.replace(
        'id="math-mode-tab-scientists" class="math-mode-tab" role="tab" aria-selected="false" aria-controls="math-scientists-panel" tabindex="-1"',
        'id="math-mode-tab-scientists" class="math-mode-tab active" role="tab" aria-selected="true" aria-controls="math-scientists-panel" tabindex="0"'
    );
    html = html.replace(
        'id="math-subjects-panel" class="math-mode-panel"',
        'id="math-subjects-panel" class="math-mode-panel hidden"'
    );
    html = html.replace(
        'id="math-scientists-panel" class="math-mode-panel hidden"',
        'id="math-scientists-panel" class="math-mode-panel"'
    );
    html = html.replace(/Menampilkan \d+ rumus/, `Menampilkan ${SCIENTISTS.length} ilmuwan`);
    return html;
}

let sciCount = 0;
const sciRootDir = join(root, "math", "scientists");
mkdirSync(sciRootDir, { recursive: true });
const validSlugs = new Set(SCIENTISTS.map((s) => s.slug));
for (const entry of readdirSync(sciRootDir, { withFileTypes: true })) {
    if (entry.isDirectory() && !validSlugs.has(entry.name)) {
        rmSync(join(sciRootDir, entry.name), { recursive: true, force: true });
    }
}
writeFileSync(join(sciRootDir, "index.html"), buildScientistsHtml("Ilmuwan"));
sciCount++;

for (const scientist of SCIENTISTS) {
    const outDir = join(sciRootDir, scientist.slug);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, "index.html"), buildScientistsHtml(scientist.name));
    sciCount++;
}

let count = 0;
for (let id = 1; id < FORMULA_NAMES.length; id++) {
    const url = getFormulaUrl(id);
    const relDir = url.replace(/^\/+/, "");
    const outDir = join(root, relDir);
    mkdirSync(outDir, { recursive: true });

    const name = FORMULA_NAMES[id] || "Math";
    let html = mathHtml.replace(/<title>[\s\S]*?<\/title>/, `<title>${name} - Meteor</title>`);
    if (MATH_THEME_STYLE.test(html)) {
        html = html.replace(MATH_THEME_STYLE, (_match, open, close) => open + fullMathCss + close);
    }
    if (id === 23 || id === 24) {
        html = html.replace('<link rel="prefetch" href="./styles/cube.css" as="style">', '<link rel="stylesheet" href="./styles/cube.css">');
    }
    html = html.replace('<canvas id="math-aurora-bg" class="math-aurora-bg" aria-hidden="true"></canvas>', '<canvas id="math-aurora-bg" class="math-aurora-bg hidden" aria-hidden="true"></canvas>');
    html = html.replace('<div id="math-menu-view">', '<div id="math-menu-view" class="hidden">');
    html = html.replace('<div id="math-calc-view" class="hidden"><template id="math-calc-templates">', '<div id="math-calc-view">');
    html = html.replace('<div id="math-calc-view" class="hidden">', '<div id="math-calc-view">');
    html = html.replace('</template></div>\r\n</main>', '</div>\r\n</main>');
    html = html.replace('</template></div>\n</main>', '</div>\n</main>');

    const formRegex = new RegExp(`(<div\\s+id="math-calc-form-${id}"[^>]*class="[^"]*)\\bhidden\\b([^"]*")`);
    html = html.replace(formRegex, (_m, before, after) => `${before}${after}`.replace(/\s{2,}/g, " "));

    if ((id >= 25 && id <= 35) || id === 37) {
        const guideHtml = getPmGuideHtml(id);
        html = html.replace(
            `<div id="pm-guide-container-${id}" class="pm-guide-container"></div>`,
            `<div id="pm-guide-container-${id}" class="pm-guide-container" data-rendered="true">${guideHtml}</div>`
        );
    }

    writeFileSync(join(outDir, "index.html"), html);
    count++;
}

console.log(`Generated math/index.html, ${catCount} category routes, ${sciCount} scientist routes, and ${count} formula static routes.`);

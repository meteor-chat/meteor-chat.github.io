import { getScientistBySlug } from "./math-scientists.js";

export const CATEGORY_SLUGS = {
    "Kecerdasan Artifisial": "ai",
    "Teori Peluang": "pt",
    "Matematika Dasar": "bm",
    "Kalkulus": "cal",
    "Matematika Diskrit": "dm",
    "Matriks Vektor": "vm",
    "Bangun Ruang": "g",
    "Manajemen Proyek": "pm",
    "Fisika": "phy",
    "Kimia": "chem"
};

export const SLUG_TO_CATEGORY = {
    ai: "Kecerdasan Artifisial",
    pt: "Teori Peluang",
    bm: "Matematika Dasar",
    md: "Matematika Dasar",
    cal: "Kalkulus",
    dm: "Matematika Diskrit",
    vm: "Matriks Vektor",
    g: "Bangun Ruang",
    pm: "Manajemen Proyek",
    phy: "Fisika",
    chem: "Kimia"
};

export const FORMULA_CATEGORIES = [
    null,
    "Kecerdasan Artifisial",
    "Kecerdasan Artifisial",
    "Kecerdasan Artifisial",
    "Kecerdasan Artifisial",
    "Kecerdasan Artifisial",
    "Kecerdasan Artifisial",
    "Kecerdasan Artifisial",
    "Kecerdasan Artifisial",
    "Kecerdasan Artifisial",
    "Teori Peluang",
    "Teori Peluang",
    "Teori Peluang",
    "Teori Peluang",
    "Matematika Dasar",
    "Kalkulus",
    "Kalkulus",
    "Kalkulus",
    "Kalkulus",
    "Matematika Diskrit",
    "Matriks Vektor",
    "Matematika Dasar",
    "Matematika Dasar",
    "Bangun Ruang",
    "Bangun Ruang",
    "Manajemen Proyek",
    "Manajemen Proyek",
    "Manajemen Proyek",
    "Manajemen Proyek",
    "Manajemen Proyek",
    "Manajemen Proyek",
    "Manajemen Proyek",
    "Manajemen Proyek",
    "Manajemen Proyek",
    "Manajemen Proyek",
    "Manajemen Proyek",
    "Fisika",
    "Manajemen Proyek",
    "Kecerdasan Artifisial",
    "Kecerdasan Artifisial",
    "Kecerdasan Artifisial",
    "Kimia",
    "Matematika Dasar",
    "Kecerdasan Artifisial",
    "Kecerdasan Artifisial"
];

export const FORMULA_URLS = [
    null,
    "/math/ai/1",
    "/math/ai/2",
    "/math/ai/3",
    "/math/ai/4",
    "/math/ai/5",
    "/math/ai/6",
    "/math/ai/7",
    "/math/ai/8",
    "/math/ai/9",
    "/math/pt/1",
    "/math/pt/2",
    "/math/pt/3",
    "/math/pt/4",
    "/math/1",
    "/math/cal/1",
    "/math/cal/2",
    "/math/cal/3",
    "/math/cal/4",
    "/math/dm/1",
    "/math/vm/1",
    "/math/2",
    "/math/3",
    "/math/g/1",
    "/math/g/2",
    "/math/pm/1",
    "/math/pm/2",
    "/math/pm/3",
    "/math/pm/4",
    "/math/pm/5",
    "/math/pm/6",
    "/math/pm/7",
    "/math/pm/8",
    "/math/pm/9",
    "/math/pm/10",
    "/math/pm/11",
    "/math/phy/1",
    "/math/pm/12",
    "/math/ai/10",
    "/math/ai/11",
    "/math/ai/12",
    "/math/chem/1",
    "/math/4",
    "/math/ai/13",
    "/math/ai/14"
];

const URL_TO_ID = {
    "/math/ai/1": 1,
    "/math/ai/2": 2,
    "/math/ai/3": 3,
    "/math/ai/4": 4,
    "/math/ai/5": 5,
    "/math/ai/6": 6,
    "/math/ai/7": 7,
    "/math/ai/8": 8,
    "/math/ai/9": 9,
    "/math/pt/1": 10,
    "/math/pt/2": 11,
    "/math/pt/3": 12,
    "/math/pt/4": 13,
    "/math/1": 14,
    "/math/cal/1": 15,
    "/math/cal/2": 16,
    "/math/cal/3": 17,
    "/math/cal/4": 18,
    "/math/dm/19": 19,
    "/math/vm/20": 20,
    "/math/21": 21,
    "/math/22": 22,
    "/math/g/23": 23,
    "/math/g/24": 24,
    "/math/pm/1": 25,
    "/math/pm/2": 26,
    "/math/pm/3": 27,
    "/math/pm/4": 28,
    "/math/pm/5": 29,
    "/math/pm/6": 30,
    "/math/pm/7": 31,
    "/math/pm/8": 32,
    "/math/pm/9": 33,
    "/math/pm/10": 34,
    "/math/pm/11": 35,
    "/math/pt/10": 10,
    "/math/pt/11": 11,
    "/math/pt/12": 12,
    "/math/pt/13": 13,
    "/math/14": 14,
    "/math/cal/15": 15,
    "/math/cal/16": 16,
    "/math/cal/17": 17,
    "/math/cal/18": 18,
    "/math/pm/25": 25,
    "/math/pm/26": 26,
    "/math/pm/27": 27,
    "/math/pm/28": 28,
    "/math/pm/29": 29,
    "/math/pm/30": 30,
    "/math/pm/31": 31,
    "/math/pm/32": 32,
    "/math/pm/33": 33,
    "/math/pm/34": 34,
    "/math/pm/35": 35,
    "/math/phy/1": 36,
    "/math/phy/36": 36,
    "/math/36": 36,
    "/math/pm/12": 37,
    "/math/pm/37": 37,
    "/math/37": 37,
    "/math/ai/10": 38,
    "/math/ai/38": 38,
    "/math/38": 38,
    "/math/ai/11": 39,
    "/math/ai/39": 39,
    "/math/39": 39,
    "/math/ai/12": 40,
    "/math/ai/40": 40,
    "/math/40": 40,
    "/math/chem/1": 41,
    "/math/chem/41": 41,
    "/math/41": 41,
    "/math/4": 42,
    "/math/bm/4": 42,
    "/math/bm/42": 42,
    "/math/42": 42,
    "/math/ai/13": 43,
    "/math/ai/43": 43,
    "/math/43": 43,
    "/math/ai/14": 44,
    "/math/ai/44": 44,
    "/math/44": 44
};

export function getFormulaUrl(id) {
    const num = Number(id);
    if (!num || num < 1 || num >= FORMULA_URLS.length) return "/math";
    return FORMULA_URLS[num];
}

export function parseFormulaUrl(pathname) {
    if (!pathname) return null;
    const clean = pathname.replace(/\/+$/, "");
    const id = URL_TO_ID[clean];
    if (id) {
        return { id, category: FORMULA_CATEGORIES[id] };
    }
    return null;
}

export function getCategoryUrl(category) {
    const slug = CATEGORY_SLUGS[category];
    return slug ? `/math/${slug}` : "/math";
}

export function parseCategoryUrl(pathname) {
    if (!pathname) return null;
    const clean = pathname.replace(/\/+$/, "");
    const parts = clean.split("/").filter(Boolean);
    if (parts.length === 2 && parts[0] === "math") {
        const cat = SLUG_TO_CATEGORY[parts[1]];
        if (cat) {
            return { category: cat, slug: parts[1] };
        }
    }
    return null;
}

export function getScientistsUrl() {
    return "/math/scientists";
}

export function getScientistUrl(slug) {
    if (!slug) return "/math/scientists";
    const found = getScientistBySlug(slug);
    return found ? `/math/scientists/${found.slug}` : "/math/scientists";
}

export function parseScientistUrl(pathname) {
    if (!pathname) return null;
    const clean = pathname.replace(/\/+$/, "");
    const parts = clean.split("/").filter(Boolean);
    if (parts[0] === "math" && parts[1] === "scientists") {
        if (parts.length === 2) {
            return { view: "scientists", slug: null };
        }
        if (parts.length === 3) {
            const found = getScientistBySlug(parts[2]);
            return { view: "scientists", slug: found ? found.slug : null };
        }
    }
    return null;
}

export function isMathMenuUrl(pathname) {
    if (!pathname) return false;
    const clean = pathname.replace(/\/+$/, "");
    if (clean === "/math" || clean === "/math.html" || clean === "math" || clean === "math.html") return true;
    return parseCategoryUrl(clean) !== null || parseScientistUrl(clean) !== null;
}

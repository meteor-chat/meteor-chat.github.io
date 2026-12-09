import type { Item } from "./types.ts";
import { needsReorder } from "./stock.ts";

export function lowStock(items: Item[]): Item[] {
    return items.filter(needsReorder).sort((a, b) => a.sku.localeCompare(b.sku));
}

export function totalUnits(items: Item[]): number {
    return items.reduce((sum, item) => sum + item.qty, 0);
}

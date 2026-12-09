import type { Item } from "./types.ts";

export function adjust(item: Item, delta: number): Item {
    const qty = item.qty + delta;
    if (qty < 0) {
        throw new RangeError(`stok ${item.sku} tidak boleh negatif`);
    }
    return { ...item, qty };
}

export function needsReorder(item: Item): boolean {
    return item.qty <= item.reorderLevel;
}

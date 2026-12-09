export function formatRupiah(amount) {
    const sign = amount < 0 ? "-" : "";
    const digits = String(Math.abs(Math.round(amount)));
    return `${sign}Rp ${digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

export function sum(values) {
    return values.reduce((total, value) => total + value, 0);
}

export function roundRupiah(value) {
    return Math.round(value);
}

export function assertAmount(value, label = "nominal") {
    if (!Number.isInteger(value) || value < 0) {
        throw new TypeError(`${label} harus bilangan bulat >= 0`);
    }
    return value;
}

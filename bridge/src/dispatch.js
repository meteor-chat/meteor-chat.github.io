export const DEFAULT_RATE = Object.freeze({ capacity: 1500, refillPerSec: 1200 });

export function createRateLimiter(rate = DEFAULT_RATE, now = Date.now) {
    let tokens = rate.capacity;
    let last = now();
    return function allow() {
        const current = now();
        const elapsedSec = Math.max(0, (current - last) / 1000);
        last = current;
        tokens = Math.min(rate.capacity, tokens + elapsedSec * rate.refillPerSec);
        if (tokens < 1) return false;
        tokens -= 1;
        return true;
    };
}

export function createDispatcher(driver, { rate = DEFAULT_RATE, now = Date.now, log = () => {} } = {}) {
    const allow = createRateLimiter(rate, now);

    return async function dispatch(command) {
        if (!allow()) return false;
        try {
            if (command.cmd === "move") driver.moveBy(command.dx, command.dy);
            else if (command.cmd === "scroll") driver.scroll(command.dx, command.dy);
            else if (command.cmd === "click") driver.click(command.button);
            else if (command.cmd === "key") driver.key(command.key);
            else if (command.cmd === "text") driver.text(command.text);
            else if (command.cmd === "media") driver.media(command.action);
            else if (command.cmd === "clipboard") await driver.clipboard(command.text);
            else return false;
            return true;
        } catch (err) {
            log(`perintah ${command.cmd} gagal: ${err?.message || err}`);
            return false;
        }
    };
}

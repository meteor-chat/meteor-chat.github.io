(function () {
    const PREVIEW_SOURCE = "meteor-preview";
    const origin = window.location && typeof window.location.origin === "string" && window.location.origin !== "null"
        ? window.location.origin
        : "";
    let rendered = false;

    const onMessage = (event) => {
        if (rendered) return;
        if (event.source !== window.parent) return;
        if (origin && event.origin !== origin) return;
        const data = event.data;
        if (!data || typeof data !== "object" || data.source !== PREVIEW_SOURCE || data.type !== "render" || typeof data.html !== "string") {
            return;
        }
        rendered = true;
        window.removeEventListener("message", onMessage);
        document.open("text/html", "replace");
        document.write(data.html);
        document.close();
    };

    window.addEventListener("message", onMessage);
    if (window.parent && typeof window.parent.postMessage === "function") {
        window.parent.postMessage({ source: PREVIEW_SOURCE, type: "shell_ready" }, origin || "*");
    }
})();

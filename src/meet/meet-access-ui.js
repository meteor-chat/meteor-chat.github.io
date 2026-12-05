const PIN_RE = /^\d{4,8}$/;

const BADGE = Object.freeze({
    pin: { icon: "ri-lock-line", label: "PIN" },
    approval: { icon: "ri-door-open-line", label: "Persetujuan" }
});

const DEVICE_ICON = Object.freeze({
    mobile: "ri-smartphone-line",
    tablet: "ri-tablet-line",
    desktop: "ri-computer-line"
});

export function describeAccess(access, isHost) {
    if (access === "pin") return "Peserta baru wajib memasukkan PIN sebelum masuk.";
    if (access === "approval") {
        return isHost ? "Peserta baru menunggu sampai Anda izinkan." : "Peserta baru menunggu sampai host mengizinkan.";
    }
    return "Siapa pun yang punya link dapat langsung masuk.";
}

export class MeetAccessUI {
    constructor(doc = document) {
        this.doc = doc;
        this.el = {
            gate: doc.getElementById("meet-gate"),
            gateIcon: doc.getElementById("meet-gate-icon"),
            gateTitle: doc.getElementById("meet-gate-title"),
            gateText: doc.getElementById("meet-gate-text"),
            gateRoom: doc.getElementById("meet-gate-room"),
            gatePinForm: doc.getElementById("meet-gate-pin-form"),
            gatePinInput: doc.getElementById("meet-gate-pin-input"),
            gatePinBtn: doc.getElementById("meet-gate-pin-btn"),
            gateError: doc.getElementById("meet-gate-error"),
            gateCancel: doc.getElementById("meet-gate-cancel-btn"),
            accessBadge: doc.getElementById("meet-access-badge"),
            accessHint: doc.getElementById("meet-access-hint"),
            modeButtons: [...doc.querySelectorAll(".meet-access-mode")],
            pinForm: doc.getElementById("meet-access-pin-form"),
            pinInput: doc.getElementById("meet-access-pin-input"),
            accessStatus: doc.getElementById("meet-access-status"),
            knockPanel: doc.getElementById("meet-knock-panel"),
            knockCount: doc.getElementById("meet-knock-count"),
            knockList: doc.getElementById("meet-knock-list"),
            peopleBadge: doc.getElementById("ctrl-people-badge")
        };
        this.access = "open";
        this.isHost = false;
        this.gateMode = null;
    }

    bind({ onSubmitPin, onCancel, onSetMode, onAdmit, onDeny }) {
        this.el.gatePinForm.addEventListener("submit", (e) => {
            e.preventDefault();
            const pin = this.el.gatePinInput.value.trim();
            if (!PIN_RE.test(pin)) {
                this.showGateError("PIN berisi 4 sampai 8 digit angka.");
                return;
            }
            this.el.gateError.classList.add("hidden");
            this.el.gatePinBtn.disabled = true;
            this.el.gatePinBtn.textContent = "Memeriksa...";
            onSubmitPin?.(pin);
        });
        this.el.gateCancel.addEventListener("click", () => onCancel?.());

        for (const btn of this.el.modeButtons) {
            btn.addEventListener("click", () => {
                if (!this.isHost) return;
                const mode = btn.dataset.mode;
                if (mode === "pin") {
                    this.el.pinForm.classList.remove("hidden");
                    this.el.pinInput.focus();
                    return;
                }
                this.el.pinForm.classList.add("hidden");
                if (mode !== this.access) onSetMode?.(mode);
            });
        }

        this.el.pinForm.addEventListener("submit", (e) => {
            e.preventDefault();
            if (!this.isHost) return;
            const pin = this.el.pinInput.value.trim();
            if (!PIN_RE.test(pin)) {
                this.setAccessStatus("PIN berisi 4 sampai 8 digit angka.", true);
                this.el.pinInput.focus();
                return;
            }
            this.el.pinInput.value = "";
            this.el.pinForm.classList.add("hidden");
            onSetMode?.("pin", pin);
        });

        this.el.knockList.addEventListener("click", (e) => {
            const btn = e.target.closest("button[data-action]");
            if (!btn || !this.isHost) return;
            const id = btn.dataset.id;
            if (btn.dataset.action === "admit") onAdmit?.(id);
            else if (btn.dataset.action === "deny") onDeny?.(id);
        });
    }

    showGate(mode, roomCode = "") {
        this.gateMode = mode;
        const isPin = mode === "pin";
        this.el.gateIcon.textContent = "";
        this.el.gateIcon.classList.toggle("waiting", !isPin);
        const icon = this.doc.createElement("i");
        icon.className = isPin ? "ri-lock-line" : "ri-loader-4-line";
        this.el.gateIcon.appendChild(icon);
        this.el.gateTitle.textContent = isPin ? "Ruang ini dikunci PIN" : "Menunggu izin host";
        this.el.gateText.textContent = isPin
            ? "Masukkan PIN yang diberikan host untuk bergabung."
            : "Host sudah diberi tahu. Anda otomatis masuk begitu diizinkan.";
        this.el.gateRoom.textContent = roomCode || "---";
        this.el.gatePinForm.classList.toggle("hidden", !isPin);
        this.el.gateError.classList.add("hidden");
        this.el.gateError.textContent = "";
        this.resetGateButton();
        this.el.gate.classList.remove("hidden");
        if (isPin) {
            this.el.gatePinInput.value = "";
            this.el.gatePinInput.focus();
        } else {
            this.el.gateCancel.focus();
        }
    }

    showGateError(text) {
        this.el.gateError.textContent = text;
        this.el.gateError.classList.remove("hidden");
        this.resetGateButton();
        this.el.gatePinInput.value = "";
        this.el.gatePinInput.focus();
    }

    resetGateButton() {
        this.el.gatePinBtn.disabled = false;
        this.el.gatePinBtn.textContent = "Masuk";
    }

    hideGate() {
        this.gateMode = null;
        this.el.gate.classList.add("hidden");
        this.el.gateError.classList.add("hidden");
        this.el.gateError.textContent = "";
        this.el.gatePinInput.value = "";
        this.resetGateButton();
    }

    isGateOpen() {
        return this.gateMode !== null;
    }

    setAccess({ access = "open", isHost = false, hostName = "" } = {}) {
        this.access = access;
        this.isHost = isHost;

        const badgeInfo = BADGE[access];
        this.el.accessBadge.textContent = "";
        if (badgeInfo) {
            const icon = this.doc.createElement("i");
            icon.className = badgeInfo.icon;
            icon.setAttribute("aria-hidden", "true");
            this.el.accessBadge.append(icon, ` ${badgeInfo.label}`);
            this.el.accessBadge.title = describeAccess(access, isHost);
            this.el.accessBadge.classList.remove("hidden");
        } else {
            this.el.accessBadge.classList.add("hidden");
        }

        for (const btn of this.el.modeButtons) {
            const active = btn.dataset.mode === access;
            btn.classList.toggle("active", active);
            btn.setAttribute("aria-pressed", String(active));
            btn.disabled = !isHost;
        }
        if (!isHost) {
            this.el.pinForm.classList.add("hidden");
            this.el.pinInput.value = "";
        }
        this.el.accessHint.textContent = isHost
            ? "Anda host ruang ini."
            : hostName ? `Diatur oleh host: ${hostName}` : "Diatur oleh host.";
        this.setAccessStatus(describeAccess(access, isHost), false);
    }

    setAccessStatus(text, isError = false) {
        this.el.accessStatus.textContent = text;
        this.el.accessStatus.classList.toggle("error", isError);
    }

    renderKnocks(knocks = []) {
        const list = this.isHost ? knocks : [];
        this.el.knockList.textContent = "";
        for (const k of list) {
            const li = this.doc.createElement("li");
            li.className = "meet-knock-item";
            const name = this.doc.createElement("span");
            name.className = "meet-knock-name";
            const icon = this.doc.createElement("i");
            icon.className = DEVICE_ICON[k.device] || DEVICE_ICON.desktop;
            icon.setAttribute("aria-hidden", "true");
            const label = this.doc.createElement("span");
            label.textContent = k.name || "Tamu";
            name.append(icon, label);

            const actions = this.doc.createElement("div");
            actions.className = "meet-knock-actions";
            const admit = this.doc.createElement("button");
            admit.type = "button";
            admit.className = "meet-knock-btn admit";
            admit.dataset.action = "admit";
            admit.dataset.id = k.id;
            admit.textContent = "Izinkan";
            admit.setAttribute("aria-label", `Izinkan ${k.name || "Tamu"} masuk`);
            const deny = this.doc.createElement("button");
            deny.type = "button";
            deny.className = "meet-knock-btn deny";
            deny.dataset.action = "deny";
            deny.dataset.id = k.id;
            deny.textContent = "Tolak";
            deny.setAttribute("aria-label", `Tolak ${k.name || "Tamu"}`);
            actions.append(admit, deny);

            li.append(name, actions);
            this.el.knockList.appendChild(li);
        }
        const count = list.length;
        this.el.knockCount.textContent = String(count);
        this.el.knockPanel.classList.toggle("hidden", count === 0);
        this.el.peopleBadge.textContent = count > 99 ? "99+" : String(count);
        this.el.peopleBadge.classList.toggle("hidden", count === 0);
    }
}

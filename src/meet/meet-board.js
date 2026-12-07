import {
    EPHEMERAL_TYPE,
    GUEST_PALETTE,
    encodeEphemeralPacket,
    decodeEphemeralPacket,
    encodeFileChunk,
    decodeFileChunk
} from "../tablesync/tablesync-protocol.js";
import { TableSyncDocEngine } from "../tablesync/tablesync-doc.js";
import { TableSyncOverlay } from "../tablesync/tablesync-overlay.js";

const FLAG_BOARD = 0;
const FLAG_SCREEN = 1;
const BOARD_CHUNK_SIZE = 16384;

export function resolveStageView({
    activeTab = "camera",
    boardOpen = false,
    screenSharerId = null,
    autoFocusedScreenId = null
} = {}) {
    const hasScreen = Boolean(screenSharerId);
    const hasBoard = Boolean(boardOpen);
    const showTabs = hasScreen || hasBoard;
    let nextTab = activeTab;
    let nextAutoScreen = hasScreen ? autoFocusedScreenId : null;

    if (hasScreen && screenSharerId !== autoFocusedScreenId) {
        nextAutoScreen = screenSharerId;
        if (nextTab === "camera") {
            nextTab = "screen";
        }
    }

    if (nextTab === "screen" && !hasScreen) {
        nextTab = hasBoard ? "board" : "camera";
    } else if (nextTab === "board" && !hasBoard) {
        nextTab = hasScreen ? "screen" : "camera";
    }

    if (!showTabs) {
        nextTab = "camera";
    }

    return {
        resolvedTab: nextTab,
        showTabs,
        nextAutoFocusedScreenId: nextAutoScreen
    };
}

export function computeContainedVideoRect(videoW, videoH, boxW, boxH) {
    const bw = Math.max(1, Number(boxW) || 1);
    const bh = Math.max(1, Number(boxH) || 1);
    const vw = Number(videoW) || 0;
    const vh = Number(videoH) || 0;
    if (vw <= 0 || vh <= 0) {
        return { left: 0, top: 0, width: bw, height: bh };
    }
    const scale = Math.min(bw / vw, bh / vh);
    const width = vw * scale;
    const height = vh * scale;
    return {
        left: (bw - width) * 0.5,
        top: (bh - height) * 0.5,
        width,
        height
    };
}

function peerColorFor(map, peerId) {
    if (!map.has(peerId)) {
        map.set(peerId, GUEST_PALETTE[map.size % GUEST_PALETTE.length]);
    }
    return map.get(peerId);
}

export class MeetBoardController {
    constructor(doc, { rtc, getContext, onToast, onStageChange }) {
        this.doc = doc;
        this.rtc = rtc;
        this.getContext = getContext;
        this.onToast = onToast;
        this.onStageChange = onStageChange;

        this.boardOpen = false;
        this.boardOwnerId = "";
        this.activeTab = "camera";
        this.autoFocusedScreenId = null;
        this.allowGuestBoard = false;
        this.guestCanDraw = true;
        this.screenAnnotateActive = false;
        this.strokesByPage = new Map();
        this.screenStrokes = [];
        this.fileRev = 0;
        this.incomingFile = null;
        this.seq = 0;
        this.peerColors = new Map();
        this.camera = { scale: 1, panX: 0, panY: 0 };

        this.el = {
            stageTabs: doc.getElementById("meet-stage-tabs"),
            tabCamera: doc.getElementById("meet-stage-tab-camera"),
            tabScreen: doc.getElementById("meet-stage-tab-screen"),
            tabBoard: doc.getElementById("meet-stage-tab-board"),
            spotlightBtn: doc.getElementById("meet-stage-spotlight-btn"),
            boardStage: doc.getElementById("meet-board-stage"),
            boardWrap: doc.getElementById("meet-board-stage-wrap"),
            boardCanvasArea: doc.getElementById("meet-board-canvas-area"),
            boardDocCanvas: doc.getElementById("meet-board-doc-canvas"),
            boardOverlayCanvas: doc.getElementById("meet-board-overlay-canvas"),
            boardFileInput: doc.getElementById("meet-board-file"),
            boardFileLabel: doc.getElementById("meet-board-file-label"),
            boardPrev: doc.getElementById("meet-board-prev"),
            boardNext: doc.getElementById("meet-board-next"),
            boardPage: doc.getElementById("meet-board-page"),
            boardUndo: doc.getElementById("meet-board-undo"),
            boardClear: doc.getElementById("meet-board-clear"),
            boardLockBtn: doc.getElementById("meet-board-lock-btn"),
            boardGuestOpenBtn: doc.getElementById("meet-board-guest-open-btn"),
            boardExportBtn: doc.getElementById("meet-board-export"),
            boardCloseBtn: doc.getElementById("meet-board-close"),
            accessBoardToggle: doc.getElementById("meet-access-board-toggle"),
            spotlight: doc.getElementById("meet-spotlight"),
            screenAnnotateLayer: doc.getElementById("meet-screen-annotate-layer"),
            screenOverlayCanvas: doc.getElementById("meet-screen-overlay-canvas"),
            screenAnnotateBtn: doc.getElementById("meet-screen-annotate-btn"),
            screenAnnotateBar: doc.getElementById("meet-screen-annotate-bar"),
            screenClearBtn: doc.getElementById("meet-screen-clear-btn"),
            screenSaveBtn: doc.getElementById("meet-screen-save-btn")
        };

        this.docEngine = null;
        this.boardOverlay = null;
        this.screenOverlay = null;

        this.initEngines();
        this.bindEvents();
    }

    initEngines() {
        const hasBoardCtx = typeof this.el.boardDocCanvas?.getContext === "function" && this.el.boardDocCanvas.getContext("2d");
        if (hasBoardCtx && this.el.boardOverlayCanvas?.getContext?.("2d")) {
            this.docEngine = new TableSyncDocEngine(this.el.boardDocCanvas);
            this.docEngine.loadBlank().catch(() => {});
            this.boardOverlay = new TableSyncOverlay(this.el.boardOverlayCanvas, {
                onStrokeProgress: (stroke) => {
                    if (!this.canDrawNow() || !this.docEngine) return;
                    this.rtc.broadcastBoardSync({
                        type: "STROKE_PROGRESS",
                        page: this.docEngine.currentPage,
                        stroke
                    });
                },
                onStrokeCommit: (stroke) => {
                    if (!this.canDrawNow() || !this.docEngine) return;
                    const page = this.docEngine.currentPage;
                    const list = this.strokesByPage.get(page) || [];
                    const ctx = this.getContext();
                    const full = { ...stroke, author: ctx.selfName || "Peserta" };
                    list.push(full);
                    this.strokesByPage.set(page, list);
                    this.boardOverlay.setStrokes(list);
                    this.rtc.broadcastBoardSync({ type: "STROKE_COMMIT", page, stroke: full });
                },
                onLaserPoint: (nx, ny) => {
                    this.sendEphemeral(EPHEMERAL_TYPE.LASER, nx, ny, FLAG_BOARD);
                },
                onLaserEnd: () => {
                    this.sendEphemeral(EPHEMERAL_TYPE.LASER_END, 0, 0, FLAG_BOARD);
                },
                onCursorMove: (nx, ny) => {
                    this.sendEphemeral(EPHEMERAL_TYPE.CURSOR, nx, ny, FLAG_BOARD);
                },
                onManualCamera: ({ zoomDelta, panDx, panDy }) => {
                    if (zoomDelta) {
                        this.camera.scale = Math.max(0.6, Math.min(4, this.camera.scale * zoomDelta));
                    }
                    if (panDx || panDy) {
                        this.camera.panX += panDx || 0;
                        this.camera.panY += panDy || 0;
                    }
                    if (this.el.boardWrap) {
                        this.el.boardWrap.style.transform = `translate(${this.camera.panX}px, ${this.camera.panY}px) scale(${this.camera.scale})`;
                    }
                }
            });
        }

        const hasScreenCtx = typeof this.el.screenOverlayCanvas?.getContext === "function" && this.el.screenOverlayCanvas.getContext("2d");
        if (hasScreenCtx) {
            this.screenOverlay = new TableSyncOverlay(this.el.screenOverlayCanvas, {
                onStrokeProgress: (stroke) => {
                    if (!this.canDrawNow()) return;
                    this.rtc.broadcastBoardSync({ type: "SCREEN_STROKE_PROGRESS", stroke });
                },
                onStrokeCommit: (stroke) => {
                    if (!this.canDrawNow()) return;
                    const ctx = this.getContext();
                    const full = { ...stroke, author: ctx.selfName || "Peserta" };
                    this.screenStrokes.push(full);
                    this.screenOverlay.setStrokes(this.screenStrokes);
                    this.rtc.broadcastBoardSync({ type: "SCREEN_STROKE_COMMIT", stroke: full });
                },
                onLaserPoint: (nx, ny) => {
                    this.sendEphemeral(EPHEMERAL_TYPE.LASER, nx, ny, FLAG_SCREEN);
                },
                onLaserEnd: () => {
                    this.sendEphemeral(EPHEMERAL_TYPE.LASER_END, 0, 0, FLAG_SCREEN);
                },
                onCursorMove: (nx, ny) => {
                    this.sendEphemeral(EPHEMERAL_TYPE.CURSOR, nx, ny, FLAG_SCREEN);
                }
            });
            this.screenOverlay.setColor("#fbbf24");
        }
    }

    canManageBoard() {
        const ctx = this.getContext();
        return Boolean(ctx.isHost || this.allowGuestBoard);
    }

    canDrawNow() {
        const ctx = this.getContext();
        return Boolean(ctx.isHost || this.guestCanDraw);
    }

    getStageMode() {
        if (this.activeTab === "board" && this.boardOpen) return "board";
        if (this.activeTab === "screen") return "screen";
        return "camera";
    }

    sendEphemeral(msgType, nx, ny, flags) {
        this.seq = (this.seq + 1) & 0xffff;
        const buf = encodeEphemeralPacket({ msgType, peerIdx: 0, seq: this.seq, nx, ny, flags });
        this.rtc.broadcastBoardEphemeral(buf);
    }

    bindEvents() {
        this.el.tabCamera?.addEventListener("click", () => this.selectTab("camera"));
        this.el.tabScreen?.addEventListener("click", () => this.selectTab("screen"));
        this.el.tabBoard?.addEventListener("click", () => this.selectTab("board"));

        this.el.spotlightBtn?.addEventListener("click", () => {
            if (!this.getContext().isHost) return;
            const target = this.activeTab === "screen" || this.activeTab === "board" ? this.activeTab : "camera";
            this.rtc.broadcastBoardSync({ type: "STAGE_SPOTLIGHT", tab: target });
            this.onToast?.("Semua peserta diarahkan ke tampilan ini.");
        });

        this.el.boardCloseBtn?.addEventListener("click", () => this.closeBoard());

        this.el.boardFileInput?.addEventListener("change", async (e) => {
            if (!this.canManageBoard()) {
                this.onToast?.("Hanya host yang diizinkan mengunggah file ke papan.");
                return;
            }
            const file = e.target.files?.[0];
            if (!file || !this.docEngine) return;
            const bytes = new Uint8Array(await file.arrayBuffer());
            await this.docEngine.loadBytes(bytes, { name: file.name, mime: file.type });
            this.strokesByPage.clear();
            this.camera = { scale: 1, panX: 0, panY: 0 };
            if (this.el.boardWrap) this.el.boardWrap.style.transform = "";
            this.boardOwnerId = this.getContext().selfId || "";
            await this.renderBoardPage();

            const rev = ++this.fileRev;
            const totalChunks = Math.max(1, Math.ceil(bytes.byteLength / BOARD_CHUNK_SIZE));
            this.rtc.broadcastBoardSync({
                type: "FILE_META",
                rev,
                name: file.name,
                mime: file.type,
                size: bytes.byteLength,
                totalChunks,
                ownerId: this.boardOwnerId
            });
            for (const peerId of this.rtc.peers.keys()) {
                this.rtc.streamBoardFile(peerId, bytes, (chunkIndex, total, payload) =>
                    encodeFileChunk({ fileRev: rev, chunkIndex, totalChunks: total, payload })
                );
            }
            this.onToast?.(`Membagikan ${file.name} ke papan.`);
            e.target.value = "";
        });

        this.el.boardPrev?.addEventListener("click", () => this.stepPage(-1));
        this.el.boardNext?.addEventListener("click", () => this.stepPage(1));

        for (const btn of this.doc.querySelectorAll("[data-board-tool]")) {
            btn.addEventListener("click", () => {
                for (const b of this.doc.querySelectorAll("[data-board-tool]")) b.classList.remove("active");
                btn.classList.add("active");
                this.boardOverlay?.setTool(btn.dataset.boardTool);
            });
        }

        this.el.boardUndo?.addEventListener("click", () => {
            if (!this.canDrawNow() || !this.docEngine) return;
            const page = this.docEngine.currentPage;
            const list = this.strokesByPage.get(page) || [];
            if (list.length === 0) return;
            const removed = list.pop();
            this.strokesByPage.set(page, list);
            this.boardOverlay?.setStrokes(list);
            if (removed?.id) {
                this.rtc.broadcastBoardSync({ type: "STROKE_UNDO", page, strokeId: removed.id });
            }
        });

        this.el.boardClear?.addEventListener("click", () => {
            if (!this.canDrawNow() || !this.docEngine) return;
            const page = this.docEngine.currentPage;
            this.strokesByPage.set(page, []);
            this.boardOverlay?.setStrokes([]);
            this.rtc.broadcastBoardSync({ type: "CLEAR_PAGE", page });
        });

        this.el.boardLockBtn?.addEventListener("click", () => this.toggleGuestDrawLock());
        this.el.boardGuestOpenBtn?.addEventListener("click", () => this.toggleGuestBoardOpen());
        this.el.accessBoardToggle?.addEventListener("click", () => this.toggleGuestBoardOpen());

        this.el.boardExportBtn?.addEventListener("click", async () => {
            if (!this.docEngine) return;
            const { bytes, mime, ext } = await this.docEngine.exportAnnotatedBytes(this.strokesByPage);
            this.triggerDownload(bytes, mime, `meteor-meet-papan.${ext}`);
        });

        this.el.screenAnnotateBtn?.addEventListener("click", () => {
            this.screenAnnotateActive = !this.screenAnnotateActive;
            this.syncScreenAnnotateUi();
            this.layoutScreenOverlay();
        });

        for (const btn of this.doc.querySelectorAll("[data-screen-tool]")) {
            btn.addEventListener("click", () => {
                for (const b of this.doc.querySelectorAll("[data-screen-tool]")) b.classList.remove("active");
                btn.classList.add("active");
                this.screenOverlay?.setTool(btn.dataset.screenTool);
            });
        }

        this.el.screenClearBtn?.addEventListener("click", () => {
            if (!this.canDrawNow()) return;
            this.screenStrokes = [];
            this.screenOverlay?.setStrokes([]);
            this.rtc.broadcastBoardSync({ type: "SCREEN_CLEAR" });
        });

        this.el.screenSaveBtn?.addEventListener("click", () => this.saveScreenSnapshot());

        if (typeof globalThis.ResizeObserver === "function") {
            this.ro = new globalThis.ResizeObserver(() => {
                if (this.boardOpen && this.activeTab === "board") this.renderBoardPage();
                if (this.activeTab === "screen") this.layoutScreenOverlay();
            });
            if (this.el.boardCanvasArea) this.ro.observe(this.el.boardCanvasArea);
            if (this.el.spotlight) this.ro.observe(this.el.spotlight);
        }
        window.addEventListener("resize", () => {
            if (this.boardOpen && this.activeTab === "board") this.renderBoardPage();
            if (this.activeTab === "screen") this.layoutScreenOverlay();
        });
    }

    selectTab(tab) {
        this.activeTab = tab;
        this.onStageChange?.();
        if (tab === "board") {
            setTimeout(() => this.renderBoardPage(), 0);
        } else if (tab === "screen") {
            setTimeout(() => this.layoutScreenOverlay(), 0);
        }
    }

    handleFooterBoardClick() {
        if (!this.boardOpen) {
            if (!this.canManageBoard()) {
                this.onToast?.("Hanya host yang dapat membuka papan tulis saat ini.");
                return;
            }
            this.boardOpen = true;
            this.boardOwnerId = this.getContext().selfId || "";
            this.activeTab = "board";
            this.rtc.broadcastBoardSync({ type: "BOARD_OPEN", ownerId: this.boardOwnerId });
            this.onStageChange?.();
            setTimeout(() => this.renderBoardPage(), 0);
            return;
        }
        this.activeTab = this.activeTab === "board" ? "camera" : "board";
        this.onStageChange?.();
        if (this.activeTab === "board") {
            setTimeout(() => this.renderBoardPage(), 0);
        }
    }

    closeBoard() {
        if (!this.canManageBoard()) {
            this.activeTab = "camera";
            this.onStageChange?.();
            return;
        }
        this.boardOpen = false;
        this.activeTab = "camera";
        this.rtc.broadcastBoardSync({ type: "BOARD_CLOSE" });
        this.onStageChange?.();
    }

    toggleGuestDrawLock() {
        if (!this.getContext().isHost) return;
        this.guestCanDraw = !this.guestCanDraw;
        this.syncRole();
        this.rtc.broadcastBoardSync({
            type: "BOARD_POLICY",
            allowGuestBoard: this.allowGuestBoard,
            guestCanDraw: this.guestCanDraw
        });
        this.onToast?.(this.guestCanDraw ? "Semua peserta dapat mencoret papan." : "Coretan peserta dikunci (Spectator).");
    }

    toggleGuestBoardOpen() {
        if (!this.getContext().isHost) return;
        this.allowGuestBoard = !this.allowGuestBoard;
        this.syncRole();
        this.rtc.broadcastBoardSync({
            type: "BOARD_POLICY",
            allowGuestBoard: this.allowGuestBoard,
            guestCanDraw: this.guestCanDraw
        });
        this.onToast?.(this.allowGuestBoard ? "Peserta diizinkan membuka papan tulis." : "Hanya host yang dapat membuka papan tulis.");
    }

    stepPage(delta) {
        if (!this.docEngine) return;
        const next = Math.max(1, Math.min(this.docEngine.pageCount, this.docEngine.currentPage + delta));
        if (next === this.docEngine.currentPage) return;
        this.docEngine.currentPage = next;
        this.renderBoardPage();
        this.rtc.broadcastBoardSync({ type: "PAGE_SET", page: next });
    }

    async renderBoardPage() {
        if (!this.docEngine || !this.el.boardCanvasArea) return;
        const aw = Math.max(240, this.el.boardCanvasArea.clientWidth - 20);
        const ah = Math.max(200, this.el.boardCanvasArea.clientHeight - 20);
        const ratio = this.docEngine.baseWidth / Math.max(1, this.docEngine.baseHeight);
        let w = aw;
        let h = w / ratio;
        if (h > ah) {
            h = ah;
            w = h * ratio;
        }
        w = Math.floor(w);
        h = Math.floor(h);
        await this.docEngine.renderPage(this.docEngine.currentPage, w, h);
        this.boardOverlay?.setPageRect({ left: 0, top: 0, width: w, height: h });
        this.boardOverlay?.setStrokes(this.strokesByPage.get(this.docEngine.currentPage) || []);
        if (this.el.boardPage) {
            this.el.boardPage.textContent = `${this.docEngine.currentPage} / ${this.docEngine.pageCount}`;
        }
    }

    layoutScreenOverlay() {
        if (!this.el.spotlight || !this.el.screenOverlayCanvas || !this.screenOverlay) return;
        const video = this.el.spotlight.querySelector("video.meet-video");
        const bw = this.el.spotlight.clientWidth || 1;
        const bh = this.el.spotlight.clientHeight || 1;
        const rect = computeContainedVideoRect(video?.videoWidth || 16, video?.videoHeight || 9, bw, bh);
        this.el.screenOverlayCanvas.style.left = `${Math.round(rect.left)}px`;
        this.el.screenOverlayCanvas.style.top = `${Math.round(rect.top)}px`;
        this.screenOverlay.setPageRect(rect);
    }

    async saveScreenSnapshot() {
        const video = this.el.spotlight?.querySelector("video.meet-video");
        if (!video || !video.videoWidth || !video.videoHeight) {
            this.onToast?.("Video layar belum siap untuk disimpan.");
            return;
        }
        const out = this.doc.createElement("canvas");
        out.width = video.videoWidth;
        out.height = video.videoHeight;
        const ctx = out.getContext("2d");
        ctx.drawImage(video, 0, 0, out.width, out.height);
        for (const st of this.screenStrokes) {
            const pts = st.points || [];
            if (pts.length < 2) continue;
            ctx.save();
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.strokeStyle = st.color || "#fbbf24";
            ctx.globalAlpha = st.tool === "highlight" ? 0.35 : 0.96;
            ctx.lineWidth = Math.max(2, (st.width || 0.004) * out.width);
            ctx.beginPath();
            ctx.moveTo(pts[0].nx * out.width, pts[0].ny * out.height);
            for (let i = 1; i < pts.length; i++) {
                ctx.lineTo(pts[i].nx * out.width, pts[i].ny * out.height);
            }
            ctx.stroke();
            ctx.restore();
        }
        const blob = await new Promise((resolve) => out.toBlob(resolve, "image/png"));
        if (blob) {
            this.triggerDownload(new Uint8Array(await blob.arrayBuffer()), "image/png", "meet-screen-snapshot.png");
        }
    }

    triggerDownload(bytes, mime, filename) {
        const blob = new Blob([bytes], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = this.doc.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    }

    syncRole() {
        const ctx = this.getContext();
        const isHost = Boolean(ctx.isHost);
        const canDraw = this.canDrawNow();
        const canManage = this.canManageBoard();

        this.boardOverlay?.setCanDraw(canDraw);
        this.screenOverlay?.setCanDraw(canDraw);

        for (const btn of this.doc.querySelectorAll('[data-board-tool="pen"], [data-board-tool="highlight"], [data-screen-tool="pen"], [data-screen-tool="highlight"]')) {
            btn.disabled = !canDraw;
        }
        if (this.el.boardUndo) this.el.boardUndo.disabled = !canDraw;
        if (this.el.boardClear) this.el.boardClear.disabled = !canDraw;
        if (this.el.screenClearBtn) this.el.screenClearBtn.disabled = !canDraw;

        if (this.el.boardFileLabel) this.el.boardFileLabel.classList.toggle("hidden", !canManage);
        if (this.el.boardCloseBtn) this.el.boardCloseBtn.classList.toggle("hidden", !canManage);

        if (this.el.spotlightBtn) this.el.spotlightBtn.classList.toggle("hidden", !isHost);
        if (this.el.boardLockBtn) {
            this.el.boardLockBtn.classList.toggle("hidden", !isHost);
            this.el.boardLockBtn.classList.toggle("active", !this.guestCanDraw);
            this.el.boardLockBtn.textContent = this.guestCanDraw ? "Kunci Coretan" : "Buka Coretan";
        }
        if (this.el.boardGuestOpenBtn) {
            this.el.boardGuestOpenBtn.classList.toggle("hidden", !isHost);
            this.el.boardGuestOpenBtn.classList.toggle("active", this.allowGuestBoard);
            this.el.boardGuestOpenBtn.textContent = this.allowGuestBoard ? "Tamu Boleh Buka: ON" : "Tamu Boleh Buka: OFF";
        }
        if (this.el.accessBoardToggle) {
            this.el.accessBoardToggle.classList.toggle("hidden", !isHost);
            this.el.accessBoardToggle.textContent = this.allowGuestBoard
                ? "Izinkan Peserta Buka Papan: Aktif"
                : "Izinkan Peserta Buka Papan: Nonaktif";
        }
    }

    syncScreenAnnotateUi() {
        const hasScreen = this.activeTab === "screen";
        if (this.el.screenAnnotateLayer) {
            this.el.screenAnnotateLayer.classList.toggle("hidden", !hasScreen);
            this.el.screenAnnotateLayer.classList.toggle("active", hasScreen && this.screenAnnotateActive);
        }
        if (this.el.screenAnnotateBar) {
            this.el.screenAnnotateBar.classList.toggle("hidden", !(hasScreen && this.screenAnnotateActive));
        }
        if (this.el.screenAnnotateBtn) {
            this.el.screenAnnotateBtn.classList.toggle("active", this.screenAnnotateActive);
        }
    }

    syncStage() {
        const ctx = this.getContext();
        const participants = ctx.participants || [];
        const screenPeer = participants.find((p) => p.screen) || null;
        const resolved = resolveStageView({
            activeTab: this.activeTab,
            boardOpen: this.boardOpen,
            screenSharerId: screenPeer?.id || null,
            autoFocusedScreenId: this.autoFocusedScreenId
        });

        this.activeTab = resolved.resolvedTab;
        this.autoFocusedScreenId = resolved.nextAutoFocusedScreenId;

        if (this.el.stageTabs) {
            this.el.stageTabs.classList.toggle("hidden", !resolved.showTabs);
        }
        if (this.el.tabCamera) {
            this.el.tabCamera.classList.toggle("active", this.activeTab === "camera");
        }
        if (this.el.tabScreen) {
            this.el.tabScreen.classList.toggle("hidden", !screenPeer);
            this.el.tabScreen.classList.toggle("active", this.activeTab === "screen");
            if (screenPeer) this.el.tabScreen.textContent = `Layar: ${screenPeer.name}`;
        }
        if (this.el.tabBoard) {
            this.el.tabBoard.classList.toggle("hidden", !this.boardOpen);
            this.el.tabBoard.classList.toggle("active", this.activeTab === "board");
        }
        if (this.el.boardStage) {
            this.el.boardStage.classList.toggle("hidden", !(this.boardOpen && this.activeTab === "board"));
        }
        this.syncScreenAnnotateUi();
        if (this.activeTab === "screen") {
            setTimeout(() => this.layoutScreenOverlay(), 0);
        } else if (this.activeTab === "board" && this.boardOpen) {
            setTimeout(() => this.renderBoardPage(), 0);
        }
    }

    async handlePeerChannelOpen(peerId) {
        const ctx = this.getContext();
        if (ctx.isHost) {
            this.rtc.sendBoardSync(peerId, {
                type: "BOARD_POLICY",
                allowGuestBoard: this.allowGuestBoard,
                guestCanDraw: this.guestCanDraw
            });
        }
        const isAuthoritative = ctx.selfId === this.boardOwnerId || (ctx.isHost && !this.boardOwnerId);
        if (this.boardOpen && isAuthoritative && this.docEngine) {
            const strokesObj = {};
            for (const [k, v] of this.strokesByPage.entries()) strokesObj[k] = v;
            this.rtc.sendBoardSync(peerId, {
                type: "BOARD_SNAPSHOT",
                boardOpen: true,
                boardOwnerId: this.boardOwnerId,
                page: this.docEngine.currentPage,
                strokes: strokesObj,
                screenStrokes: this.screenStrokes,
                allowGuestBoard: this.allowGuestBoard,
                guestCanDraw: this.guestCanDraw
            });
            if (this.docEngine.rawBytes) {
                const rev = ++this.fileRev;
                const totalChunks = Math.max(1, Math.ceil(this.docEngine.rawBytes.byteLength / BOARD_CHUNK_SIZE));
                this.rtc.sendBoardSync(peerId, {
                    type: "FILE_META",
                    rev,
                    name: this.docEngine.fileName,
                    mime: this.docEngine.mime,
                    size: this.docEngine.rawBytes.byteLength,
                    totalChunks,
                    ownerId: this.boardOwnerId
                });
                await this.rtc.streamBoardFile(peerId, this.docEngine.rawBytes, (chunkIndex, total, payload) =>
                    encodeFileChunk({ fileRev: rev, chunkIndex, totalChunks: total, payload })
                );
            }
        }
    }

    handleSyncMessage(peerId, msg) {
        if (!msg || typeof msg.type !== "string") return;
        const ctx = this.getContext();
        const fromHost = Boolean(ctx.hostId) && peerId === ctx.hostId;
        const fromManager = fromHost || this.allowGuestBoard;
        const fromDrawer = fromHost || this.guestCanDraw;

        if (msg.type === "BOARD_POLICY") {
            if (!fromHost) return;
            this.allowGuestBoard = Boolean(msg.allowGuestBoard);
            this.guestCanDraw = msg.guestCanDraw !== false;
            this.syncRole();
            return;
        }

        if (msg.type === "STAGE_SPOTLIGHT") {
            if (!fromHost) return;
            if (msg.tab === "board" && this.boardOpen) this.activeTab = "board";
            else if (msg.tab === "screen") this.activeTab = "screen";
            else this.activeTab = "camera";
            this.onStageChange?.();
            return;
        }

        if (msg.type === "BOARD_OPEN") {
            if (!fromManager) return;
            this.boardOpen = true;
            this.boardOwnerId = msg.ownerId || peerId;
            if (this.activeTab === "camera") this.activeTab = "board";
            this.onStageChange?.();
            return;
        }

        if (msg.type === "BOARD_CLOSE") {
            if (!fromManager) return;
            this.boardOpen = false;
            this.onStageChange?.();
            return;
        }

        if (msg.type === "BOARD_SNAPSHOT") {
            this.boardOpen = Boolean(msg.boardOpen);
            this.boardOwnerId = msg.boardOwnerId || peerId;
            if (this.docEngine) this.docEngine.currentPage = msg.page || 1;
            this.strokesByPage.clear();
            for (const [p, list] of Object.entries(msg.strokes || {})) {
                this.strokesByPage.set(Number(p), list);
            }
            if (Array.isArray(msg.screenStrokes)) {
                this.screenStrokes = msg.screenStrokes;
                this.screenOverlay?.setStrokes(this.screenStrokes);
            }
            if (typeof msg.allowGuestBoard === "boolean") this.allowGuestBoard = msg.allowGuestBoard;
            if (typeof msg.guestCanDraw === "boolean") this.guestCanDraw = msg.guestCanDraw;
            if (this.boardOpen && this.activeTab === "camera") this.activeTab = "board";
            this.syncRole();
            this.onStageChange?.();
            return;
        }

        if (msg.type === "FILE_META") {
            if (!fromManager) return;
            this.incomingFile = {
                rev: msg.rev,
                name: msg.name,
                mime: msg.mime,
                size: msg.size,
                totalChunks: msg.totalChunks,
                chunks: new Array(msg.totalChunks),
                received: 0
            };
            this.boardOwnerId = msg.ownerId || peerId;
            this.onToast?.(`Menerima ${msg.name} di papan...`);
            return;
        }

        if (msg.type === "PAGE_SET" && this.docEngine) {
            this.docEngine.currentPage = msg.page || 1;
            this.renderBoardPage();
            return;
        }

        if (msg.type === "STROKE_PROGRESS") {
            if (!fromDrawer || !this.docEngine) return;
            if ((msg.page || 1) === this.docEngine.currentPage) {
                this.boardOverlay?.applyRemoteStrokeProgress(msg.stroke);
            }
            return;
        }

        if (msg.type === "STROKE_COMMIT") {
            if (!fromDrawer) return;
            const page = msg.page || 1;
            this.boardOverlay?.clearRemoteActiveStroke(msg.stroke?.id);
            const list = this.strokesByPage.get(page) || [];
            list.push(msg.stroke);
            this.strokesByPage.set(page, list);
            if (this.docEngine && page === this.docEngine.currentPage) {
                this.boardOverlay?.setStrokes(list);
            }
            return;
        }

        if (msg.type === "STROKE_UNDO") {
            if (!fromDrawer) return;
            const page = msg.page || 1;
            const list = (this.strokesByPage.get(page) || []).filter((s) => s.id !== msg.strokeId);
            this.strokesByPage.set(page, list);
            if (this.docEngine && page === this.docEngine.currentPage) {
                this.boardOverlay?.setStrokes(list);
            }
            return;
        }

        if (msg.type === "CLEAR_PAGE") {
            if (!fromDrawer) return;
            const page = msg.page || 1;
            this.strokesByPage.set(page, []);
            if (this.docEngine && page === this.docEngine.currentPage) {
                this.boardOverlay?.setStrokes([]);
            }
            return;
        }

        if (msg.type === "SCREEN_STROKE_PROGRESS") {
            if (!fromDrawer) return;
            this.screenOverlay?.applyRemoteStrokeProgress(msg.stroke);
            return;
        }

        if (msg.type === "SCREEN_STROKE_COMMIT") {
            if (!fromDrawer) return;
            this.screenOverlay?.clearRemoteActiveStroke(msg.stroke?.id);
            this.screenStrokes.push(msg.stroke);
            this.screenOverlay?.setStrokes(this.screenStrokes);
            return;
        }

        if (msg.type === "SCREEN_CLEAR") {
            if (!fromDrawer) return;
            this.screenStrokes = [];
            this.screenOverlay?.setStrokes([]);
        }
    }

    handleEphemeralBinary(peerId, buf) {
        const pkt = decodeEphemeralPacket(buf);
        if (!pkt) return;
        const ctx = this.getContext();
        const name = ctx.peers?.get(peerId)?.name || "Peserta";
        const color = peerColorFor(this.peerColors, peerId);
        const target = pkt.flags === FLAG_SCREEN ? this.screenOverlay : this.boardOverlay;
        if (!target) return;
        if (pkt.msgType === EPHEMERAL_TYPE.LASER) {
            target.pushRemoteLaser(peerId, color, pkt.nx, pkt.ny);
        } else if (pkt.msgType === EPHEMERAL_TYPE.CURSOR) {
            target.updateRemoteCursor(peerId, { name, color, nx: pkt.nx, ny: pkt.ny });
        }
    }

    async handleFileBinary(_peerId, buf) {
        const chunk = decodeFileChunk(buf);
        if (!chunk || !this.incomingFile || chunk.fileRev !== this.incomingFile.rev || !this.docEngine) return;
        const inc = this.incomingFile;
        if (!inc.chunks[chunk.chunkIndex]) {
            inc.chunks[chunk.chunkIndex] = chunk.payload;
            inc.received++;
        }
        if (inc.received === inc.totalChunks) {
            const full = new Uint8Array(inc.size);
            let offset = 0;
            for (const c of inc.chunks) {
                full.set(c, offset);
                offset += c.byteLength;
            }
            this.incomingFile = null;
            this.strokesByPage.clear();
            await this.docEngine.loadBytes(full, { name: inc.name, mime: inc.mime });
            await this.renderBoardPage();
            this.onToast?.(`${inc.name} siap di papan.`);
        }
    }

    handlePeerLeft(peerId) {
        this.boardOverlay?.removeRemotePeer(peerId);
        this.screenOverlay?.removeRemotePeer(peerId);
        if (this.boardOwnerId === peerId) {
            this.boardOwnerId = this.getContext().hostId || "";
        }
    }

    reset() {
        this.boardOpen = false;
        this.boardOwnerId = "";
        this.activeTab = "camera";
        this.autoFocusedScreenId = null;
        this.allowGuestBoard = false;
        this.guestCanDraw = true;
        this.screenAnnotateActive = false;
        this.strokesByPage.clear();
        this.screenStrokes = [];
        this.incomingFile = null;
        this.camera = { scale: 1, panX: 0, panY: 0 };
        if (this.el.boardWrap) this.el.boardWrap.style.transform = "";
        this.boardOverlay?.setStrokes([]);
        this.screenOverlay?.setStrokes([]);
        this.docEngine?.loadBlank().catch(() => {});
        this.syncRole();
        this.syncStage();
    }
}

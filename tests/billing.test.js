import { describe, it, expect, beforeEach } from "vitest";
import {
    PLAN_CATALOG,
    PRO_DAILY_LIMIT,
    checkProEntitlement,
    handleBillingRequest,
    incrementProUsage
} from "../worker/billing-route.js";
import { sha512Hex, signSessionToken } from "../worker/billing-crypto.js";

const { Request, Response } = globalThis;

function createMockD1() {
    const payments = new Map();
    const licenses = new Map();
    const usage = new Map();

    function execStmt(sql, params) {
        if (sql.startsWith("INSERT INTO payments")) {
            const [orderId, plan, amount, email, snapToken, redirectUrl, createdAt] = params;
            payments.set(orderId, {
                order_id: orderId,
                plan,
                amount,
                email,
                status: "pending",
                payment_type: null,
                snap_token: snapToken,
                redirect_url: redirectUrl,
                license_id: null,
                issued_code_enc: null,
                created_at: createdAt,
                paid_at: null
            });
            return { success: true, results: [] };
        }
        if (sql.startsWith("SELECT order_id, plan, amount, email, status, license_id FROM payments")) {
            const row = payments.get(params[0]) || null;
            return { firstRow: row };
        }
        if (sql.startsWith("INSERT INTO licenses")) {
            const [id, codeHash, codeHint, email, plan, proUntil, createdAt] = params;
            licenses.set(id, { id, code_hash: codeHash, code_hint: codeHint, email, plan, pro_until: proUntil, created_at: createdAt });
            return { success: true, results: [] };
        }
        if (sql.startsWith("UPDATE payments SET status = 'paid'")) {
            const [paymentType, licenseId, issuedCode, paidAt, orderId] = params;
            const p = payments.get(orderId);
            if (p && p.status !== "paid") {
                p.status = "paid";
                p.payment_type = paymentType;
                p.license_id = licenseId;
                p.issued_code_enc = issuedCode;
                p.paid_at = paidAt;
            }
            return { success: true, results: [] };
        }
        if (sql.startsWith("SELECT p.order_id")) {
            const p = payments.get(params[0]);
            if (!p) return { firstRow: null };
            const l = p.license_id ? licenses.get(p.license_id) : null;
            return {
                firstRow: {
                    order_id: p.order_id,
                    plan: p.plan,
                    amount: p.amount,
                    status: p.status,
                    license_id: p.license_id,
                    issued_code_enc: p.issued_code_enc,
                    pro_until: l ? l.pro_until : null,
                    code_hint: l ? l.code_hint : null
                }
            };
        }
        if (sql.startsWith("UPDATE payments SET issued_code_enc = NULL")) {
            const p = payments.get(params[0]);
            if (p) p.issued_code_enc = null;
            return { success: true, results: [] };
        }
        if (sql.startsWith("SELECT id, code_hint, plan, pro_until FROM licenses WHERE code_hash")) {
            const row = [...licenses.values()].find((l) => l.code_hash === params[0]) || null;
            return { firstRow: row };
        }
        if (sql.startsWith("SELECT id, code_hint, plan, pro_until FROM licenses WHERE id")) {
            return { firstRow: licenses.get(params[0]) || null };
        }
        if (sql.startsWith("SELECT req_count FROM usage_daily")) {
            const key = `${params[0]}:${params[1]}`;
            const count = usage.get(key);
            return { firstRow: count !== undefined ? { req_count: count } : null };
        }
        if (sql.startsWith("INSERT INTO usage_daily")) {
            const key = `${params[0]}:${params[1]}`;
            usage.set(key, (usage.get(key) || 0) + 1);
            return { success: true, results: [] };
        }
        return { firstRow: null, success: true, results: [] };
    }

    return {
        payments,
        licenses,
        usage,
        prepare(sql) {
            return {
                _sql: sql,
                _params: [],
                bind(...args) {
                    this._params = args;
                    return this;
                },
                async first() {
                    return execStmt(this._sql, this._params).firstRow ?? null;
                },
                async run() {
                    return execStmt(this._sql, this._params);
                }
            };
        },
        async batch(stmts) {
            const out = [];
            for (const s of stmts) out.push(execStmt(s._sql, s._params));
            return out;
        }
    };
}

function makeReq(path, { method = "GET", body, origin = "https://meteor.fqh.workers.dev", cookie = "" } = {}) {
    const headers = { "Content-Type": "application/json" };
    if (origin) headers.Origin = origin;
    if (cookie) headers.Cookie = cookie;
    return new Request(`https://meteor.fqh.workers.dev${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
    });
}

describe("Meteor Pro billing (Midtrans QRIS/GoPay + D1 + License Key)", () => {
    let db;
    let env;

    beforeEach(() => {
        db = createMockD1();
        env = {
            DB: db,
            MIDTRANS_SERVER_KEY: "SB-Mid-server-TESTKEY123",
            PRO_SESSION_SECRET: "test-session-secret"
        };
    });

    it("defines daily Rp 1.500, weekly Rp 5.000, and monthly Rp 15.000 plans", () => {
        expect(PLAN_CATALOG.daily.amount).toBe(1500);
        expect(PLAN_CATALOG.weekly.amount).toBe(5000);
        expect(PLAN_CATALOG.monthly.amount).toBe(15000);
    });

    it("creates Midtrans Snap checkout with Basic Auth and other_qris + gopay only", async () => {
        let capturedUrl = "";
        let capturedInit = null;
        const mockFetch = async (url, init) => {
            capturedUrl = url;
            capturedInit = init;
            return new Response(JSON.stringify({ token: "snap-tok-1", redirect_url: "https://app.sandbox.midtrans.com/snap/v2/vtweb/snap-tok-1" }), { status: 201 });
        };

        const req = makeReq("/api/billing/checkout", { method: "POST", body: { plan: "daily", email: "user@example.com" } });
        const res = await handleBillingRequest(req, env, new URL(req.url), mockFetch);
        expect(res.status).toBe(201);
        const data = await res.json();
        expect(data.amount).toBe(1500);
        expect(capturedUrl).toBe("https://app.sandbox.midtrans.com/snap/v1/transactions");
        expect(capturedInit.headers.Authorization).toBe(`Basic ${btoa("SB-Mid-server-TESTKEY123:")}`);
        const sent = JSON.parse(capturedInit.body);
        expect(sent.enabled_payments).toEqual(["other_qris", "gopay"]);
        expect(db.payments.get(data.orderId)?.status).toBe("pending");
    });

    it("rejects invalid webhook signatures and issues license idempotently on valid settlement", async () => {
        const mockFetch = async () => new Response(JSON.stringify({ token: "t1", redirect_url: "https://snap.test/t1" }), { status: 201 });
        const checkoutRes = await handleBillingRequest(
            makeReq("/api/billing/checkout", { method: "POST", body: { plan: "daily" } }),
            env,
            new URL("https://meteor.fqh.workers.dev/api/billing/checkout"),
            mockFetch
        );
        const { orderId } = await checkoutRes.json();

        const badHook = makeReq("/api/billing/webhook", {
            method: "POST",
            origin: null,
            body: { order_id: orderId, status_code: "200", gross_amount: "1500.00", transaction_status: "settlement", signature_key: "bad" }
        });
        const badRes = await handleBillingRequest(badHook, env, new URL(badHook.url));
        expect(badRes.status).toBe(403);
        expect(db.licenses.size).toBe(0);

        const sig = await sha512Hex(`${orderId}2001500.00SB-Mid-server-TESTKEY123`);
        const okPayload = { order_id: orderId, status_code: "200", gross_amount: "1500.00", transaction_status: "settlement", payment_type: "qris", signature_key: sig };
        const okRes1 = await handleBillingRequest(makeReq("/api/billing/webhook", { method: "POST", origin: null, body: okPayload }), env, new URL("https://meteor.fqh.workers.dev/api/billing/webhook"));
        expect(okRes1.status).toBe(200);
        expect(db.licenses.size).toBe(1);

        const okRes2 = await handleBillingRequest(makeReq("/api/billing/webhook", { method: "POST", origin: null, body: okPayload }), env, new URL("https://meteor.fqh.workers.dev/api/billing/webhook"));
        expect(okRes2.status).toBe(200);
        expect(db.licenses.size).toBe(1);

        const statusRes = await handleBillingRequest(
            makeReq(`/api/billing/order-status?orderId=${encodeURIComponent(orderId)}`),
            env,
            new URL(`https://meteor.fqh.workers.dev/api/billing/order-status?orderId=${encodeURIComponent(orderId)}`)
        );
        expect(statusRes.status).toBe(200);
        const statusJson = await statusRes.json();
        expect(statusJson.status).toBe("paid");
        expect(statusJson.licenseCode).toMatch(/^MTR-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
        expect(statusRes.headers.get("Set-Cookie")).toContain("HttpOnly");

        const actRes = await handleBillingRequest(
            makeReq("/api/billing/activate", { method: "POST", body: { code: statusJson.licenseCode } }),
            env,
            new URL("https://meteor.fqh.workers.dev/api/billing/activate")
        );
        expect(actRes.status).toBe(200);
        const actJson = await actRes.json();
        expect(actJson.active).toBe(true);
    });

    it("answers Midtrans test notification ping with 200 without touching the database", async () => {
        const testPing = makeReq("/api/billing/webhook", {
            method: "POST",
            origin: null,
            body: { order_id: "payment_notif_test_12345", status_code: "200", gross_amount: "100000.00", transaction_status: "settlement", signature_key: "unsigned" }
        });
        const res = await handleBillingRequest(testPing, env, new URL(testPing.url));
        expect(res.status).toBe(200);
        expect(db.licenses.size).toBe(0);

        const emptyPing = makeReq("/api/billing/webhook", { method: "POST", origin: null, body: {} });
        const emptyRes = await handleBillingRequest(emptyPing, env, new URL(emptyPing.url));
        expect(emptyRes.status).toBe(200);
        expect(db.licenses.size).toBe(0);
    });

    it("enforces daily fair-use quota on active Pro sessions", async () => {
        const now = Date.now();
        db.licenses.set("lic-1", {
            id: "lic-1",
            code_hash: "h",
            code_hint: "MTR-****-****-ABCD",
            email: null,
            plan: "weekly",
            pro_until: now + 86400000,
            created_at: now
        });
        const tok = await signSessionToken({ lid: "lic-1", exp: now + 86400000 }, env.PRO_SESSION_SECRET);
        const req = makeReq("/api/chat", { method: "POST", cookie: `meteor_pro=${encodeURIComponent(tok)}` });

        const ent1 = await checkProEntitlement(req, env, now);
        expect(ent1.active).toBe(true);
        expect(ent1.withinQuota).toBe(true);

        for (let i = 0; i < PRO_DAILY_LIMIT; i++) {
            await incrementProUsage(env, "lic-1", now);
        }
        const ent2 = await checkProEntitlement(req, env, now);
        expect(ent2.active).toBe(true);
        expect(ent2.usedToday).toBe(PRO_DAILY_LIMIT);
        expect(ent2.withinQuota).toBe(false);
    });
});

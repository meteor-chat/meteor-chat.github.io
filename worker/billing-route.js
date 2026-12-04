import { corsHeaders, isAllowedOrigin, jsonResponse } from "./proxy-http.js";
import {
    generateLicenseCode,
    maskLicenseCode,
    normalizeLicenseCode,
    parseCookie,
    sha256Hex,
    sha512Hex,
    signSessionToken,
    timingSafeEqualStr,
    verifySessionToken
} from "./billing-crypto.js";

export const PRO_COOKIE_NAME = "meteor_pro";
export const PRO_DAILY_LIMIT = 100;

export const PLAN_CATALOG = Object.freeze({
    daily: Object.freeze({ id: "daily", label: "Harian (24 Jam)", amount: 1500, durationMs: 86400000 }),
    weekly: Object.freeze({ id: "weekly", label: "Mingguan (7 Hari)", amount: 5000, durationMs: 7 * 86400000 }),
    monthly: Object.freeze({ id: "monthly", label: "Bulanan (30 Hari)", amount: 15000, durationMs: 30 * 86400000 })
});

function snapEndpoint(env) {
    return env?.MIDTRANS_IS_PRODUCTION === "true"
        ? "https://app.midtrans.com/snap/v1/transactions"
        : "https://app.sandbox.midtrans.com/snap/v1/transactions";
}

function sessionSecret(env) {
    return env?.PRO_SESSION_SECRET || env?.MIDTRANS_SERVER_KEY || "meteor-local-session-secret";
}

function todayKey(nowMs) {
    return new Date(nowMs).toISOString().slice(0, 10);
}

function buildCookieHeader(token, maxAgeSec, reqUrl) {
    const isHttps = new URL(reqUrl).protocol === "https:";
    const attrs = [
        `${PRO_COOKIE_NAME}=${encodeURIComponent(token)}`,
        "Path=/",
        `Max-Age=${Math.max(0, Math.floor(maxAgeSec))}`,
        "HttpOnly",
        "SameSite=Lax"
    ];
    if (isHttps) attrs.push("Secure");
    return attrs.join("; ");
}

function isValidEmail(email) {
    if (!email) return true;
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 120;
}

function makeOrderId(nowMs) {
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    let hex = "";
    for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, "0");
    return `MTR-${nowMs}-${hex.toUpperCase()}`;
}

export async function verifyMidtransSignature(body, serverKey) {
    if (!body || typeof body !== "object" || !serverKey) return false;
    const raw = `${body.order_id ?? ""}${body.status_code ?? ""}${body.gross_amount ?? ""}${serverKey}`;
    const expected = await sha512Hex(raw);
    return timingSafeEqualStr(expected, String(body.signature_key || "").toLowerCase());
}

export function isMidtransPaid(body) {
    if (!body || String(body.status_code || "") !== "200") return false;
    const status = String(body.transaction_status || "").toLowerCase();
    if (status === "settlement") return true;
    if (status === "capture" && String(body.fraud_status || "").toLowerCase() === "accept") return true;
    return false;
}

export async function checkProEntitlement(request, env, nowMs = Date.now()) {
    if (!env?.DB) return { active: false, reason: "no_db" };
    const rawToken = parseCookie(request.headers.get("Cookie") || "", PRO_COOKIE_NAME);
    if (!rawToken) return { active: false, reason: "no_cookie" };
    const session = await verifySessionToken(rawToken, sessionSecret(env));
    if (!session || !session.lid) return { active: false, reason: "invalid_cookie" };

    const row = await env.DB.prepare(
        "SELECT id, code_hint, plan, pro_until FROM licenses WHERE id = ?"
    ).bind(session.lid).first();
    if (!row || Number(row.pro_until) <= nowMs) {
        return { active: false, reason: "expired" };
    }

    const day = todayKey(nowMs);
    const usage = await env.DB.prepare(
        "SELECT req_count FROM usage_daily WHERE subject_key = ? AND day = ?"
    ).bind(`lic:${row.id}`, day).first();
    const used = usage ? Number(usage.req_count) : 0;

    return {
        active: true,
        licenseId: row.id,
        codeHint: row.code_hint,
        plan: row.plan,
        proUntil: Number(row.pro_until),
        usedToday: used,
        dailyLimit: PRO_DAILY_LIMIT,
        withinQuota: used < PRO_DAILY_LIMIT
    };
}

export async function incrementProUsage(env, licenseId, nowMs = Date.now()) {
    if (!env?.DB || !licenseId) return;
    const day = todayKey(nowMs);
    await env.DB.prepare(
        "INSERT INTO usage_daily (subject_key, day, req_count) VALUES (?, ?, 1) ON CONFLICT(subject_key, day) DO UPDATE SET req_count = req_count + 1"
    ).bind(`lic:${licenseId}`, day).run();
}

async function handleCheckout(request, env, originCheck, fetchImpl) {
    if (!env?.DB) return jsonResponse({ error: { message: "Database billing belum terkonfigurasi." } }, 503, originCheck);
    if (!env?.MIDTRANS_SERVER_KEY) return jsonResponse({ error: { message: "MIDTRANS_SERVER_KEY belum diatur di Cloudflare Secrets." } }, 503, originCheck);

    let body;
    try {
        body = await request.json();
    } catch {
        return jsonResponse({ error: { message: "Format JSON tidak valid." } }, 400, originCheck);
    }

    const plan = PLAN_CATALOG[body?.plan];
    if (!plan) return jsonResponse({ error: { message: "Paket tidak valid. Pilih daily, weekly, atau monthly." } }, 400, originCheck);
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    if (!isValidEmail(email)) return jsonResponse({ error: { message: "Format email tidak valid." } }, 400, originCheck);

    const nowMs = Date.now();
    const orderId = makeOrderId(nowMs);
    const auth = btoa(`${env.MIDTRANS_SERVER_KEY}:`);
    const finishUrl = `${new URL(request.url).origin}/pro?order_id=${encodeURIComponent(orderId)}`;
    const snapPayload = {
        transaction_details: { order_id: orderId, gross_amount: plan.amount },
        enabled_payments: ["other_qris", "gopay"],
        item_details: [{ id: `meteor-pro-${plan.id}`, price: plan.amount, quantity: 1, name: `Meteor Pro - ${plan.label}` }],
        callbacks: { finish: finishUrl }
    };
    if (email) snapPayload.customer_details = { email };

    let snapRes;
    try {
        snapRes = await fetchImpl(snapEndpoint(env), {
            method: "POST",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/json",
                Authorization: `Basic ${auth}`
            },
            body: JSON.stringify(snapPayload)
        });
    } catch {
        return jsonResponse({ error: { message: "Gagal menghubungi Midtrans." } }, 502, originCheck);
    }

    const snapData = await snapRes.json().catch(() => ({}));
    if (!snapRes.ok || !snapData?.token || !snapData?.redirect_url) {
        return jsonResponse({ error: { message: "Midtrans menolak pembuatan transaksi." } }, 502, originCheck);
    }

    await env.DB.prepare(
        "INSERT INTO payments (order_id, plan, amount, email, status, snap_token, redirect_url, created_at) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)"
    ).bind(orderId, plan.id, plan.amount, email || null, snapData.token, snapData.redirect_url, nowMs).run();

    return jsonResponse({ orderId, snapToken: snapData.token, redirectUrl: snapData.redirect_url, plan: plan.id, amount: plan.amount }, 201, originCheck);
}

async function handleWebhook(request, env) {
    if (!env?.DB || !env?.MIDTRANS_SERVER_KEY) {
        return new Response("Not configured", { status: 503 });
    }
    let body;
    try {
        body = await request.json();
    } catch {
        return new Response("Invalid JSON", { status: 400 });
    }
    const validSig = await verifyMidtransSignature(body, env.MIDTRANS_SERVER_KEY);
    if (!validSig) {
        return new Response("Invalid signature", { status: 403 });
    }

    const orderId = String(body.order_id || "");
    if (orderId.startsWith("payment_notif_test_")) {
        return new Response("OK", { status: 200 });
    }
    const payment = await env.DB.prepare(
        "SELECT order_id, plan, amount, email, status, license_id FROM payments WHERE order_id = ?"
    ).bind(orderId).first();
    if (!payment) {
        return new Response("Order not found", { status: 404 });
    }
    if (payment.status === "paid") {
        return new Response("OK", { status: 200 });
    }

    const plan = PLAN_CATALOG[payment.plan];
    if (!plan) return new Response("Invalid plan", { status: 400 });

    if (isMidtransPaid(body)) {
        const paidGross = Math.round(Number(body.gross_amount));
        if (paidGross !== plan.amount) {
            return new Response("Amount mismatch", { status: 400 });
        }
        const nowMs = Date.now();
        const code = generateLicenseCode();
        const codeHash = await sha256Hex(code);
        const codeHint = maskLicenseCode(code);
        const licenseId = crypto.randomUUID();
        const proUntil = nowMs + plan.durationMs;

        await env.DB.batch([
            env.DB.prepare(
                "INSERT INTO licenses (id, code_hash, code_hint, email, plan, pro_until, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
            ).bind(licenseId, codeHash, codeHint, payment.email || null, plan.id, proUntil, nowMs),
            env.DB.prepare(
                "UPDATE payments SET status = 'paid', payment_type = ?, license_id = ?, issued_code_enc = ?, paid_at = ? WHERE order_id = ? AND status != 'paid'"
            ).bind(String(body.payment_type || "qris"), licenseId, code, nowMs, orderId)
        ]);
        return new Response("OK", { status: 200 });
    }

    const txStatus = String(body.transaction_status || "").toLowerCase();
    if (txStatus === "expire" || txStatus === "cancel" || txStatus === "deny") {
        const mapped = txStatus === "expire" ? "expired" : "failed";
        await env.DB.prepare(
            "UPDATE payments SET status = ?, payment_type = ? WHERE order_id = ? AND status = 'pending'"
        ).bind(mapped, String(body.payment_type || ""), orderId).run();
    }
    return new Response("OK", { status: 200 });
}

async function handleOrderStatus(request, env, originCheck, url) {
    if (!env?.DB) return jsonResponse({ error: { message: "Database billing belum terkonfigurasi." } }, 503, originCheck);
    const orderId = String(url.searchParams.get("orderId") || "").trim();
    if (!orderId) return jsonResponse({ error: { message: "orderId wajib diisi." } }, 400, originCheck);

    const payment = await env.DB.prepare(
        "SELECT p.order_id, p.plan, p.amount, p.status, p.license_id, p.issued_code_enc, l.pro_until, l.code_hint FROM payments p LEFT JOIN licenses l ON p.license_id = l.id WHERE p.order_id = ?"
    ).bind(orderId).first();
    if (!payment) return jsonResponse({ error: { message: "Transaksi tidak ditemukan." } }, 404, originCheck);

    if (payment.status !== "paid" || !payment.license_id) {
        return jsonResponse({ orderId: payment.order_id, status: payment.status, plan: payment.plan, amount: payment.amount }, 200, originCheck);
    }

    const nowMs = Date.now();
    const maxAgeSec = Math.max(60, Math.floor((Number(payment.pro_until) - nowMs) / 1000));
    const token = await signSessionToken({ lid: payment.license_id, exp: Number(payment.pro_until) }, sessionSecret(env));
    const codeOnce = payment.issued_code_enc || null;
    if (codeOnce) {
        await env.DB.prepare("UPDATE payments SET issued_code_enc = NULL WHERE order_id = ?").bind(orderId).run();
    }

    return jsonResponse(
        {
            orderId: payment.order_id,
            status: "paid",
            plan: payment.plan,
            proUntil: Number(payment.pro_until),
            codeHint: payment.code_hint,
            licenseCode: codeOnce
        },
        200,
        originCheck,
        { "Set-Cookie": buildCookieHeader(token, maxAgeSec, request.url) }
    );
}

async function handleActivate(request, env, originCheck) {
    if (!env?.DB) return jsonResponse({ error: { message: "Database billing belum terkonfigurasi." } }, 503, originCheck);
    let body;
    try {
        body = await request.json();
    } catch {
        return jsonResponse({ error: { message: "Format JSON tidak valid." } }, 400, originCheck);
    }
    const code = normalizeLicenseCode(body?.code);
    if (!code || !code.startsWith("MTR-")) {
        return jsonResponse({ error: { message: "Format kode lisensi tidak valid (contoh: MTR-XXXX-XXXX-XXXX)." } }, 400, originCheck);
    }
    const codeHash = await sha256Hex(code);
    const lic = await env.DB.prepare(
        "SELECT id, code_hint, plan, pro_until FROM licenses WHERE code_hash = ?"
    ).bind(codeHash).first();
    if (!lic) return jsonResponse({ error: { message: "Kode lisensi tidak ditemukan." } }, 404, originCheck);

    const nowMs = Date.now();
    if (Number(lic.pro_until) <= nowMs) {
        return jsonResponse({ error: { message: "Masa aktif kode lisensi sudah berakhir." } }, 403, originCheck);
    }

    const maxAgeSec = Math.max(60, Math.floor((Number(lic.pro_until) - nowMs) / 1000));
    const token = await signSessionToken({ lid: lic.id, exp: Number(lic.pro_until) }, sessionSecret(env));
    return jsonResponse(
        {
            active: true,
            plan: lic.plan,
            codeHint: lic.code_hint,
            proUntil: Number(lic.pro_until)
        },
        200,
        originCheck,
        { "Set-Cookie": buildCookieHeader(token, maxAgeSec, request.url) }
    );
}

export async function handleBillingRequest(request, env, url, fetchImpl = fetch) {
    if (url.pathname === "/api/billing/webhook") {
        if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405 });
        return handleWebhook(request, env);
    }

    const originCheck = isAllowedOrigin(request, env);
    if (request.method === "OPTIONS") {
        if (!originCheck.allowed) return new Response(null, { status: 403 });
        return new Response(null, { status: 204, headers: corsHeaders(originCheck) });
    }
    if (!originCheck.allowed) {
        return jsonResponse({ error: { message: "Origin tidak diizinkan." } }, 403, originCheck);
    }

    if (url.pathname === "/api/billing/checkout" && request.method === "POST") {
        return handleCheckout(request, env, originCheck, fetchImpl);
    }
    if (url.pathname === "/api/billing/order-status" && request.method === "GET") {
        return handleOrderStatus(request, env, originCheck, url);
    }
    if (url.pathname === "/api/billing/activate" && request.method === "POST") {
        return handleActivate(request, env, originCheck);
    }
    if (url.pathname === "/api/billing/me" && request.method === "GET") {
        const status = await checkProEntitlement(request, env);
        return jsonResponse(status, 200, originCheck);
    }
    return jsonResponse({ error: { message: "Endpoint billing tidak ditemukan." } }, 404, originCheck);
}

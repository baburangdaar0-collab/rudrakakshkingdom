// Rudraksha Kingdom backend: one file (no other folders needed).
const crypto = require("crypto");
const __db = (function () { const module = { exports: {} };
// Minimal Upstash Redis (REST) client. Works with the Vercel Marketplace integration
// (KV_REST_API_URL / KV_REST_API_TOKEN) or plain Upstash (UPSTASH_REDIS_REST_URL / _TOKEN).
const URL_ = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function cmd(...args) {
  if (!URL_() || !TOKEN()) throw new Error("Database is not connected (missing Redis environment variables)");
  const r = await fetch(URL_(), {
    method: "POST",
    headers: { Authorization: "Bearer " + TOKEN(), "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || "Database error " + r.status);
  return j.result;
}
const toObj = (arr) => { const o = {}; for (let i = 0; i < (arr || []).length; i += 2) o[arr[i]] = arr[i + 1]; return o; };
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };

module.exports = { cmd, toObj, parse, configured: () => !!(URL_() && TOKEN()) };

return module.exports; })();
const { cmd, toObj, parse, configured } = __db;
const A = (function () { const module = { exports: {} };
const crypto = require("crypto");

const secret = () => {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET is not set (use a random string of 32+ characters)");
  return s;
};
const b64 = (b) => Buffer.from(b).toString("base64url");
const mac = (data) => crypto.createHmac("sha256", secret()).update(data).digest("base64url");

function sign(payload, maxAgeSec) {
  const body = b64(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + maxAgeSec }));
  return body + "." + mac(body);
}
function verify(token) {
  if (!token || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  const good = mac(body);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    return p.exp > Date.now() / 1000 ? p : null;
  } catch { return null; }
}
function cookies(req) {
  const o = {};
  (req.headers.cookie || "").split(";").forEach((c) => {
    const i = c.indexOf("=");
    if (i > 0) o[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim());
  });
  return o;
}
function setCookie(req, res, name, value, maxAge) {
  const secure = (req.headers["x-forwarded-proto"] || "").includes("https") ? "; Secure" : "";
  const c = `${name}=${encodeURIComponent(value)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
  const prev = res.getHeader("Set-Cookie");
  res.setHeader("Set-Cookie", prev ? [].concat(prev, c) : [c]);
}
const sessions = (req) => {
  const c = cookies(req);
  const a = verify(c.rk_a), u = verify(c.rk_u);
  return { admin: !!(a && a.r === "admin"), user: u && u.r === "user" ? u : null };
};

function hashPassword(pw, salt = crypto.randomBytes(16).toString("hex")) {
  return { salt, hash: crypto.scryptSync(pw, salt, 32).toString("hex") };
}
function checkPassword(pw, salt, hash) {
  const h = crypto.scryptSync(pw, salt, 32);
  const g = Buffer.from(hash, "hex");
  return h.length === g.length && crypto.timingSafeEqual(h, g);
}
const safeEq = (a, b) => {
  const x = crypto.createHash("sha256").update(String(a)).digest();
  const y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
const userId = (email) => crypto.createHash("sha256").update(String(email).toLowerCase()).digest("hex").slice(0, 16);

module.exports = { sign, verify, cookies, setCookie, sessions, hashPassword, checkPassword, safeEq, userId };

return module.exports; })();

const send = (res, code, obj) => { res.statusCode = code; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify(obj)); };
const str = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
const clamp = (n, a, b) => Math.min(b, Math.max(a, Math.round(+n) || a));
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STATUS = ["Awaiting payment", "New", "Confirmed", "Shipped", "Delivered", "Cancelled"];
const ONLINE = "Pay online (UPI, cards, netbanking)";
const PAY = ["Cash on delivery", "UPI (details sent on WhatsApp)", "Bank transfer (details sent on WhatsApp)", ONLINE];
const KID = () => String(process.env.RAZORPAY_KEY_ID || "").trim().replace(/^["']|["']$/g, "");
const KSEC = () => String(process.env.RAZORPAY_KEY_SECRET || "").trim().replace(/^["']|["']$/g, "");
const SITE_URL = () => String(process.env.SITE_URL || "https://www.rudrakshkingdom.in").trim().replace(/\/+$/, "");
const siteHost = () => new URL(SITE_URL()).hostname.toLowerCase();
const reqHost = (req) => String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].split(":")[0].trim().toLowerCase();
// Live Razorpay keys are only valid for the registered website. Refuse to start a live payment from any other host.
const wrongHostForLive = (req) => KID().startsWith("rzp_live_") && reqHost(req) !== siteHost();
const VERSION = "pay-3";
const RZP_BASE = () => process.env.RAZORPAY_API_BASE || "https://api.razorpay.com/v1";
const rzpReady = () => !!(KID() && KSEC());
async function rzp(path, method, body) {
  const auth = Buffer.from(KID() + ":" + KSEC()).toString("base64");
  const r = await fetch(RZP_BASE() + path, { method, headers: { Authorization: "Basic " + auth, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.description) || "Razorpay error " + r.status);
  return j;
}
const rzpSig = (orderId, paymentId) => crypto.createHmac("sha256", KSEC()).update(orderId + "|" + paymentId).digest("hex");
async function confirmByPayment(order, pid) {
  if (!order || !order.payment || order.payment.paid || !/^pay_[A-Za-z0-9]+$/.test(pid || "")) return order;
  const p = await rzp("/payments/" + pid, "GET");
  if (p.order_id === order.payment.rzpOrderId && ["captured", "authorized"].includes(p.status) && p.amount === order.total * 100) return markPaid(order, p.id);
  return order;
}
async function reconcile(order) {
  if (!order || !order.payment || order.payment.paid || !order.payment.rzpOrderId) return order;
  const r = await rzp("/orders/" + order.payment.rzpOrderId + "/payments", "GET");
  const p = (r.items || []).find((x) => ["captured", "authorized"].includes(x.status) && x.amount === order.total * 100);
  if (p) return markPaid(order, p.id);
  order.payment.checkedAt = Date.now();
  await cmd("HSET", "rk:orders", order.id, JSON.stringify(order));
  return order;
}
async function markPaid(order, paymentId) {
  if (order.payment && order.payment.paid) return order;
  order.payment = { ...(order.payment || {}), provider: "razorpay", paid: true, paymentId, paidAt: Date.now() };
  order.pay = "Paid online (Razorpay)";
  if (order.status === "Awaiting payment") order.status = "New";
  await cmd("HSET", "rk:orders", order.id, JSON.stringify(order));
  return order;
}

async function limit(req, key, max, win) {
  const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "local";
  const k = `rk:rl:${key}:${ip}`;
  const n = await cmd("INCR", k);
  if (n === 1) await cmd("EXPIRE", k, win);
  return n <= max;
}
const products = async () => {
  const o = toObj(await cmd("HGETALL", "rk:products"));
  Object.keys(o).forEach((k) => (o[k] = parse(o[k]) || {}));
  return o;
};
const packsOf = (d) => !d.combo ? [] : String(d.packs || "").split("\n").map((l) => l.split("|").map((z) => z.trim())).filter((a) => a[0] && +a[1] > 0).map((a) => ({ p: +a[1] }));
const addonOf = (d) => { const a = String(d.addon || "").split("|").map((z) => z.trim()); return a[0] && +a[1] > 0 ? { p: +a[1] } : null; };
function resolve(key, P) {
  if (key.startsWith("addon:")) { const d = P[key.slice(6)], a = d && addonOf(d); return a ? { price: a.p, base: key.slice(6), addon: true } : null; }
  const [id, pi] = key.split("@"), d = P[id];
  if (!d || d.deleted || d.hidden) return null;
  let price = +d.price || 0;
  if (pi != null) { const pk = packsOf(d)[+pi]; if (!pk) return null; price = pk.p; }
  return price > 0 ? { price, base: id, stock: d.stock == null || d.stock === "" ? null : +d.stock } : null;
}
function setUserCookie(req, res, e, n) { A.setCookie(req, res, "rk_u", A.sign({ r: "user", e, n, u: A.userId(e) }, 30 * 86400), 30 * 86400); }

module.exports = async function handler(req, res) {
  try {
    const url = new URL(req.url, "http://x");
    const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
    let route = parts[0] || "", sub = parts[1] || "";
    if (route.startsWith("pay-")) { sub = route.slice(4); route = "pay"; } // /api/pay-verify, /api/pay-status ... (also accepts /api/pay/verify)
    const M = req.method;
    let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } } b = b || {};
    if (M !== "GET" && M !== "HEAD" && !/application\/json/.test(req.headers["content-type"] || "")) return send(res, 415, { ok: false, error: "Send JSON" });

    if (route === "config") return send(res, 200, { ok: true, db: configured(), googleClientId: process.env.GOOGLE_CLIENT_ID || "", razorpay: rzpReady(), siteUrl: SITE_URL(), v: VERSION });
    const S = A.sessions(req);

    if (route === "me") return send(res, 200, { ok: true, admin: S.admin, user: S.user ? { id: S.user.u, name: S.user.n, email: S.user.e } : null });

    if (route === "catalog" && M === "GET") return send(res, 200, { ok: true, products: await products() });

    if (route === "img" && M === "GET") {
      const id = url.searchParams.get("id") || "";
      if (!/^[a-f0-9]{24}$/.test(id)) return send(res, 400, { ok: false });
      const v = await cmd("GET", "rk:img:" + id), m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(v || "");
      if (!m) return send(res, 404, { ok: false });
      res.statusCode = 200; res.setHeader("Content-Type", m[1]); res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      return res.end(Buffer.from(m[2], "base64"));
    }

    if (route === "auth" && M === "POST") {
      const a = b.a;
      if (a === "logout") { A.setCookie(req, res, "rk_a", "", 0); A.setCookie(req, res, "rk_u", "", 0); return send(res, 200, { ok: true }); }
      if (a === "logout-user") { A.setCookie(req, res, "rk_u", "", 0); return send(res, 200, { ok: true }); }
      if (a === "admin") {
        if (!(await limit(req, "adm", 8, 900))) return send(res, 429, { ok: false, error: "Too many attempts. Try again in 15 minutes." });
        const id = process.env.ADMIN_ID, pw = process.env.ADMIN_PASSWORD;
        if (!id || !pw) return send(res, 500, { ok: false, error: "ADMIN_ID and ADMIN_PASSWORD are not set in Vercel" });
        const ok1 = A.safeEq(str(b.id, 100).toLowerCase(), id.toLowerCase()), ok2 = A.safeEq(String(b.password || ""), pw);
        if (!(ok1 && ok2)) return send(res, 401, { ok: false, error: "Wrong Login ID or password" });
        A.setCookie(req, res, "rk_a", A.sign({ r: "admin" }, 7 * 86400), 7 * 86400);
        return send(res, 200, { ok: true });
      }
      if (!(await limit(req, "usr", 20, 900))) return send(res, 429, { ok: false, error: "Too many attempts. Try again later." });
      if (a === "signup" || a === "login") {
        const email = str(b.email, 120).toLowerCase(), pw = String(b.password || "");
        if (!EMAIL.test(email) || pw.length < 6) return send(res, 400, { ok: false, error: "Enter a valid email and a password of at least 6 characters" });
        const cur = parse(await cmd("HGET", "rk:users", email));
        if (a === "signup") {
          if (cur) return send(res, 409, { ok: false, error: "An account with this email already exists" });
          const name = str(b.name, 60); if (!name) return send(res, 400, { ok: false, error: "Enter your name" });
          const h = A.hashPassword(pw);
          await cmd("HSET", "rk:users", email, JSON.stringify({ name, salt: h.salt, hash: h.hash, ts: Date.now() }));
          setUserCookie(req, res, email, name);
          return send(res, 200, { ok: true, user: { name, email } });
        }
        if (!cur || !cur.hash || !A.checkPassword(pw, cur.salt, cur.hash)) return send(res, 401, { ok: false, error: "Wrong email or password" });
        setUserCookie(req, res, email, cur.name);
        return send(res, 200, { ok: true, user: { name: cur.name, email } });
      }
      if (a === "google") {
        const cid = process.env.GOOGLE_CLIENT_ID;
        if (!cid) return send(res, 400, { ok: false, error: "Google sign-in is not configured" });
        const r = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(str(b.credential, 4000)));
        const t = await r.json().catch(() => ({}));
        if (!r.ok || t.aud !== cid || !(t.email_verified === true || t.email_verified === "true")) return send(res, 401, { ok: false, error: "Google sign-in failed" });
        const email = String(t.email).toLowerCase(), name = str(t.name || email, 60);
        if (!parse(await cmd("HGET", "rk:users", email))) await cmd("HSET", "rk:users", email, JSON.stringify({ name, google: true, ts: Date.now() }));
        setUserCookie(req, res, email, name);
        return send(res, 200, { ok: true, user: { name, email } });
      }
      return send(res, 400, { ok: false, error: "Unknown action" });
    }

    if (route === "product") {
      if (!S.admin) return send(res, 401, { ok: false, error: "Admin only" });
      const id = str(b.id, 60);
      if (!/^[a-z0-9-]{1,60}$/.test(id)) return send(res, 400, { ok: false, error: "Bad product id" });
      if (M === "POST") {
        if (!b.doc || typeof b.doc !== "object" || JSON.stringify(b.doc).length > 60000) return send(res, 400, { ok: false, error: "Bad product" });
        await cmd("HSET", "rk:products", id, JSON.stringify(b.doc));
        return send(res, 200, { ok: true });
      }
      if (M === "DELETE") { await cmd("HDEL", "rk:products", id); return send(res, 200, { ok: true }); }
    }

    if (route === "image" && M === "POST") {
      if (!S.admin) return send(res, 401, { ok: false, error: "Admin only" });
      const d = String(b.dataUrl || "");
      if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(d) || d.length > 900000) return send(res, 400, { ok: false, error: "Use a JPEG, PNG or WebP image under 650 KB" });
      const id = crypto.randomBytes(12).toString("hex");
      await cmd("SET", "rk:img:" + id, d);
      return send(res, 200, { ok: true, url: "/api/img?id=" + id });
    }

    if (route === "reviews") {
      if (M === "GET") {
        const ids = (await cmd("SMEMBERS", "rk:reviewers")) || [];
        const vals = ids.length ? await cmd("MGET", ...ids.map((i) => "rk:rev:" + i)) : [];
        return send(res, 200, { ok: true, reviews: ids.map((uid, i) => ({ uid, list: parse(vals[i]) || [] })) });
      }
      if (M === "POST") {
        const uid = str(b.uid, 16);
        if (!/^[a-f0-9]{16}$/.test(uid)) return send(res, 400, { ok: false, error: "Bad user" });
        if (!S.admin && !(S.user && S.user.u === uid)) return send(res, 401, { ok: false, error: "Please sign in to review" });
        if (!(await limit(req, "rev", 20, 600))) return send(res, 429, { ok: false, error: "Too many reviews, try later" });
        const now = Date.now();
        const list = (Array.isArray(b.list) ? b.list : []).slice(0, 50).map((r) => ({ p: str(r.p, 80), n: str(r.n, 60), r: clamp(r.r, 1, 5), t: str(r.t, 600), ts: Math.min(now, +r.ts || now) })).filter((r) => r.p && r.n && r.t);
        if (!list.length) { await cmd("DEL", "rk:rev:" + uid); await cmd("SREM", "rk:reviewers", uid); }
        else { await cmd("SET", "rk:rev:" + uid, JSON.stringify(list)); await cmd("SADD", "rk:reviewers", uid); }
        return send(res, 200, { ok: true });
      }
    }

    if (route === "order" && M === "POST") {
      if (!(await limit(req, "ord", 15, 600))) return send(res, 429, { ok: false, error: "Too many orders. Please try again shortly." });
      if (b.pay !== ONLINE) return send(res, 400, { ok: false, error: "Online payment is required. Please choose Pay online." });
      const c = b.customer || {}, cu = { name: str(c.name, 80), phone: str(c.phone, 10), email: str(c.email, 120), addr: str(c.addr, 300), city: str(c.city, 80), pin: str(c.pin, 6), note: str(c.note, 300) };
      if (!cu.name || !/^[0-9]{10}$/.test(cu.phone) || !cu.addr || !cu.city || !/^[0-9]{6}$/.test(cu.pin)) return send(res, 400, { ok: false, error: "Please check your name, phone, address, city and PIN" });
      const items = Array.isArray(b.items) ? b.items.slice(0, 30) : [];
      if (!items.length) return send(res, 400, { ok: false, error: "Your cart is empty" });
      const P = await products(), lines = [], need = {};
      for (const it of items) {
        const key = str(it.id, 100), qty = clamp(it.qty, 1, 20), r = resolve(key, P);
        if (!r) return send(res, 400, { ok: false, error: "An item in your cart is no longer available" });
        if (r.stock != null) need[r.base] = (need[r.base] || 0) + qty;
        lines.push({ id: key, name: str(it.name, 150) || key, qty, price: r.price });
      }
      for (const k of Object.keys(need)) { const st = P[k].stock; if (st !== null && st !== "" && need[k] > +st) return send(res, 409, { ok: false, error: "Sorry, only " + st + " left of an item in your cart" }); }
      const order = { id: "RK" + Date.now().toString(36).toUpperCase().slice(-6) + crypto.randomBytes(1).toString("hex").toUpperCase(), ts: Date.now(), status: "New", pay: PAY.includes(b.pay) ? b.pay : PAY[0], customer: cu, items: lines, total: lines.reduce((s, l) => s + l.price * l.qty, 0), uid: S.user ? S.user.u : "" };
      if (order.pay === ONLINE) {
        if (!rzpReady()) return send(res, 400, { ok: false, error: "Online payment is not enabled on this store yet" });
        if (wrongHostForLive(req)) return send(res, 400, { ok: false, error: "Online payment works only on " + SITE_URL() + ". Please open the store from that address." });
        const ro = await rzp("/orders", "POST", { amount: order.total * 100, currency: "INR", receipt: order.id, notes: { order: order.id } });
        order.status = "Awaiting payment";
        order.payment = { provider: "razorpay", rzpOrderId: ro.id, paid: false };
        await cmd("HSET", "rk:orders", order.id, JSON.stringify(order));
        return send(res, 200, { ok: true, id: order.id, total: order.total, rzp: { orderId: ro.id, amount: ro.amount, keyId: KID() } });
      }
      await cmd("HSET", "rk:orders", order.id, JSON.stringify(order));
      return send(res, 200, { ok: true, id: order.id, total: order.total });
    }

    if (route === "pay") {
      if (!rzpReady()) return send(res, 400, { ok: false, error: "Online payment is not enabled" });
      if (sub === "diag" && M === "GET") { // admin-only: shows what Razorpay says about recent online orders (no secrets)
        if (!S.admin) return send(res, 401, { ok: false, error: "Log in as admin first, then open this address again" });
        const out = { ok: true, version: VERSION, host: reqHost(req), siteHost: siteHost(), keyMode: KID().startsWith("rzp_live_") ? "live" : KID().startsWith("rzp_test_") ? "test" : "unknown", keyIdStart: KID().slice(0, 12) + "…", secretLength: KSEC().length, apiAuth: null, orders: [] };
        try { await rzp("/orders?count=1", "GET"); out.apiAuth = true; } catch (e) { out.apiAuth = false; out.apiError = String(e.message).slice(0, 160); }
        const all = Object.values(toObj(await cmd("HGETALL", "rk:orders"))).map(parse).filter((x) => x && x.payment).sort((x, y) => y.ts - x.ts).slice(0, 5);
        for (const o of all) {
          const row = { id: o.id, status: o.status, totalPaise: o.total * 100, rzpOrderId: o.payment.rzpOrderId, paid: !!o.payment.paid, razorpayPayments: [] };
          try { const r = await rzp("/orders/" + o.payment.rzpOrderId + "/payments", "GET"); row.razorpayPayments = (r.items || []).map((x) => ({ id: x.id, status: x.status, amount: x.amount, method: x.method, error: x.error_description || undefined })); } catch (e) { row.lookupError = String(e.message).slice(0, 160); }
          out.orders.push(row);
        }
        return send(res, 200, out);
      }
      if (sub === "verify" && M === "POST") {
        if (!(await limit(req, "pay", 30, 600))) return send(res, 429, { ok: false, error: "Too many attempts" });
        const oid = str(b.id, 40), ro = str(b.razorpay_order_id, 60), pid = str(b.razorpay_payment_id, 60), sig = str(b.razorpay_signature, 128);
        const order = parse(await cmd("HGET", "rk:orders", oid));
        if (!order || !order.payment || order.payment.rzpOrderId !== ro || !/^pay_/.test(pid)) return send(res, 400, { ok: false, error: "Payment does not match this order" });
        const want = rzpSig(ro, pid);
        if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) {
          let again = await confirmByPayment(order, pid).catch(() => order); // ask Razorpay directly before giving up
          if (!(again.payment && again.payment.paid)) again = await reconcile(order).catch(() => again);
          if (again.payment && again.payment.paid) return send(res, 200, { ok: true, id: order.id, total: order.total });
          return send(res, 400, { ok: false, error: "Payment could not be verified" });
        }
        await markPaid(order, pid);
        return send(res, 200, { ok: true, id: order.id, total: order.total });
      }
      if (sub === "status" && M === "POST") {
        if (!(await limit(req, "pst", 40, 600))) return send(res, 429, { ok: false, error: "Too many checks" });
        const order = parse(await cmd("HGET", "rk:orders", str(b.id, 40)));
        if (!order || !order.payment) return send(res, 404, { ok: false, error: "Order not found" });
        let o2 = await confirmByPayment(order, str(b.pid, 60)).catch(() => order);
        if (!(o2.payment && o2.payment.paid)) o2 = await reconcile(o2).catch(() => o2);
        return send(res, 200, { ok: true, id: o2.id, total: o2.total, paid: !!(o2.payment && o2.payment.paid) });
      }
      if (sub === "webhook" && M === "POST") {
        // Razorpay calls this after a payment. We never trust the body: we ask Razorpay's API directly.
        const ent = b.payload && b.payload.payment && b.payload.payment.entity;
        if (!ent || !/^pay_[A-Za-z0-9]+$/.test(ent.id || "")) return send(res, 200, { ok: true });
        const pay = await rzp("/payments/" + ent.id, "GET");
        if (!["captured", "authorized"].includes(pay.status) || !pay.order_id) return send(res, 200, { ok: true });
        const ro = await rzp("/orders/" + pay.order_id, "GET");
        const order = parse(await cmd("HGET", "rk:orders", str(ro.receipt, 40)));
        if (order && order.payment && order.payment.rzpOrderId === pay.order_id && pay.amount === order.total * 100) await markPaid(order, pay.id);
        return send(res, 200, { ok: true });
      }
    }

    if (route === "orders" && M === "GET") {
      if (!S.admin) return send(res, 401, { ok: false, error: "Admin only" });
      const o = toObj(await cmd("HGETALL", "rk:orders"));
      let list = Object.values(o).map(parse).filter(Boolean).sort((x, y) => y.ts - x.ts);
      if (rzpReady()) { // self-heal: confirm any unpaid online orders directly with Razorpay
        const now = Date.now();
        const due = list.filter((x) => x.status === "Awaiting payment" && x.payment && !x.payment.paid && now - x.ts < 3 * 86400000 && (!x.payment.checkedAt || now - x.payment.checkedAt > (process.env.RZP_RECHECK_MS ? +process.env.RZP_RECHECK_MS : 20000))).slice(0, 8);
        const done = await Promise.all(due.map((x) => reconcile(x).catch(() => x)));
        list = list.map((x) => done.find((d) => d.id === x.id) || x);
      }
      return send(res, 200, { ok: true, orders: list });
    }

    if (route === "order-status" && M === "POST") {
      if (!S.admin) return send(res, 401, { ok: false, error: "Admin only" });
      const id = str(b.id, 40), st = b.status;
      if (!STATUS.includes(st)) return send(res, 400, { ok: false, error: "Bad status" });
      const o = parse(await cmd("HGET", "rk:orders", id));
      if (!o) return send(res, 404, { ok: false, error: "Order not found" });
      o.status = st; o.sts = Date.now();
      await cmd("HSET", "rk:orders", id, JSON.stringify(o));
      return send(res, 200, { ok: true });
    }

    return send(res, 404, { ok: false, error: "Not found" });
  } catch (e) {
    return send(res, 500, { ok: false, error: String(e.message || e).slice(0, 200) });
  }
};

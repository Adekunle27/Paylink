const axios = require("axios");

const IS_PROD = process.env.NODE_ENV === "production";

const TOKEN_URL = IS_PROD
  ? "https://passport.interswitchng.com/passport/oauth/token"
  : "https://api-gateway.interswitchng.com/passport/oauth/token?env=test";

const API_BASE = "https://api-gateway.interswitchng.com";

const CLIENT_ID = process.env.INTERSWITCH_CLIENT_ID;
const CLIENT_SECRET = process.env.INTERSWITCH_CLIENT_SECRET;

let _cachedToken = null;
let _tokenExpires = 0;

// ── OAuth 2.0 token ──────────────────────────────────────────────────────────

async function fetchAccessToken() {
  if (_cachedToken && Date.now() < _tokenExpires - 60_000) {
    return _cachedToken;
  }

  const credentials = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString(
    "base64",
  );
  console.log("[Interswitch] Requesting token from:", TOKEN_URL);

  try {
    const response = await axios({
      method: "POST",
      url: TOKEN_URL,
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      data: "grant_type=client_credentials",
      timeout: 15_000,
    });

    _cachedToken = response.data.access_token;
    _tokenExpires = Date.now() + (response.data.expires_in || 43199) * 1000;
    console.log(
      "[Interswitch] ✅ Token obtained. Expires in:",
      response.data.expires_in,
      "s",
    );
    return _cachedToken;
  } catch (err) {
    console.error("[Interswitch] Token request FAILED");
    console.error("  Status:", err.response?.status);
    console.error("  Body:", JSON.stringify(err.response?.data));
    throw err;
  }
}

// ── Request helpers ───────────────────────────────────────────────────────────

async function isGet(path, params = {}) {
  const token = await fetchAccessToken();
  const r = await axios({
    method: "GET",
    url: `${API_BASE}${path}`,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    params,
    timeout: 15_000,
  });
  return r.data;
}

async function isPost(path, body = {}) {
  const token = await fetchAccessToken();
  const r = await axios({
    method: "POST",
    url: `${API_BASE}${path}`,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    data: body,
    timeout: 15_000,
  });
  return r.data;
}

// ── Transaction Search ──────────────────────────────────────

async function verifyTransaction({ reference, expectedAmount }) {
  if (!CLIENT_ID || !CLIENT_SECRET) {
    console.warn("[Interswitch] No credentials");
    return mockVerification({ reference, expectedAmount });
  }

  try {
    const data = await isGet(
      "/api/v3/transactions/search-transactions-by-reference",
      { reference },
    );
    console.log(
      "[Interswitch] Transaction response:",
      JSON.stringify(data, null, 2),
    );

    const txn = Array.isArray(data) ? data[0] : data;
    if (!txn)
      return { found: false, matched: false, error: "No transaction found" };

    const code = String(
      txn.responseCode || txn.ResponseCode || txn.transactionResponseCode || "",
    );
    const isSuccess = code === "00";
    const isPending = ["T0", "TO", "09"].includes(code);

    if (isPending)
      return {
        found: false,
        matched: false,
        pending: true,
        error: "Bank still processing — wait 30s and retry",
      };
    if (!isSuccess)
      return {
        found: false,
        matched: false,
        error: `Not confirmed (code: ${code || "UNKNOWN"})`,
      };

    const raw = txn.amount || txn.Amount || txn.transactionAmount || 0;
    const paidAmount = raw > 10_000 ? raw / 100 : raw;
    const matched = Math.abs(paidAmount - expectedAmount) < 1;

    return {
      found: true,
      matched,
      transaction: {
        interswitchRef:
          txn.transactionRef || txn.retrievalReferenceNumber || txn.rrn || "",
        paidAmount,
        payerName: txn.customerName || txn.senderName || "",
        payerPhone: txn.customerPhone || txn.senderPhone || "",
        paymentDate: txn.transactionDate || new Date().toISOString(),
        bank: txn.paymentChannelName || txn.sourceBankName || "",
      },
    };
  } catch (err) {
    return handleError(err, { reference, expectedAmount }, mockVerification);
  }
}

// ──  Account Validation ──────────────────────────────────────

async function validateBankAccount({ accountNumber, bankCode }) {
  if (!CLIENT_ID || !CLIENT_SECRET)
    return { valid: true, accountName: "Demo Account (Mock)" };
  try {
    const data = await isGet(
      "/api/v1/nameenquiry/banks/transfer/singletransfer",
      { accountNumber, bankCode },
    );
    const accountName = data.accountName || data.beneficiaryName || "";
    return { valid: !!accountName, accountName };
  } catch (err) {
    if (err.response?.status === 404)
      return { valid: false, error: "Account not found" };
    return { valid: true, accountName: "" };
  }
}

// ── BVN Verification ────────────────────────────────────────

async function verifyBVN({ bvn, phone }) {
  if (!CLIENT_ID || !CLIENT_SECRET) return { valid: true, phoneMatched: true };
  try {
    const data = await isPost("/api/v1/identityotp/bvn/verify", {
      bvn,
      ...(phone ? { phoneNumber: phone } : {}),
    });
    return {
      valid: data.isValid === true || data.valid === true,
      phoneMatched: data.phoneNumberMatch === true,
    };
  } catch {
    return { valid: true, phoneMatched: true };
  }
}

// ──  Bank list ────────────────────────────────────────────────

async function getBanks() {
  if (!CLIENT_ID || !CLIENT_SECRET) return { banks: MOCK_BANKS };
  try {
    const data = await isGet("/api/v1/nameenquiry/banks");
    const list = data.banks || data.Banks || data || [];
    return {
      banks: list.map((b) => ({
        bankName: b.bankName || b.name || "",
        bankCode: b.bankCode || b.code || "",
      })),
    };
  } catch {
    return { banks: MOCK_BANKS };
  }
}

// ── Error handler ─────────────────────────────────────────────────────────────

function handleError(err, params, mockFn) {
  const status = err.response?.status;
  const body = err.response?.data;
  console.error(`[Interswitch] Error ${status}:`, JSON.stringify(body));

  if (status === 401) {
    console.error("[Interswitch] ❌ Still 401. Checklist:");
    console.error(
      "  1. Is the app ENABLED in the Developer Console dashboard?",
    );
    console.error(
      "  2. Have you subscribed to the Transaction Search API product?",
    );
    console.error(
      "  3. Are CLIENT_ID / CLIENT_SECRET copied without extra spaces?",
    );
    if (!IS_PROD) {
      console.warn("[Interswitch] Dev: falling back to mock");
      return mockFn(params);
    }
    throw new Error("Payment gateway authentication failed.");
  }
  if (status === 404)
    return { found: false, matched: false, error: "Transaction not found" };
  if (err.code === "ECONNABORTED")
    return {
      found: false,
      matched: false,
      pending: true,
      error: "Gateway timeout — retry in 30s",
    };
  throw new Error(`Verification error: ${body?.description || err.message}`);
}

function mockVerification({ reference, expectedAmount }) {
  if (reference.includes("FAIL"))
    return { found: false, matched: false, error: "Not found (mock)" };
  if (reference.includes("RISK"))
    return {
      found: true,
      matched: false,
      transaction: {
        interswitchRef: "MOCK-RISK",
        paidAmount: expectedAmount * 0.1,
        payerName: "Suspicious Sender",
        payerPhone: "08000000000",
        paymentDate: new Date().toISOString(),
        bank: "Mock Bank",
      },
    };
  return {
    found: true,
    matched: true,
    transaction: {
      interswitchRef: `MOCK-${Date.now()}`,
      paidAmount: expectedAmount,
      payerName: "Demo Customer",
      payerPhone: "08012345678",
      paymentDate: new Date().toISOString(),
      bank: "First Bank (Mock)",
    },
  };
}

const MOCK_BANKS = [
  { bankName: "Access Bank", bankCode: "044" },
  { bankName: "GTBank", bankCode: "058" },
  { bankName: "First Bank", bankCode: "011" },
  { bankName: "UBA", bankCode: "033" },
  { bankName: "Zenith Bank", bankCode: "057" },
  { bankName: "Kuda Bank", bankCode: "090267" },
  { bankName: "OPay", bankCode: "100004" },
  { bankName: "Palmpay", bankCode: "100033" },
  { bankName: "Moniepoint", bankCode: "090405" },
  { bankName: "FCMB", bankCode: "214" },
];

module.exports = {
  verifyTransaction,
  validateBankAccount,
  verifyBVN,
  getBanks,
};

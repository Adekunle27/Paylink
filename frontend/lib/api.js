const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

function getToken() {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("paylink_token");
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.error || `Request failed: ${res.status}`);
  }

  return data;
}

// ── Auth ─────────────────────────────────────────────────────────────────────

export const api = {
  requestOTP: (phone, name, role) =>
    request("/auth/request-otp", {
      method: "POST",
      body: JSON.stringify({ phone, name, role }),
    }),

  verifyOTP: (phone, otp) =>
    request("/auth/verify-otp", {
      method: "POST",
      body: JSON.stringify({ phone, otp }),
    }),

  // ── Stores ─────────────────────────────────────────────────────────────

  createStore: (data) =>
    request("/stores/create", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  getMyStore: () => request("/stores/mine"),

  // ── Payment requests ────────────────────────────────────────────────────

  createPaymentRequest: (amount, description, demo_scenario) =>
    request("/payment-request/create", {
      method: "POST",
      body: JSON.stringify({ amount, description, demo_scenario }),
    }),

  getPaymentRequest: (reference) => request(`/payment-request/${reference}`),

  getStoreRequests: () => request("/payment-request/store/all"),

  // ── Payments ────────────────────────────────────────────────────────────

  verifyPayment: (reference_code, payer_phone, payer_name) =>
    request("/payment/verify", {
      method: "POST",
      body: JSON.stringify({ reference_code, payer_phone, payer_name }),
    }),

  getPaymentStatus: (reference) => request(`/payment/status/${reference}`),

  // ── Dashboard ────────────────────────────────────────────────────────────

  getAnalytics: () => request("/dashboard/analytics"),
};

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/router";
import { QRCodeSVG } from "qrcode.react";
import { supabase } from "../lib/supabase";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import StatusBadge from "../components/StatusBadge";

export default function Dashboard() {
  const router = useRouter();
  const { user, loading, logout, isTrader } = useAuth();

  const [store, setStore] = useState(null);
  const [requests, setRequests] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [activeTab, setActiveTab] = useState("new");
  const [toast, setToast] = useState(null); // { message, type }
  const toastTimer = useRef(null);

  // New payment form
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [currentRequest, setCurrentRequest] = useState(null);

  // Store setup
  const [storeName, setStoreName] = useState("");
  const [bankAccount, setBankAccount] = useState("");
  const [bankName, setBankName] = useState("");
  const [savingStore, setSavingStore] = useState(false);
  const [error, setError] = useState("");

  // ── Toast helper ──────────────────────────────────────────────────────────
  function showToast(message, type = "success") {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ message, type });
    toastTimer.current = setTimeout(() => setToast(null), 5000);
  }

  // ── Auth guard ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!loading && !user) router.push("/login");
    if (!loading && user && !isTrader) router.push("/");
  }, [user, loading, isTrader, router]);

  // ── Load store + data ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!user) return;
    async function load() {
      try {
        const { store } = await api.getMyStore();
        setStore(store);
        await loadRequests();
        const { stats } = await api.getAnalytics();
        setAnalytics(stats);
      } catch (err) {
        if (err.message.includes("No store")) setStore(null);
      }
    }
    load();
  }, [user]);

  const loadRequests = useCallback(async () => {
    try {
      const { requests } = await api.getStoreRequests();
      setRequests(requests || []);
    } catch {}
  }, []);

  // ── Supabase Realtime subscription ───────────────────────────────────────
  // Listens for payment_requests UPDATE events on this store.
  // When the buyer clicks "I've Paid" and verification completes,
  // the backend updates payment_requests.status → this fires instantly.
  useEffect(() => {
    if (!store) return;

    const channel = supabase
      .channel(`store-${store.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "payment_requests",
          filter: `store_id=eq.${store.id}`,
        },
        async (payload) => {
          const updated = payload.new;

          // Update the request in the live list
          setRequests((prev) =>
            prev.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)),
          );

          // Update the active request card if it's on screen
          setCurrentRequest((prev) =>
            prev?.id === updated.id ? { ...prev, ...updated } : prev,
          );

          // Fetch fraud details for the toast message
          let fraudReasons = [];
          if (updated.status === "risky") {
            try {
              const { data: txns } = await supabase
                .from("transactions")
                .select("id, risk_score, fraud_events(reason, confidence)")
                .eq("payment_request_id", updated.id)
                .order("created_at", { ascending: false })
                .limit(1);

              if (txns?.[0]?.fraud_events?.length) {
                fraudReasons = txns[0].fraud_events.map((e) => e.reason);
              }
            } catch {}
          }

          // Show toast notification
          if (updated.status === "paid") {
            showToast(
              `✅ Payment of ₦${parseFloat(updated.amount).toLocaleString()} verified!`,
              "success",
            );
          } else if (updated.status === "risky") {
            const reason = fraudReasons[0] || "Suspicious activity detected";
            showToast(`⚠️ Payment flagged — ${reason}`, "warning");
          }

          // Refresh analytics counter
          try {
            const { stats } = await api.getAnalytics();
            setAnalytics(stats);
          } catch {}
        },
      )
      .subscribe((status) => {
        console.log("[Realtime] Subscription status:", status);
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [store]);

  // ── Store setup ───────────────────────────────────────────────────────────
  async function handleCreateStore(e) {
    e.preventDefault();
    setSavingStore(true);
    setError("");
    try {
      const { store: newStore } = await api.createStore({
        store_name: storeName,
        bank_account: bankAccount,
        bank_name: bankName,
      });
      setStore(newStore);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingStore(false);
    }
  }

  // ── Create payment request ────────────────────────────────────────────────
  async function handleCreateRequest(e) {
    e.preventDefault();
    setError("");
    setCreating(true);
    try {
      const { paymentRequest, paymentLink } = await api.createPaymentRequest(
        parseFloat(amount),
        description,
      );
      setCurrentRequest({ ...paymentRequest, paymentLink });
      setAmount("");
      setDescription("");
      await loadRequests();
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  if (loading || !user) return <Spinner />;

  // ── No store → setup wizard ───────────────────────────────────────────────
  if (!store) {
    return (
      <div style={pageStyle}>
        <div
          style={{
            maxWidth: 480,
            margin: "0 auto",
            paddingTop: 60,
            padding: "60px 16px 0",
          }}
        >
          <h1
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 22,
              marginBottom: 8,
            }}
          >
            Set up your store
          </h1>
          <p
            style={{
              color: "var(--text-muted)",
              marginBottom: 32,
              fontSize: 14,
            }}
          >
            Add your store details so customers know where to send money.
          </p>
          <form onSubmit={handleCreateStore} style={cardStyle}>
            <Field
              label="Store name"
              value={storeName}
              onChange={setStoreName}
              placeholder="Mama Tunde Provisions"
              required
            />
            <Field
              label="Bank name"
              value={bankName}
              onChange={setBankName}
              placeholder="GTBank / First Bank..."
              required
            />
            <Field
              label="Account number"
              value={bankAccount}
              onChange={setBankAccount}
              placeholder="0123456789"
              required
            />
            {error && <p style={errStyle}>{error}</p>}
            <button type="submit" disabled={savingStore} style={primaryBtn}>
              {savingStore ? "Saving..." : "Create Store →"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div style={pageStyle}>
      {/* ── Toast notification ─────────────────────────────────────────── */}
      {toast && (
        <div
          style={{
            position: "fixed",
            top: 16,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 999,
            background: toast.type === "success" ? "#00C896" : "#F7A84F",
            color: "#000",
            fontWeight: 700,
            fontSize: 14,
            padding: "14px 24px",
            borderRadius: 8,
            boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
            animation: "slideDown 0.3s ease",
            maxWidth: "90vw",
            textAlign: "center",
            cursor: "pointer",
          }}
          onClick={() => setToast(null)}
        >
          {toast.message}
        </div>
      )}

      <style>{`
        @keyframes slideDown {
          from { opacity: 0; transform: translateX(-50%) translateY(-12px); }
          to   { opacity: 1; transform: translateX(-50%) translateY(0); }
        }
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50%       { opacity: 0.5; }
        }
      `}</style>

      {/* ── Header ────────────────────────────────────────────────────────── */}
      <header
        style={{
          background: "var(--bg-card)",
          borderBottom: "1px solid var(--border)",
          padding: "14px 20px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          position: "sticky",
          top: 0,
          zIndex: 100,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontWeight: 700,
              fontSize: 16,
            }}
          >
            Pay<span style={{ color: "var(--green)" }}>Link</span>
          </span>
          <span
            style={{
              background: "var(--bg)",
              border: "1px solid var(--border)",
              borderRadius: 4,
              padding: "2px 8px",
              fontSize: 11,
              color: "var(--text-muted)",
            }}
          >
            {store.store_name}
          </span>
          {/* Live indicator */}
          <span
            style={{
              display: "flex",
              alignItems: "center",
              gap: 4,
              fontSize: 11,
              color: "var(--green)",
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                background: "var(--green)",
                display: "inline-block",
                animation: "pulse 2s infinite",
              }}
            />
            LIVE
          </span>
        </div>
        <button
          onClick={logout}
          style={{
            background: "none",
            border: "none",
            color: "var(--text-muted)",
            fontSize: 13,
            cursor: "pointer",
          }}
        >
          Logout
        </button>
      </header>

      {/* ── Analytics bar ─────────────────────────────────────────────────── */}
      {analytics && (
        <div style={{ display: "flex", gap: 1, background: "var(--border)" }}>
          {[
            {
              label: "Verified",
              value: analytics.totalVerified,
              color: "var(--green)",
            },
            {
              label: "Flagged",
              value: analytics.totalRisky,
              color: "var(--amber)",
            },
            {
              label: `₦${(analytics.totalAmountVerified / 1000).toFixed(0)}k Processed`,
              value: null,
              color: "var(--blue)",
            },
          ].map((s, i) => (
            <div
              key={i}
              style={{
                flex: 1,
                background: "var(--bg-card)",
                padding: "10px 16px",
                borderLeft: `3px solid ${s.color}`,
              }}
            >
              <div
                style={{
                  fontSize: 18,
                  fontWeight: 700,
                  color: s.color,
                  fontFamily: "var(--font-mono)",
                }}
              >
                {s.value !== null ? s.value : ""}
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: "var(--text-muted)",
                  marginTop: 2,
                }}
              >
                {s.label}
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ maxWidth: 640, margin: "0 auto", padding: "20px 16px" }}>
        {/* ── Tabs ────────────────────────────────────────────────────────── */}
        <div
          style={{
            display: "flex",
            gap: 2,
            marginBottom: 20,
            background: "var(--bg-card)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            padding: 4,
          }}
        >
          {[
            { key: "new", label: "+ New Request" },
            { key: "history", label: "📋 History" },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              style={{
                flex: 1,
                padding: "10px",
                borderRadius: 6,
                border: "none",
                background:
                  activeTab === tab.key ? "var(--bg-elevated)" : "transparent",
                color:
                  activeTab === tab.key ? "var(--text)" : "var(--text-muted)",
                fontWeight: 600,
                fontSize: 14,
                cursor: "pointer",
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── New request tab ──────────────────────────────────────────────── */}
        {activeTab === "new" && (
          <div>
            <form onSubmit={handleCreateRequest} style={cardStyle}>
              <h2
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: 16,
                  marginBottom: 20,
                }}
              >
                Request Payment
              </h2>
              <label style={labelStyle}>Amount (₦)</label>
              <input
                type="number"
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                required
                style={{
                  ...inputStyle,
                  fontSize: 24,
                  fontFamily: "var(--font-mono)",
                }}
              />
              <label style={labelStyle}>Description (optional)</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. 2 bags of rice"
                style={inputStyle}
              />
              {error && <p style={errStyle}>{error}</p>}
              <button type="submit" disabled={creating} style={primaryBtn}>
                {creating ? "Generating..." : "Generate Payment Request →"}
              </button>
            </form>

            {/* Active request card */}
            {currentRequest && (
              <ActiveRequestCard request={currentRequest} store={store} />
            )}
          </div>
        )}

        {/* ── History tab ──────────────────────────────────────────────────── */}
        {activeTab === "history" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {requests.length === 0 && (
              <p
                style={{
                  color: "var(--text-muted)",
                  textAlign: "center",
                  paddingTop: 40,
                  fontSize: 14,
                }}
              >
                No payment requests yet.
              </p>
            )}
            {requests.map((r) => (
              <HistoryCard key={r.id} request={r} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Active Request Card ────────────────────────────────────────────────────────

function ActiveRequestCard({ request, store }) {
  const [fraudDetails, setFraudDetails] = useState(null);
  const [loadingFraud, setLoadingFraud] = useState(false);

  // Fetch fraud reasons when status turns risky
  useEffect(() => {
    if (request.status !== "risky") {
      setFraudDetails(null);
      return;
    }
    setLoadingFraud(true);
    supabase
      .from("transactions")
      .select(
        "id, risk_score, risk_label, payer_name, payer_phone, attempt_count, fraud_events(reason, confidence)",
      )
      .eq("payment_request_id", request.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .single()
      .then(({ data }) => {
        setFraudDetails(data);
        setLoadingFraud(false);
      })
      .catch(() => setLoadingFraud(false));
  }, [request.id, request.status]);

  const paymentLink =
    request.paymentLink ||
    (typeof window !== "undefined"
      ? `${window.location.origin}/pay/${request.reference_code}`
      : "");

  const isPending = request.status === "pending";
  const isVerified = request.status === "paid";
  const isRisky = request.status === "risky";

  return (
    <div style={{ ...cardStyle, marginTop: 16 }}>
      {/* Amount + status */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 16,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 12,
              color: "var(--text-muted)",
              marginBottom: 4,
            }}
          >
            PAYMENT REQUEST
          </div>
          <div
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 26,
              fontWeight: 700,
              color: "var(--green)",
            }}
          >
            ₦{parseFloat(request.amount).toLocaleString()}
          </div>
          {request.description && (
            <div
              style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}
            >
              {request.description}
            </div>
          )}
        </div>
        <StatusBadge status={request.status} />
      </div>

      {/* QR code — show while pending */}
      {isPending && (
        <>
          <div
            style={{
              textAlign: "center",
              margin: "16px 0",
              padding: 16,
              background: "white",
              borderRadius: "var(--radius)",
            }}
          >
            <QRCodeSVG value={paymentLink} size={180} level="H" />
          </div>
          <div
            style={{
              background: "var(--bg)",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius-sm)",
              padding: "10px 16px",
              textAlign: "center",
              marginBottom: 12,
            }}
          >
            <div
              style={{
                fontSize: 11,
                color: "var(--text-muted)",
                marginBottom: 4,
              }}
            >
              REFERENCE CODE
            </div>
            <div
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 22,
                fontWeight: 700,
                letterSpacing: 3,
              }}
            >
              {request.reference_code}
            </div>
          </div>
          <div
            style={{
              fontSize: 12,
              color: "var(--text-muted)",
              textAlign: "center",
              marginBottom: 8,
            }}
          >
            Bank:{" "}
            <strong style={{ color: "var(--text)" }}>{store.bank_name}</strong>
            {" — "}
            Account:{" "}
            <strong
              style={{ color: "var(--text)", fontFamily: "var(--font-mono)" }}
            >
              {store.bank_account}
            </strong>
          </div>
          {/* Waiting indicator */}
          <div
            style={{
              marginTop: 12,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              color: "var(--text-muted)",
              fontSize: 12,
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: "var(--blue)",
                display: "inline-block",
                animation: "pulse 1.5s infinite",
              }}
            />
            Waiting for payment confirmation...
          </div>
        </>
      )}

      {/* ✅ Verified */}
      {isVerified && (
        <div
          style={{
            background: "#00C89615",
            border: "1px solid var(--green)",
            borderRadius: "var(--radius)",
            padding: "20px 16px",
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: 40, marginBottom: 8 }}>✅</div>
          <div
            style={{
              fontWeight: 700,
              color: "var(--green)",
              fontSize: 18,
              marginBottom: 6,
            }}
          >
            Payment Verified
          </div>
          <div style={{ color: "var(--text-muted)", fontSize: 13 }}>
            Safe to release goods to the customer.
          </div>
        </div>
      )}

      {/* ⚠️ Risky — with detailed reasons */}
      {isRisky && (
        <div
          style={{
            background: "#F7A84F0D",
            border: "1px solid var(--amber)",
            borderRadius: "var(--radius)",
            padding: "16px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              marginBottom: 14,
            }}
          >
            <span style={{ fontSize: 24 }}>⚠️</span>
            <div>
              <div
                style={{ fontWeight: 700, color: "var(--amber)", fontSize: 16 }}
              >
                Payment Flagged as Risky
              </div>
              <div
                style={{
                  fontSize: 12,
                  color: "var(--text-muted)",
                  marginTop: 2,
                }}
              >
                Payment was received but our system detected suspicious
                activity. Do not release goods yet.
              </div>
            </div>
          </div>

          {/* Risk score */}
          {fraudDetails && (
            <>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  marginBottom: 14,
                }}
              >
                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginBottom: 4,
                    }}
                  >
                    <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                      RISK SCORE
                    </span>
                    <span
                      style={{
                        fontFamily: "var(--font-mono)",
                        fontWeight: 700,
                        color: riskColor(fraudDetails.risk_score),
                      }}
                    >
                      {fraudDetails.risk_score?.toFixed(0)}/100
                    </span>
                  </div>
                  <div
                    style={{
                      height: 6,
                      background: "var(--border)",
                      borderRadius: 3,
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        height: "100%",
                        width: `${fraudDetails.risk_score}%`,
                        background: riskColor(fraudDetails.risk_score),
                        borderRadius: 3,
                        transition: "width 0.6s ease",
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Payer info */}
              {(fraudDetails.payer_name || fraudDetails.payer_phone) && (
                <div
                  style={{
                    background: "var(--bg)",
                    borderRadius: "var(--radius-sm)",
                    padding: "10px 12px",
                    marginBottom: 12,
                  }}
                >
                  <div
                    style={{
                      fontSize: 11,
                      color: "var(--text-muted)",
                      marginBottom: 6,
                      letterSpacing: 1,
                    }}
                  >
                    PAYER DETAILS
                  </div>
                  {fraudDetails.payer_name && (
                    <InfoRow label="Name" value={fraudDetails.payer_name} />
                  )}
                  {fraudDetails.payer_phone && (
                    <InfoRow label="Phone" value={fraudDetails.payer_phone} />
                  )}
                  {fraudDetails.attempt_count > 1 && (
                    <InfoRow
                      label="Attempts"
                      value={`${fraudDetails.attempt_count} tries`}
                      highlight
                    />
                  )}
                </div>
              )}

              {/* Fraud reasons */}
              {fraudDetails.fraud_events?.length > 0 && (
                <div>
                  <div
                    style={{
                      fontSize: 11,
                      color: "var(--text-muted)",
                      marginBottom: 8,
                      letterSpacing: 1,
                    }}
                  >
                    WHY THIS WAS FLAGGED
                  </div>
                  <div
                    style={{ display: "flex", flexDirection: "column", gap: 6 }}
                  >
                    {fraudDetails.fraud_events.map((e, i) => (
                      <div
                        key={i}
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 8,
                          background: "var(--bg)",
                          borderRadius: "var(--radius-sm)",
                          padding: "8px 12px",
                          borderLeft: "3px solid var(--amber)",
                        }}
                      >
                        <span
                          style={{
                            color: "var(--amber)",
                            fontSize: 14,
                            marginTop: 1,
                          }}
                        >
                          ⚡
                        </span>
                        <div style={{ flex: 1 }}>
                          <div
                            style={{
                              fontSize: 13,
                              color: "var(--text)",
                              lineHeight: 1.5,
                            }}
                          >
                            {e.reason}
                          </div>
                          <div
                            style={{
                              fontSize: 11,
                              color: "var(--text-muted)",
                              marginTop: 2,
                            }}
                          >
                            Confidence: {(e.confidence * 100).toFixed(0)}%
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {loadingFraud && (
            <div
              style={{
                color: "var(--text-muted)",
                fontSize: 12,
                textAlign: "center",
                padding: 8,
              }}
            >
              Loading fraud analysis...
            </div>
          )}

          <div
            style={{
              marginTop: 14,
              fontSize: 12,
              color: "var(--amber)",
              fontWeight: 600,
              textAlign: "center",
            }}
          >
            ⚠️ Hold goods and contact the customer directly to resolve.
          </div>
        </div>
      )}
    </div>
  );
}

// ── History Card ──────────────────────────────────────────────────────────────

function HistoryCard({ request }) {
  const [expanded, setExpanded] = useState(false);
  const [fraudDetails, setFraudDetails] = useState(null);

  async function loadFraudDetails() {
    if (fraudDetails) {
      setExpanded((e) => !e);
      return;
    }
    if (request.status !== "risky" && request.status !== "paid") {
      setExpanded((e) => !e);
      return;
    }
    const { data } = await supabase
      .from("transactions")
      .select(
        "id, risk_score, risk_label, payer_name, payer_phone, attempt_count, fraud_events(reason, confidence)",
      )
      .eq("payment_request_id", request.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .single();
    setFraudDetails(data);
    setExpanded(true);
  }

  const txn = request.transactions?.[0];

  return (
    <div style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
      <button
        onClick={loadFraudDetails}
        style={{
          width: "100%",
          background: "none",
          border: "none",
          cursor: "pointer",
          padding: "14px 16px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10,
          textAlign: "left",
        }}
      >
        <div>
          <div
            style={{
              fontFamily: "var(--font-mono)",
              fontWeight: 700,
              fontSize: 16,
              color: "var(--text)",
            }}
          >
            ₦{parseFloat(request.amount).toLocaleString()}
          </div>
          <div
            style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}
          >
            {request.reference_code} ·{" "}
            {new Date(request.created_at).toLocaleDateString("en-NG", {
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
          </div>
          {request.description && (
            <div
              style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}
            >
              {request.description}
            </div>
          )}
          {txn?.payer_name && (
            <div
              style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 2 }}
            >
              Payer: {txn.payer_name}
            </div>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <StatusBadge status={request.status} />
          {(request.status === "risky" || request.status === "paid") && (
            <span style={{ color: "var(--text-muted)", fontSize: 12 }}>
              {expanded ? "▲" : "▼"}
            </span>
          )}
        </div>
      </button>

      {/* Expanded fraud details */}
      {expanded && fraudDetails && (
        <div
          style={{ borderTop: "1px solid var(--border)", padding: "14px 16px" }}
        >
          {/* Risk score bar */}
          {fraudDetails.risk_score > 0 && (
            <div style={{ marginBottom: 14 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  marginBottom: 4,
                }}
              >
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  RISK SCORE
                </span>
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: 12,
                    fontWeight: 700,
                    color: riskColor(fraudDetails.risk_score),
                  }}
                >
                  {fraudDetails.risk_score?.toFixed(0)}/100
                </span>
              </div>
              <div
                style={{
                  height: 4,
                  background: "var(--border)",
                  borderRadius: 2,
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${fraudDetails.risk_score}%`,
                    background: riskColor(fraudDetails.risk_score),
                    borderRadius: 2,
                  }}
                />
              </div>
            </div>
          )}

          {/* Payer info */}
          <div
            style={{
              background: "var(--bg)",
              borderRadius: "var(--radius-sm)",
              padding: "10px 12px",
              marginBottom: 12,
            }}
          >
            {fraudDetails.payer_name && (
              <InfoRow label="Payer name" value={fraudDetails.payer_name} />
            )}
            {fraudDetails.payer_phone && (
              <InfoRow label="Phone" value={fraudDetails.payer_phone} />
            )}
            {fraudDetails.attempt_count > 1 && (
              <InfoRow
                label="Attempts"
                value={`${fraudDetails.attempt_count} tries`}
                highlight={request.status === "risky"}
              />
            )}
          </div>

          {/* Fraud reasons */}
          {fraudDetails.fraud_events?.length > 0 ? (
            <div>
              <div
                style={{
                  fontSize: 11,
                  color: "var(--text-muted)",
                  marginBottom: 8,
                  letterSpacing: 1,
                }}
              >
                FRAUD SIGNALS
              </div>
              {fraudDetails.fraud_events.map((e, i) => (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    gap: 8,
                    padding: "8px 10px",
                    marginBottom: 6,
                    background: "var(--bg)",
                    borderRadius: "var(--radius-sm)",
                    borderLeft: "3px solid var(--amber)",
                  }}
                >
                  <span style={{ color: "var(--amber)" }}>⚡</span>
                  <div>
                    <div
                      style={{
                        fontSize: 13,
                        color: "var(--text)",
                        lineHeight: 1.5,
                      }}
                    >
                      {e.reason}
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: "var(--text-muted)",
                        marginTop: 2,
                      }}
                    >
                      Confidence: {(e.confidence * 100).toFixed(0)}%
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : request.status === "paid" ? (
            <div
              style={{
                fontSize: 12,
                color: "var(--green)",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <span>✅</span> No suspicious signals — clean transaction
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

// ── Small components ──────────────────────────────────────────────────────────

function InfoRow({ label, value, highlight }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        padding: "4px 0",
        borderBottom: "1px solid var(--border)",
      }}
    >
      <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{label}</span>
      <span
        style={{
          fontSize: 12,
          color: highlight ? "var(--amber)" : "var(--text)",
          fontWeight: highlight ? 700 : 500,
        }}
      >
        {value}
      </span>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  required,
  type = "text",
}) {
  return (
    <>
      <label style={labelStyle}>{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        style={inputStyle}
      />
    </>
  );
}

function Spinner() {
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "var(--bg)",
      }}
    >
      <div style={{ fontFamily: "var(--font-mono)", color: "var(--green)" }}>
        Loading...
      </div>
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function riskColor(score) {
  if (score >= 70) return "var(--red)";
  if (score >= 50) return "var(--amber)";
  return "var(--green)";
}

// ── Styles ────────────────────────────────────────────────────────────────────
const pageStyle = { minHeight: "100vh", background: "var(--bg)" };
const cardStyle = {
  background: "var(--bg-card)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  padding: 20,
};
const labelStyle = {
  display: "block",
  fontSize: 11,
  color: "var(--text-muted)",
  fontWeight: 600,
  marginBottom: 6,
  letterSpacing: 1,
  textTransform: "uppercase",
};
const inputStyle = {
  width: "100%",
  background: "var(--bg)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius-sm)",
  padding: "12px 14px",
  color: "var(--text)",
  fontSize: 16,
  marginBottom: 16,
  outline: "none",
};
const primaryBtn = {
  width: "100%",
  background: "var(--green)",
  color: "#000",
  border: "none",
  borderRadius: "var(--radius-sm)",
  padding: 14,
  fontSize: 15,
  fontWeight: 700,
  cursor: "pointer",
};
const errStyle = { color: "var(--red)", fontSize: 13, marginBottom: 16 };

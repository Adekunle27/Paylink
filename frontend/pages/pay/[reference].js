import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/router";
import Head from "next/head";
import { supabase } from "../../lib/supabase";
import { api } from "../../lib/api";
import StatusBadge from "../../components/StatusBadge";

export default function PayPage() {
  const router = useRouter();
  const { reference } = router.query;

  const [pr, setPr] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState(null); // final verdict

  // Polling fallback — if Realtime doesn't fire within 8s, poll manually
  const pollingInterval = useRef(null);
  const realtimeChannel = useRef(null);

  // ── Load payment request ──────────────────────────────────────────────────
  useEffect(() => {
    if (!reference) return;
    async function load() {
      try {
        const { paymentRequest } = await api.getPaymentRequest(reference);
        setPr(paymentRequest);
        // If already resolved (e.g. buyer reopened the link), show result immediately
        if (
          paymentRequest.status === "paid" ||
          paymentRequest.status === "risky"
        ) {
          setResult({
            status: paymentRequest.status.toUpperCase(),
            alreadyDone: true,
          });
        }
      } catch {
        setError("Payment request not found");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [reference]);

  // ── Subscribe to realtime after buyer submits ─────────────────────────────
  // We subscribe to changes on THIS specific payment_request row.
  // When the backend finishes verification, it updates status → fires here.
  function subscribeToStatus(prId) {
    // Clean up any existing subscription
    if (realtimeChannel.current) {
      supabase.removeChannel(realtimeChannel.current);
    }

    const channel = supabase
      .channel(`pay-status-${prId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "payment_requests",
          filter: `id=eq.${prId}`,
        },
        (payload) => {
          const { status, amount } = payload.new;

          if (
            status === "paid" ||
            status === "risky" ||
            status === "not_found"
          ) {
            stopPolling();
            setPr((prev) => ({ ...prev, ...payload.new }));
            setResult({
              status: status.toUpperCase(),
              message:
                status === "paid"
                  ? "✅ Payment confirmed! The seller has been notified."
                  : status === "risky"
                    ? "⚠️ Payment received but flagged for review. The seller will contact you."
                    : "❌ Payment not found yet. Please try again.",
              retryable: status === "not_found",
            });
            setVerifying(false);
          }
        },
      )
      .subscribe();

    realtimeChannel.current = channel;
  }

  // ── Polling fallback ──────────────────────────────────────────────────────
  // If Realtime doesn't deliver within ~8 seconds, we poll the status endpoint.
  // This handles cases where Supabase Realtime is slow or blocked.
  function startPolling(prId) {
    let attempts = 0;
    pollingInterval.current = setInterval(async () => {
      attempts++;
      try {
        const data = await api.getPaymentStatus(reference);
        if (
          data.status === "paid" ||
          data.status === "risky" ||
          data.status === "not_found"
        ) {
          stopPolling();
          setPr((prev) => ({ ...prev, status: data.status }));
          setResult({
            status: data.status.toUpperCase(),
            message:
              data.status === "paid"
                ? "✅ Payment confirmed! The seller has been notified."
                : data.status === "risky"
                  ? "⚠️ Payment received but flagged for review. The seller will contact you."
                  : "❌ Payment not found. Please try again.",
            retryable: data.status === "not_found",
          });
          setVerifying(false);
        }
      } catch {}

      // Give up polling after 90s — show timeout message
      if (attempts >= 18) {
        stopPolling();
        setVerifying(false);
        setResult({
          status: "TIMEOUT",
          message:
            "Verification is taking longer than expected. Please check with the seller or try again.",
          retryable: true,
        });
      }
    }, 5000); // poll every 5s
  }

  function stopPolling() {
    if (pollingInterval.current) {
      clearInterval(pollingInterval.current);
      pollingInterval.current = null;
    }
  }

  useEffect(() => {
    return () => {
      stopPolling();
      if (realtimeChannel.current)
        supabase.removeChannel(realtimeChannel.current);
    };
  }, []);

  // ── Submit verify ─────────────────────────────────────────────────────────
  async function handleVerify(e) {
    e.preventDefault();
    setError("");
    setVerifying(true);
    setSubmitted(true);

    try {
      // Subscribe to realtime BEFORE calling the API
      // so we never miss the status update
      if (pr?.id) {
        subscribeToStatus(pr.id);
        startPolling(pr.id);
      }

      const res = await api.verifyPayment(reference, phone, name);

      // If API returns synchronously (mock mode or instant), use that
      if (res.status === "PAID" || res.status === "RISKY") {
        stopPolling();
        setResult(res);
        setVerifying(false);
      } else if (res.status === "NOT_FOUND") {
        // Keep polling — bank might still process it
        setResult({
          status: "WAITING",
          message:
            res.message ||
            "Transfer not confirmed yet — we'll keep checking for 90 seconds.",
          retryable: false,
        });
      }
    } catch (err) {
      stopPolling();
      setVerifying(false);
      setError(err.message || "Something went wrong. Please try again.");
      setSubmitted(false);
    }
  }

  function handleRetry() {
    stopPolling();
    if (realtimeChannel.current)
      supabase.removeChannel(realtimeChannel.current);
    setResult(null);
    setSubmitted(false);
    setVerifying(false);
    setError("");
  }

  // ── Render ────────────────────────────────────────────────────────────────
  if (loading)
    return (
      <Screen>
        <Spinner />
      </Screen>
    );
  if (error && !pr)
    return (
      <Screen>
        <ErrorMsg message={error} />
      </Screen>
    );

  const store = pr?.stores;
  const amount = pr
    ? parseFloat(pr.amount).toLocaleString("en-NG", {
        minimumFractionDigits: 2,
      })
    : "";
  const isAlreadyDone = pr?.status === "paid" || pr?.status === "risky";

  return (
    <>
      <Head>
        <title>Pay ₦{amount} — PayLink Lite</title>
      </Head>

      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(8px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50%       { opacity: 0.4; }
        }
      `}</style>

      <Screen>
        {/* Store + amount header */}
        <div style={{ ...cardStyle, textAlign: "center", marginBottom: 12 }}>
          <div
            style={{
              fontSize: 11,
              color: "var(--text-muted)",
              marginBottom: 4,
              letterSpacing: 1,
            }}
          >
            PAYMENT TO
          </div>
          <div style={{ fontWeight: 700, fontSize: 20 }}>
            {store?.store_name}
          </div>
          {pr?.description && (
            <div
              style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}
            >
              {pr.description}
            </div>
          )}
          <div
            style={{
              fontSize: 36,
              fontWeight: 700,
              fontFamily: "var(--font-mono)",
              color: "var(--green)",
              margin: "14px 0 8px",
            }}
          >
            ₦{amount}
          </div>
          <StatusBadge status={pr?.status} />
        </div>

        {/* Bank details — show until verified */}
        {(pr?.status === "pending" || pr?.status === "not_found") && (
          <div style={{ ...cardStyle, marginBottom: 12 }}>
            <div
              style={{
                fontSize: 11,
                color: "var(--text-muted)",
                marginBottom: 10,
                fontWeight: 600,
                letterSpacing: 1,
              }}
            >
              SEND MONEY TO
            </div>
            <BankRow label="Bank" value={store?.bank_name} />
            <BankRow label="Account Number" value={store?.bank_account} mono />
            <BankRow label="Account Name" value={store?.users?.name} />
            <BankRow label="Amount" value={`₦${amount}`} mono highlight />
            <BankRow label="Reference" value={pr?.reference_code} mono />
          </div>
        )}

        {/* ── States ──────────────────────────────────────────────────────── */}

        {/* Already processed before the buyer arrived */}
        {isAlreadyDone && !result && (
          <ResultCard
            status={pr.status === "paid" ? "PAID" : "RISKY"}
            message={
              pr.status === "paid"
                ? "✅ This payment has already been verified."
                : "⚠️ This payment was flagged. Contact the seller."
            }
          />
        )}

        {/* Verification form */}
        {!submitted && !isAlreadyDone && pr?.status !== "expired" && (
          <div style={cardStyle}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 16 }}>
              After sending the money, tap below to confirm:
            </div>
            <form onSubmit={handleVerify}>
              <label style={labelStyle}>Your phone number</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="08012345678"
                required
                style={inputStyle}
              />
              <label style={labelStyle}>Your name (optional)</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Chukwuemeka Obi"
                style={inputStyle}
              />
              {error && (
                <p
                  style={{
                    color: "var(--red)",
                    fontSize: 13,
                    marginBottom: 12,
                  }}
                >
                  {error}
                </p>
              )}
              <button type="submit" style={primaryBtn}>
                ✅ I've Paid →
              </button>
            </form>
          </div>
        )}

        {/* Verifying / waiting */}
        {verifying && (
          <div
            style={{
              ...cardStyle,
              textAlign: "center",
              marginTop: 12,
              animation: "fadeIn 0.3s ease",
            }}
          >
            <div style={{ marginBottom: 16 }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: "50%",
                  border: "3px solid var(--border)",
                  borderTop: "3px solid var(--green)",
                  margin: "0 auto 16px",
                  animation: "spin 0.8s linear infinite",
                }}
              />
              <div style={{ fontWeight: 600, marginBottom: 6 }}>
                Confirming your payment...
              </div>
              <div
                style={{
                  fontSize: 13,
                  color: "var(--text-muted)",
                  lineHeight: 1.6,
                }}
              >
                We're checking with your bank. This usually takes a few seconds.
              </div>
            </div>
            {/* Live dots */}
            <div style={{ display: "flex", justifyContent: "center", gap: 6 }}>
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    background: "var(--green)",
                    animation: `pulse 1.2s ease ${i * 0.2}s infinite`,
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {/* Waiting (NOT_FOUND but still checking) */}
        {result?.status === "WAITING" && (
          <div
            style={{
              ...cardStyle,
              textAlign: "center",
              marginTop: 12,
              animation: "fadeIn 0.3s ease",
            }}
          >
            <div style={{ fontSize: 32, marginBottom: 10 }}>⏳</div>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>
              Waiting for your bank...
            </div>
            <div
              style={{
                fontSize: 13,
                color: "var(--text-muted)",
                lineHeight: 1.6,
              }}
            >
              Your transfer hasn't been confirmed yet. We're monitoring and will
              update automatically — no need to refresh.
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                gap: 6,
                marginTop: 16,
              }}
            >
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    background: "var(--blue)",
                    animation: `pulse 1.5s ease ${i * 0.3}s infinite`,
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {/* Final result */}
        {result && result.status !== "WAITING" && (
          <ResultCard
            status={result.status}
            message={result.message}
            retryable={result.retryable}
            onRetry={handleRetry}
          />
        )}

        {/* Expired */}
        {pr?.status === "expired" && (
          <div
            style={{
              ...cardStyle,
              textAlign: "center",
              color: "var(--text-muted)",
              fontSize: 14,
            }}
          >
            🕐 This payment link has expired. Ask the seller to create a new
            one.
          </div>
        )}
      </Screen>
    </>
  );
}

// ── Result card ───────────────────────────────────────────────────────────────

function ResultCard({ status, message, retryable, onRetry }) {
  const config = {
    PAID: {
      icon: "✅",
      color: "var(--green)",
      bg: "#00C89615",
      border: "var(--green)",
    },
    RISKY: {
      icon: "⚠️",
      color: "var(--amber)",
      bg: "#F7A84F15",
      border: "var(--amber)",
    },
    NOT_FOUND: {
      icon: "❌",
      color: "var(--red)",
      bg: "#FF5B6B15",
      border: "var(--red)",
    },
    TIMEOUT: {
      icon: "⏱️",
      color: "var(--text-muted)",
      bg: "transparent",
      border: "var(--border)",
    },
  }[status] || {
    icon: "ℹ️",
    color: "var(--blue)",
    bg: "transparent",
    border: "var(--border)",
  };

  return (
    <div
      style={{
        background: config.bg,
        border: `1px solid ${config.border}`,
        borderRadius: "var(--radius)",
        padding: 24,
        textAlign: "center",
        marginTop: 12,
        animation: "fadeIn 0.4s ease",
      }}
    >
      <div style={{ fontSize: 40, marginBottom: 12 }}>{config.icon}</div>
      <div
        style={{
          fontSize: 18,
          fontWeight: 700,
          color: config.color,
          marginBottom: 10,
        }}
      >
        {status}
      </div>
      <p style={{ fontSize: 14, color: "var(--text-muted)", lineHeight: 1.6 }}>
        {message}
      </p>
      {retryable && onRetry && (
        <button
          onClick={onRetry}
          style={{
            ...primaryBtn,
            background: "var(--blue)",
            color: "#fff",
            marginTop: 20,
          }}
        >
          ↩ Try Again
        </button>
      )}
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function Screen({ children }) {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--bg)",
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "28px 16px",
      }}
    >
      <div style={{ width: "100%", maxWidth: 440 }}>{children}</div>
    </div>
  );
}

function BankRow({ label, value, mono, highlight }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: "8px 0",
        borderBottom: "1px solid var(--border)",
      }}
    >
      <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{label}</span>
      <span
        style={{
          fontFamily: mono ? "var(--font-mono)" : "inherit",
          fontWeight: highlight ? 700 : 500,
          color: highlight ? "var(--green)" : "var(--text)",
          fontSize: 14,
        }}
      >
        {value || "—"}
      </span>
    </div>
  );
}

function Spinner() {
  return (
    <div
      style={{
        textAlign: "center",
        padding: 40,
        fontFamily: "var(--font-mono)",
        color: "var(--green)",
      }}
    >
      Loading...
    </div>
  );
}

function ErrorMsg({ message }) {
  return (
    <div style={{ textAlign: "center", padding: 40 }}>
      <div style={{ fontSize: 40, marginBottom: 12 }}>❌</div>
      <p style={{ color: "var(--red)", fontFamily: "var(--font-mono)" }}>
        {message}
      </p>
    </div>
  );
}

// Styles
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

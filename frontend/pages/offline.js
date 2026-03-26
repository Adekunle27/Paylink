export default function OfflinePage() {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#0A0D14",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        fontFamily: "'DM Sans', sans-serif",
        color: "#E8EAF0",
      }}
    >
      <div style={{ textAlign: "center", maxWidth: 360 }}>
        {/* Logo */}
        <div
          style={{
            fontFamily: "'Space Mono', monospace",
            fontSize: 28,
            fontWeight: 700,
            marginBottom: 32,
          }}
        >
          Pay<span style={{ color: "#00C896" }}>Link</span> Lite
        </div>

        {/* Icon */}
        <div style={{ fontSize: 64, marginBottom: 24 }}>📶</div>

        <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12 }}>
          You're offline
        </h1>

        <p
          style={{
            fontSize: 14,
            color: "#6B7280",
            lineHeight: 1.7,
            marginBottom: 28,
          }}
        >
          PayLink needs an internet connection to verify payments. Check your
          network and try again.
        </p>

        {/* Tips */}
        <div
          style={{
            background: "#0D1220",
            border: "1px solid #1E2538",
            borderRadius: 10,
            padding: "16px 20px",
            textAlign: "left",
            marginBottom: 28,
          }}
        >
          <div
            style={{
              fontSize: 12,
              color: "#4A5568",
              marginBottom: 10,
              letterSpacing: 1,
              fontWeight: 600,
            }}
          >
            WHILE YOU WAIT
          </div>
          {[
            "Turn off & on mobile data",
            "Move closer to your WiFi router",
            "Try switching between WiFi and data",
          ].map((tip, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "5px 0",
                fontSize: 13,
                color: "#9CA3AF",
              }}
            >
              <span style={{ color: "#00C896" }}>→</span> {tip}
            </div>
          ))}
        </div>

        <button
          onClick={() => window.location.reload()}
          style={{
            width: "100%",
            background: "#00C896",
            color: "#000",
            border: "none",
            borderRadius: 8,
            padding: "14px",
            fontSize: 15,
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          Try Again
        </button>
      </div>
    </div>
  );
}

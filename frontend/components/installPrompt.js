import { useState, useEffect } from "react";

export default function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [show, setShow] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    // Don't show if already running as installed PWA
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;

    if (isStandalone) {
      setIsInstalled(true);
      return;
    }

    // Don't show if user dismissed before
    const dismissed = localStorage.getItem("pwa-prompt-dismissed");
    if (dismissed) return;

    // Detect iOS (Safari)
    const ios =
      /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
    setIsIOS(ios);

    if (ios) {
      // Show iOS instructions after a short delay
      const t = setTimeout(() => setShow(true), 3000);
      return () => clearTimeout(t);
    }

    // Android / Chrome — listen for the install prompt event
    function onBeforeInstall(e) {
      e.preventDefault();
      setDeferredPrompt(e);
      setTimeout(() => setShow(true), 3000);
    }

    window.addEventListener("beforeinstallprompt", onBeforeInstall);

    // Hide if app gets installed
    window.addEventListener("appinstalled", () => {
      setShow(false);
      setIsInstalled(true);
    });

    return () =>
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  async function handleInstall() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") setShow(false);
    setDeferredPrompt(null);
  }

  function handleDismiss() {
    setShow(false);
    localStorage.setItem("pwa-prompt-dismissed", "1");
  }

  if (!show || isInstalled) return null;

  return (
    <>
      <style>{`
        @keyframes slideUp {
          from { transform: translateY(100%); opacity: 0; }
          to   { transform: translateY(0);    opacity: 1; }
        }
      `}</style>

      {/* Backdrop for iOS modal */}
      {isIOS && (
        <div
          onClick={handleDismiss}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            zIndex: 998,
          }}
        />
      )}

      <div
        style={{
          position: "fixed",
          bottom: isIOS ? "50%" : 0,
          left: isIOS ? "50%" : 0,
          right: isIOS ? "auto" : 0,
          transform: isIOS ? "translate(-50%, 50%)" : "none",
          width: isIOS ? "90vw" : "100%",
          maxWidth: isIOS ? 420 : "100%",
          zIndex: 999,
          background: "var(--bg-card)",
          border: "1px solid var(--border)",
          borderRadius: isIOS ? 16 : "16px 16px 0 0",
          padding: "20px 20px 32px",
          boxShadow: "0 -8px 40px rgba(0,0,0,0.5)",
          animation: "slideUp 0.35s ease",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {/* App icon */}
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 12,
                background: "var(--green)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: "var(--font-mono)",
                fontWeight: 700,
                fontSize: 16,
                color: "#000",
              }}
            >
              PL
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>PayLink Lite</div>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                Add to your home screen
              </div>
            </div>
          </div>
          <button
            onClick={handleDismiss}
            style={{
              background: "none",
              border: "none",
              color: "var(--text-muted)",
              fontSize: 22,
              cursor: "pointer",
              lineHeight: 1,
              padding: 4,
            }}
          >
            ×
          </button>
        </div>

        {/* Benefits */}
        <div
          style={{
            marginBottom: 20,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          {[
            { icon: "⚡", text: "Instant access — no app store needed" },
            { icon: "📶", text: "Works even on slow or no network" },
            {
              icon: "🔔",
              text: "Get notified the moment payment is confirmed",
            },
          ].map((b, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                fontSize: 13,
                color: "var(--text-muted)",
              }}
            >
              <span style={{ fontSize: 16 }}>{b.icon}</span>
              {b.text}
            </div>
          ))}
        </div>

        {/* Android install button */}
        {!isIOS && (
          <button
            onClick={handleInstall}
            style={{
              width: "100%",
              background: "var(--green)",
              color: "#000",
              border: "none",
              borderRadius: 10,
              padding: "14px",
              fontSize: 15,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            📲 Add to Home Screen
          </button>
        )}

        {/* iOS instructions */}
        {isIOS && (
          <div>
            <div
              style={{
                fontSize: 13,
                color: "var(--text-muted)",
                marginBottom: 14,
                lineHeight: 1.6,
              }}
            >
              To install PayLink on your iPhone or iPad:
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {[
                {
                  step: "1",
                  icon: "⬆️",
                  text: "Tap the Share button at the bottom of Safari",
                },
                {
                  step: "2",
                  icon: "➕",
                  text: 'Scroll down and tap "Add to Home Screen"',
                },
                {
                  step: "3",
                  icon: "✅",
                  text: 'Tap "Add" in the top right corner',
                },
              ].map((s) => (
                <div
                  key={s.step}
                  style={{ display: "flex", alignItems: "flex-start", gap: 12 }}
                >
                  <div
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: "50%",
                      background: "var(--green)",
                      color: "#000",
                      fontSize: 12,
                      fontWeight: 700,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    {s.step}
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      color: "var(--text)",
                      paddingTop: 4,
                      lineHeight: 1.5,
                    }}
                  >
                    <span style={{ marginRight: 6 }}>{s.icon}</span>
                    {s.text}
                  </div>
                </div>
              ))}
            </div>
            <button
              onClick={handleDismiss}
              style={{
                width: "100%",
                marginTop: 20,
                background: "var(--bg-elevated)",
                color: "var(--text)",
                border: "1px solid var(--border)",
                borderRadius: 10,
                padding: "12px",
                fontSize: 14,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Got it
            </button>
          </div>
        )}
      </div>
    </>
  );
}

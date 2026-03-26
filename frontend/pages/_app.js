import "../styles/globals.css";
import Head from "next/head";
import { AuthProvider } from "../lib/auth";
import InstallPrompt from "../components/InstallPrompt";

export default function App({ Component, pageProps }) {
  return (
    <AuthProvider>
      <Head>
        {/* Viewport — critical for mobile */}
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"
        />

        {/* PWA essentials */}
        <meta name="application-name" content="PayLink Lite" />
        <meta name="theme-color" content="#00C896" />
        <meta name="mobile-web-app-capable" content="yes" />
        <link rel="manifest" href="/manifest.json" />

        {/* iOS PWA support */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta
          name="apple-mobile-web-app-status-bar-style"
          content="black-translucent"
        />
        <meta name="apple-mobile-web-app-title" content="PayLink" />
        <link rel="apple-touch-icon" href="/icon-192.png" />
        <link rel="apple-touch-icon" sizes="192x192" href="/icon-192.png" />
        <link rel="apple-touch-icon" sizes="512x512" href="/icon-512.png" />

        {/* iOS splash — dark background matches app */}
        <meta name="apple-mobile-web-app-status-bar-style" content="black" />

        {/* Favicon */}
        <link rel="icon" type="image/png" sizes="32x32" href="/icon-192.png" />
        <link rel="icon" type="image/png" sizes="16x16" href="/icon-192.png" />

        {/* SEO / share */}
        <meta
          name="description"
          content="Instant payment verification & fake-alert prevention for traders"
        />
        <meta property="og:title" content="PayLink Lite" />
        <meta
          property="og:description"
          content="Confirm payments instantly. No fake alerts."
        />
        <meta property="og:type" content="website" />

        <title>PayLink Lite</title>
      </Head>

      <Component {...pageProps} />

      {/* PWA install prompt — appears after 3s if not already installed */}
      <InstallPrompt />
    </AuthProvider>
  );
}

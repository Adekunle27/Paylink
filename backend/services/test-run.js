require("dotenv").config();
const axios = require("axios");

async function findCorrectAuthUrl() {
  const clientId = process.env.INTERSWITCH_CLIENT_ID;
  const clientSecret = process.env.INTERSWITCH_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    console.log("❌ Missing keys in .env!");
    return;
  }

  console.log(
    "🔍 Testing Keys starting with:",
    clientId.substring(0, 15) + "...",
  );
  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString(
    "base64",
  );

  // The 3 possible Interswitch Test Authentication URLs
  const testUrls = [
    "https://api-gateway.interswitchng.com/passport/oauth/token?env=test",
    "https://sandbox.interswitchng.com/passport/oauth/token", // Common legacy test
    "https://passport.interswitchng.com/passport/oauth/token", // Sometimes new gateway uses live URL for test keys
  ];

  for (const url of testUrls) {
    console.log(`\n⏳ Knocking on: ${url}`);
    try {
      const response = await axios({
        method: "POST",
        url: url,
        headers: {
          Authorization: `Basic ${credentials}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        data: "grant_type=client_credentials",
        timeout: 10000,
      });

      console.log("✅ SUCCESS! We found the right URL.");
      console.log("🎟️ Token generated successfully.");
      console.log(
        "\n👉 Fix: Update the TOKEN_URL in your interswitch.js to use this URL.",
      );
      return;
    } catch (err) {
      console.log(
        "❌ REJECTED:",
        err.response?.data?.description || err.message,
      );
    }
  }

  console.log(
    "\n⚠️ All URLs failed. If you JUST copied these Test Keys, wait 10 minutes for Interswitch servers to sync and run this again.",
  );
}

findCorrectAuthUrl();

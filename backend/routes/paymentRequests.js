const express = require("express");
const QRCode = require("qrcode");
const supabase = require("../services/supabase");
const { requireAuth, requireTrader } = require("../middleware/auth");

const router = express.Router();

const USE_SIMULATOR = process.env.USE_SIMULATOR === "true";

function generateReference() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let ref = "PLT-";
  for (let i = 0; i < 8; i++)
    ref += chars[Math.floor(Math.random() * chars.length)];
  return ref;
}

/**
 * POST /payment-request/create
 * Body: { amount, description, demo_scenario? }

 */
router.post("/create", requireAuth, requireTrader, async (req, res, next) => {
  try {
    const { amount, description, demo_scenario } = req.body;

    if (!amount || isNaN(amount) || amount <= 0) {
      return res.status(400).json({ error: "Valid amount required" });
    }

    const { data: store } = await supabase
      .from("stores")
      .select("id, store_name, bank_account, bank_name")
      .eq("owner_id", req.user.id)
      .single();

    if (!store) {
      return res.status(400).json({ error: "Create a store first" });
    }

    // Generate clean reference — no scenario keywords
    let reference;
    let attempts = 0;
    do {
      reference = generateReference();
      attempts++;
      const { data: existing } = await supabase
        .from("payment_requests")
        .select("id")
        .eq("reference_code", reference)
        .single();
      if (!existing) break;
    } while (attempts < 5);

    // Only store demo_scenario when simulator is active
    const scenarioToStore =
      USE_SIMULATOR && demo_scenario ? demo_scenario : null;

    const { data: pr, error } = await supabase
      .from("payment_requests")
      .insert({
        store_id: store.id,
        amount: parseFloat(amount),
        description: description || null,
        reference_code: reference,
        status: "pending",
        demo_scenario: scenarioToStore,
        expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      })
      .select()
      .single();

    if (error) throw error;

    const paymentLink = `${process.env.FRONTEND_URL}/pay/${reference}`;
    const qrCodeDataUrl = await QRCode.toDataURL(paymentLink, {
      width: 300,
      margin: 2,
      color: { dark: "#000000", light: "#FFFFFF" },
    });

    // Don't expose demo_scenario in the response
    const { demo_scenario: _hidden, ...safePr } = pr;

    res.status(201).json({
      paymentRequest: {
        ...safePr,
        storeName: store.store_name,
        bankAccount: store.bank_account,
        bankName: store.bank_name,
      },
      qrCodeDataUrl,
      paymentLink,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /payment-request/:reference
 * Public — buyer page.
 */
router.get("/:reference", async (req, res, next) => {
  try {
    const { data: pr, error } = await supabase
      .from("payment_requests")
      .select(
        `
        id, store_id, amount, description, reference_code, status, expires_at, created_at,
        stores ( store_name, bank_account, bank_name, users ( name ) )
      `,
      )
      .eq("reference_code", req.params.reference.toUpperCase())
      .single();

    if (error || !pr)
      return res.status(404).json({ error: "Payment request not found" });

    if (new Date(pr.expires_at) < new Date() && pr.status === "pending") {
      await supabase
        .from("payment_requests")
        .update({ status: "expired" })
        .eq("id", pr.id);
      pr.status = "expired";
    }

    res.json({ paymentRequest: pr });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /payment-request/store/all
 */
router.get("/store/all", requireAuth, requireTrader, async (req, res, next) => {
  try {
    const { data: store } = await supabase
      .from("stores")
      .select("id")
      .eq("owner_id", req.user.id)
      .single();
    if (!store) return res.status(404).json({ error: "Store not found" });

    const { data: requests, error } = await supabase
      .from("payment_requests")
      .select(
        `
        id, amount, description, reference_code, status, created_at,
        transactions ( verified, risk_score, risk_label, payer_name, created_at )
      `,
      )
      .eq("store_id", store.id)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) throw error;
    res.json({ requests });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

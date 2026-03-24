const express = require("express");
const supabase = require("../services/supabase");
const { verifyTransaction } = require("../services/interswitch");
const { scoreTransaction } = require("../services/fraud");

const router = express.Router();

const USE_SIMULATOR = process.env.USE_SIMULATOR === "true";

router.post("/verify", async (req, res, next) => {
  try {
    const { reference_code, payer_phone, payer_name } = req.body;

    if (!reference_code || !payer_phone) {
      return res
        .status(400)
        .json({ error: "reference_code and payer_phone are required" });
    }

    const reference = reference_code.toUpperCase().trim();

    // ── Load payment request ───────────────────────
    const { data: pr, error: prErr } = await supabase
      .from("payment_requests")
      .select("*, stores(bank_account, bank_name, store_name, owner_id)")
      .eq("reference_code", reference)
      .single();

    if (prErr || !pr)
      return res.status(404).json({ error: "Payment request not found" });
    if (pr.status === "expired")
      return res.status(400).json({ error: "Payment link has expired" });
    if (pr.status === "paid")
      return res
        .status(400)
        .json({ error: "Already verified", status: "paid" });
    if (pr.status === "risky")
      return res
        .status(400)
        .json({ error: "Already flagged", status: "risky" });

    // ── Track attempt count ────────────────────────────────────────────────
    const { data: existingTxn } = await supabase
      .from("transactions")
      .select("id, attempt_count")
      .eq("payment_request_id", pr.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .single();

    const attemptCount = existingTxn ? existingTxn.attempt_count + 1 : 1;

    if (!existingTxn) {
      await supabase.from("transactions").insert({
        payment_request_id: pr.id,
        payer_phone,
        payer_name,
        verified: false,
        attempt_count: 1,
        verification_source: "api",
      });
    } else {
      await supabase
        .from("transactions")
        .update({ attempt_count: attemptCount, payer_phone, payer_name })
        .eq("id", existingTxn.id);
    }

    const timeToPay = Math.floor(
      (Date.now() - new Date(pr.created_at).getTime()) / 1000,
    );

    // ── Call Interswitch (real or simulator) ───────────────────────────────

    let verifyRef = reference;
    if (USE_SIMULATOR && pr.demo_scenario) {
      verifyRef = `${reference}-${pr.demo_scenario.toUpperCase()}`;
    }

    let verification;
    try {
      verification = await verifyTransaction({
        reference: verifyRef,
        expectedAmount: parseFloat(pr.amount),
      });
    } catch (apiErr) {
      console.error("[payments/verify] Verification error:", apiErr.message);
      return res.status(502).json({
        error: "Payment gateway unavailable. Please try again.",
        retryable: true,
      });
    }

    if (!verification.found) {
      return res.json({
        status: "NOT_FOUND",
        message: verification.pending
          ? "Your bank is still processing the transfer. Wait 30 seconds and try again."
          : "Transfer not confirmed yet. If you just sent it, wait 30 seconds and try again.",
        retryable: true,
      });
    }

    // ── Fraud scoring ──────────────────────────────────────────────────────
    let userReputation = 75;
    if (payer_phone) {
      const { data: payer } = await supabase
        .from("users")
        .select("reputation_score")
        .eq("phone", payer_phone.replace(/\D/g, ""))
        .single();
      if (payer) userReputation = payer.reputation_score;
    }

    const fraudResult = await scoreTransaction({
      amount: parseFloat(pr.amount),
      time_to_pay: timeToPay,
      attempt_count: attemptCount,
      user_reputation: userReputation,
      amount_matched: verification.matched,
      payer_phone,
    });

    const isSafe = fraudResult.riskLabel === "SAFE";
    const newStatus = isSafe ? "paid" : "risky";

    // ── Persist ────────────────────────────────────────────────────────────
    const txnUpdate = {
      verified: true,
      risk_score: fraudResult.riskScore,
      risk_label: fraudResult.riskLabel,
      payer_phone: payer_phone || null,
      payer_name: payer_name || verification.transaction?.payerName || null,
      interswitch_ref: verification.transaction?.interswitchRef || null,
      attempt_count: attemptCount,
    };

    const { data: latestTxn } = await supabase
      .from("transactions")
      .select("id")
      .eq("payment_request_id", pr.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .single();

    if (latestTxn)
      await supabase
        .from("transactions")
        .update(txnUpdate)
        .eq("id", latestTxn.id);

    // Update payment request → triggers Supabase Realtime to seller
    await supabase
      .from("payment_requests")
      .update({ status: newStatus })
      .eq("id", pr.id);

    // Log fraud events
    if (!isSafe && fraudResult.reasons?.length && latestTxn) {
      await supabase.from("fraud_events").insert(
        fraudResult.reasons.map((reason) => ({
          transaction_id: latestTxn.id,
          reason,
          confidence: fraudResult.riskScore / 100,
        })),
      );
    }

    res.json({
      status: newStatus.toUpperCase(),
      riskScore: fraudResult.riskScore,
      riskLabel: fraudResult.riskLabel,
      message: isSafe
        ? "✅ Payment confirmed! The seller has been notified."
        : "⚠️ Payment received but flagged as suspicious. The seller will review.",
      ...(process.env.NODE_ENV !== "production" && {
        debug: { fraudReasons: fraudResult.reasons, timeToPay, attemptCount },
      }),
    });
  } catch (err) {
    next(err);
  }
});

router.get("/status/:reference", async (req, res, next) => {
  try {
    const { data: pr } = await supabase
      .from("payment_requests")
      .select("status, amount")
      .eq("reference_code", req.params.reference.toUpperCase())
      .single();
    if (!pr) return res.status(404).json({ error: "Not found" });
    res.json({ status: pr.status, amount: pr.amount });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

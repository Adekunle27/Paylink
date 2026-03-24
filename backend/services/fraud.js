const axios = require("axios");
const { validateBankAccount, verifyBVN } = require("./interswitch");

const FRAUD_URL = process.env.FRAUD_SERVICE_URL || "http://localhost:8001";

/**
 * Score a transaction for fraud risk.
 * Enriches the score with Interswitch identity signals where available.
 *
 * @param {object} params
 * @param {number}  params.amount
 * @param {number}  params.timeToPay        - seconds between request creation and verify call
 * @param {number}  params.attemptCount
 * @param {number}  params.userReputation   - 0–100
 * @param {boolean} params.amountMatched    - Interswitch confirmed exact amount?
 * @param {string}  params.payerPhone
 * @param {string}  [params.payerBankCode]  - optional, from buyer form
 * @param {string}  [params.payerAccount]   - optional, from buyer form
 * @param {string}  [params.payerBVN]       - optional, from buyer form
 * @returns {{ riskScore, riskLabel, reasons }}
 */
async function scoreTransaction(params) {
  // Run identity enrichment in parallel — don't block on failures
  const [accountResult, bvnResult] = await Promise.allSettled([
    params.payerAccount && params.payerBankCode
      ? validateBankAccount({
          accountNumber: params.payerAccount,
          bankCode: params.payerBankCode,
        })
      : Promise.resolve(null),

    params.payerBVN
      ? verifyBVN({ bvn: params.payerBVN, phone: params.payerPhone })
      : Promise.resolve(null),
  ]);

  const accountValidation =
    accountResult.status === "fulfilled" ? accountResult.value : null;
  const bvnValidation =
    bvnResult.status === "fulfilled" ? bvnResult.value : null;

  // Add identity signals to fraud payload
  const enrichedParams = {
    ...params,
    account_valid: accountValidation?.valid ?? null,
    bvn_valid: bvnValidation?.valid ?? null,
    bvn_phone_match: bvnValidation?.phoneMatched ?? null,
  };

  try {
    const res = await axios.post(`${FRAUD_URL}/fraud/score`, enrichedParams, {
      timeout: 5_000,
    });
    return res.data;
  } catch (err) {
    console.error(
      "[FraudService] Unreachable — using fallback scoring:",
      err.message,
    );
    return fallbackScore(enrichedParams);
  }
}

function fallbackScore(p) {
  let score = 0;
  const reasons = [];

  if (!p.amountMatched) {
    score += 65;
    reasons.push("Amount received does not match the requested amount");
  }
  if (p.attemptCount >= 5) {
    score += 30;
    reasons.push(`${p.attemptCount} verification attempts — unusually high`);
  } else if (p.attemptCount >= 3) {
    score += 15;
    reasons.push(`${p.attemptCount} verification attempts before success`);
  }
  if (p.userReputation < 20) {
    score += 25;
    reasons.push(
      `Payer has very low trust score (${p.userReputation?.toFixed(0)}/100)`,
    );
  } else if (p.userReputation < 40) {
    score += 12;
    reasons.push(
      `Payer has low trust score (${p.userReputation?.toFixed(0)}/100)`,
    );
  }
  if (p.timeToPay < 30) {
    score += 15;
    reasons.push(`Payment completed in ${p.timeToPay}s — suspiciously fast`);
  }
  if (p.account_valid === false) {
    score += 20;
    reasons.push("Payer bank account could not be verified on Interswitch");
  }
  if (p.bvn_valid === false) {
    score += 20;
    reasons.push("Payer BVN is invalid or does not exist");
  }
  if (p.bvn_phone_match === false) {
    score += 15;
    reasons.push("BVN does not match the phone number provided");
  }
  if (p.amount >= 500_000) {
    score += 10;
    reasons.push(`Large transaction amount: ₦${p.amount?.toLocaleString()}`);
  }

  return {
    riskScore: Math.min(Math.round(score), 100),
    riskLabel: score >= 50 ? "RISKY" : "SAFE",
    reasons,
  };
}

module.exports = { scoreTransaction };

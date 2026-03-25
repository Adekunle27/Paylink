from dataclasses import dataclass, field
from typing import List, Optional


@dataclass
class FraudInput:
    amount:            float
    time_to_pay:       int          # seconds from request creation to verify call
    attempt_count:     int          # how many verify attempts
    user_reputation:   float        # 0–100, higher = more trusted
    amount_matched:    bool         # Interswitch confirmed exact amount?
    payer_phone:       str  = ""

    # Interswitch identity signals (Category 3 + 9)
    account_valid:     Optional[bool] = None   # Category 3: account name enquiry
    bvn_valid:         Optional[bool] = None   # Category 9: BVN boolean match
    bvn_phone_match:   Optional[bool] = None   # Category 9: BVN ↔ phone match


@dataclass
class FraudResult:
    risk_score:  float
    risk_label:  str            # SAFE | RISKY
    reasons:     List[str] = field(default_factory=list)


RISK_THRESHOLD  = 50.0
HIGH_AMOUNT     = 100_000
VERY_HIGH_AMOUNT = 500_000


def score(inp: FraudInput) -> FraudResult:
    total   = 0.0
    reasons: List[str] = []

    # ── Signal 1: Amount mismatch (most important) ─────────────────────────
    if not inp.amount_matched:
        total += 65
        reasons.append("Amount received does not match the requested amount")

    # ── Signal 2: Multiple verification attempts ───────────────────────────
    if inp.attempt_count >= 5:
        total += 30
        reasons.append(f"Unusually high attempt count: {inp.attempt_count} tries before success")
    elif inp.attempt_count >= 3:
        total += 15
        reasons.append(f"Multiple verification attempts: {inp.attempt_count} tries")
    elif inp.attempt_count == 2:
        total += 5

    # ── Signal 3: User reputation ──────────────────────────────────────────
    if inp.user_reputation < 20:
        total += 25
        reasons.append(f"Payer has very low trust score: {inp.user_reputation:.0f}/100")
    elif inp.user_reputation < 40:
        total += 12
        reasons.append(f"Payer has low trust score: {inp.user_reputation:.0f}/100")
    elif inp.user_reputation < 60:
        total += 4

    # ── Signal 4: Time to pay ──────────────────────────────────────────────
    if inp.time_to_pay < 30:
        total += 15
        reasons.append(f"Payment confirmed in {inp.time_to_pay}s — unusually fast for a real bank transfer")
    elif inp.time_to_pay < 60:
        total += 5
    if inp.time_to_pay > 1800:
        total += 8
        reasons.append("Verification attempted 30+ minutes after the payment request was created")

    # ── Signal 5: High amount anomaly ─────────────────────────────────────
    if inp.amount >= VERY_HIGH_AMOUNT:
        total += 10
        reasons.append(f"Very large transaction: ₦{inp.amount:,.0f}")
    elif inp.amount >= HIGH_AMOUNT:
        total += 4

    # ── Signal 6: Interswitch account validation (Category 3) ─────────────
    if inp.account_valid is False:
        total += 20
        reasons.append("Payer's bank account could not be verified via Interswitch Name Enquiry")

    # ── Signal 7: Interswitch BVN validity (Category 9) ───────────────────
    if inp.bvn_valid is False:
        total += 20
        reasons.append("Payer's BVN is invalid or does not exist in Interswitch records")

    # ── Signal 8: BVN ↔ phone mismatch (Category 9) ───────────────────────
    if inp.bvn_phone_match is False:
        total += 15
        reasons.append("BVN does not match the phone number provided — possible identity mismatch")

    risk_score = min(total, 100.0)
    risk_label = "RISKY" if risk_score >= RISK_THRESHOLD else "SAFE"

    return FraudResult(
        risk_score=round(risk_score, 1),
        risk_label=risk_label,
        reasons=reasons,
    )

"""
PayLink Lite — Fraud Detection Microservice
Run: uvicorn main:app --host 0.0.0.0 --port 8001 --reload
"""

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import List, Optional
import logging

from models.scorer import FraudInput, score as score_transaction

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("fraud-service")

app = FastAPI(
    title="PayLink Fraud Detection Service",
    description="Risk scoring for payment transactions",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Request / Response schemas ────────────────────────────────────────────────

class ScoreRequest(BaseModel):
    amount: float = Field(..., gt=0, description="Transaction amount in Naira")
    time_to_pay: int = Field(..., ge=0, description="Seconds from request to verify")
    attempt_count: int = Field(1, ge=1, description="Number of verify attempts")
    user_reputation: float = Field(75.0, ge=0, le=100, description="Payer reputation 0–100")
    amount_matched: bool = Field(True, description="Did Interswitch confirm exact amount?")
    payer_phone: Optional[str] = Field("", description="Payer phone number")


class ScoreResponse(BaseModel):
    risk_score: float
    risk_label: str
    reasons: List[str]


# ── Routes ────────────────────────────────────────────────────────────────────

@app.get("/health")
def health():
    return {"status": "ok", "service": "paylink-fraud-service"}


@app.post("/fraud/score", response_model=ScoreResponse)
def score_endpoint(req: ScoreRequest):
    """
    Score a transaction for fraud risk.

    Returns risk_score (0–100), risk_label (SAFE|RISKY), and human-readable reasons.
    """
    try:
        inp = FraudInput(
            amount=req.amount,
            time_to_pay=req.time_to_pay,
            attempt_count=req.attempt_count,
            user_reputation=req.user_reputation,
            amount_matched=req.amount_matched,
            payer_phone=req.payer_phone or "",
        )

        result = score_transaction(inp)

        logger.info(
            f"Scored transaction: amount=₦{req.amount:,.0f} "
            f"score={result.risk_score} label={result.risk_label} "
            f"reasons={len(result.reasons)}"
        )

        return ScoreResponse(
            risk_score=result.risk_score,
            risk_label=result.risk_label,
            reasons=result.reasons,
        )

    except Exception as e:
        logger.error(f"Scoring error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/fraud/batch-score")
def batch_score(requests: List[ScoreRequest]):
    """Score multiple transactions at once (for analytics)."""
    results = []
    for req in requests:
        inp = FraudInput(
            amount=req.amount,
            time_to_pay=req.time_to_pay,
            attempt_count=req.attempt_count,
            user_reputation=req.user_reputation,
            amount_matched=req.amount_matched,
            payer_phone=req.payer_phone or "",
        )
        result = score_transaction(inp)
        results.append({
            "risk_score": result.risk_score,
            "risk_label": result.risk_label,
            "reasons": result.reasons,
        })
    return {"results": results}

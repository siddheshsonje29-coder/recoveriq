from datetime import datetime, timezone
from typing import Dict, List, Tuple
import math
from app.schemas.ai_schemas import RiskAssessRequest, RiskAssessResponse, RiskFactor

MODEL_VERSION = "baseline-risk-rules-v1.2.0"

DEFAULT_THRESHOLDS = {
    "low_max": 30,
    "medium_max": 60,
    "high_max": 80,
}

# In-memory cache of latest customer assessments for GET /api/ai/risk/customer/{customerId}
LATEST_ASSESSMENTS: Dict[str, RiskAssessResponse] = {}


def assess_customer_risk(req: RiskAssessRequest) -> RiskAssessResponse:
    """
    Transparent, explainable configurable rule-based baseline risk scoring model.
    Explicitly excludes protected attributes (caste, religion, ethnicity, gender).
    Risk score is an operational prioritization aid only and must never autonomously
    trigger coercive action.
    """
    thresholds = {**DEFAULT_THRESHOLDS, **(req.thresholds or {})}
    factors: List[RiskFactor] = []

    # 1. Days Past Due (0 - 38 points)
    if req.dpd == 0:
        dpd_pts = 2.0
        dpd_impact = "LOW"
        dpd_detail = "Account is currently within grace/due window (0 DPD)."
    elif req.dpd <= 15:
        dpd_pts = 8.0 + (req.dpd / 15.0) * 6.0
        dpd_impact = "LOW"
        dpd_detail = f"Early delinquency ({req.dpd} days past due)."
    elif req.dpd <= 45:
        dpd_pts = 15.0 + ((req.dpd - 15) / 30.0) * 10.0
        dpd_impact = "MEDIUM"
        dpd_detail = f"Moderate overdue period ({req.dpd} days past due)."
    elif req.dpd <= 90:
        dpd_pts = 26.0 + ((req.dpd - 45) / 45.0) * 8.0
        dpd_impact = "HIGH"
        dpd_detail = f"Extended overdue period ({req.dpd} days past due)."
    else:
        dpd_pts = 38.0
        dpd_impact = "CRITICAL"
        dpd_detail = f"Severe overdue duration ({req.dpd} days past due)."

    factors.append(
        RiskFactor(
            factor="Days Past Due (DPD)",
            impact=dpd_impact,
            weight=round(dpd_pts, 1),
            detail=dpd_detail,
        )
    )

    # 2. Missed EMI Count (0 - 22 points)
    missed_pts = min(22.0, req.missed_emi_count * 5.5)
    factors.append(
        RiskFactor(
            factor="Missed EMI Count",
            impact="HIGH" if req.missed_emi_count >= 3 else ("MEDIUM" if req.missed_emi_count >= 2 else "LOW"),
            weight=round(missed_pts, 1),
            detail=f"{req.missed_emi_count} missed EMI installment(s) recorded.",
        )
    )

    # 3. Broken Repayment Promises (0 - 18 points)
    broken_pts = min(18.0, req.broken_promises_count * 7.5)
    if req.broken_promises_count > 0:
        factors.append(
            RiskFactor(
                factor="Broken Repayment Commitments",
                impact="HIGH" if req.broken_promises_count >= 2 else "MEDIUM",
                weight=round(broken_pts, 1),
                detail=f"{req.broken_promises_count} prior broken promise-to-pay commitment(s).",
            )
        )
    else:
        factors.append(
            RiskFactor(
                factor="Commitment Track Record",
                impact="POSITIVE",
                weight=0.0,
                detail="No history of broken repayment commitments.",
            )
        )

    # 4. Prior Repayment Behaviour (0 - 15 points penalty; high score reduces risk)
    repay_deficit = max(0.0, 100.0 - req.repayment_history_score)
    repay_pts = (repay_deficit / 100.0) * 15.0
    factors.append(
        RiskFactor(
            factor="Historical Repayment Behaviour",
            impact="POSITIVE" if req.repayment_history_score >= 75 else ("MEDIUM" if req.repayment_history_score >= 50 else "HIGH"),
            weight=round(repay_pts, 1),
            detail=f"Historical repayment consistency index is {req.repayment_history_score:.0f}/100.",
        )
    )

    # 5. Exposure / Outstanding-to-EMI Ratio (0 - 7 points)
    emi_ratio = (req.outstanding_amount / req.emi_amount) if req.emi_amount > 0 else 1.0
    exposure_pts = min(7.0, math.log1p(max(0.0, emi_ratio)) * 2.0)
    factors.append(
        RiskFactor(
            factor="Outstanding Exposure Ratio",
            impact="MEDIUM" if emi_ratio > 8 else "LOW",
            weight=round(exposure_pts, 1),
            detail=f"Outstanding INR {req.outstanding_amount:,.0f} across {req.loan_type}.",
        )
    )

    raw_score = dpd_pts + missed_pts + broken_pts + repay_pts + exposure_pts
    # Note: Hardship or dispute flags pause automated escalation and require human review
    risk_score = int(max(0, min(100, round(raw_score))))

    if risk_score <= thresholds["low_max"]:
        category = "LOW"
    elif risk_score <= thresholds["medium_max"]:
        category = "MEDIUM"
    elif risk_score <= thresholds["high_max"]:
        category = "HIGH"
    else:
        category = "CRITICAL"

    # Logistic transformation for calibrated baseline probability of repayment within 30 days
    z = 2.1 - (risk_score / 22.0)
    repayment_prob = round(1.0 / (1.0 + math.exp(-z)), 4)

    explanation_parts = [f.detail for f in factors if f.weight >= 4.0 or f.impact == "POSITIVE"][:3]
    explanation = " ".join(explanation_parts)

    requires_human_review = category in ("HIGH", "CRITICAL") or req.dispute_flag or req.hardship_flag

    if req.dispute_flag:
        recommended_action = "Pause automated reminders and route to Manager Review for dispute resolution."
    elif req.hardship_flag:
        recommended_action = "Route to Financial Hardship Review; offer permitted restructuring options."
    elif category == "LOW":
        recommended_action = "Send polite digital payment reminder (SMS/WhatsApp/Email) with secure payment link."
    elif category == "MEDIUM":
        recommended_action = "Send digital reminder and schedule assisted call or promise-to-pay follow-up."
    elif category == "HIGH":
        recommended_action = "Manager review and assign authorized recovery agent for follow-up."
    else:
        recommended_action = "Priority Level-2/Level-1 manager review and specialized controlled resolution."

    result = RiskAssessResponse(
        customer_id=req.customer_id,
        risk_score=risk_score,
        risk_category=category,
        repayment_probability=repayment_prob,
        prediction_window_days=30,
        factors=factors,
        explanation=explanation,
        recommended_action=recommended_action,
        model_version=MODEL_VERSION,
        is_baseline_rule_model=True,
        requires_human_review=requires_human_review,
        assessed_at=datetime.now(timezone.utc).isoformat(),
    )
    LATEST_ASSESSMENTS[req.customer_id] = result
    return result


def get_model_metadata() -> dict:
    return {
        "model_name": "RecoverIQ Explainable Recovery Risk Baseline",
        "model_version": MODEL_VERSION,
        "model_type": "CONFIGURABLE_RULE_BASED_BASELINE",
        "is_trained_bureau_ml": False,
        "disclosure": (
            "This service runs an explainable, configurable rule-based baseline model designed for "
            "demonstration and prioritization. Protected attributes are strictly excluded. "
            "Human manager review is required before high-impact actions."
        ),
        "default_thresholds": {
            "LOW": "0-30",
            "MEDIUM": "31-60",
            "HIGH": "61-80",
            "CRITICAL": "81-100",
        },
        "feature_weights": {
            "dpd": 38,
            "missed_emi_count": 22,
            "broken_promises_count": 18,
            "repayment_history_deficit": 15,
            "exposure_ratio": 7,
        },
    }

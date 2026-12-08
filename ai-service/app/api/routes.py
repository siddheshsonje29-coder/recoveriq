from fastapi import APIRouter, HTTPException
from app.schemas.ai_schemas import (
    BulkRiskAssessRequest,
    RiskAssessRequest,
    RiskAssessResponse,
    SentimentAnalyzeRequest,
    SentimentAnalyzeResponse,
    TranscribeRequest,
    TranscribeResponse,
    VoiceSimulateRequest,
    VoiceSimulateResponse,
)
from app.services.risk_engine import (
    LATEST_ASSESSMENTS,
    assess_customer_risk,
    get_model_metadata,
)
from app.services.sentiment_engine import analyze_sentiment
from app.services.voice_engine import simulate_voice_turn, transcribe_simulated_audio

router = APIRouter(prefix="/api/ai")


@router.get("/health")
def health_check():
    return {"status": "ok", "service": "recoveriq-ai", "mode": "baseline-explainable"}


@router.post("/risk/assess", response_model=RiskAssessResponse)
def risk_assess(payload: RiskAssessRequest):
    return assess_customer_risk(payload)


@router.post("/risk/bulk-assess")
def bulk_risk_assess(payload: BulkRiskAssessRequest):
    results = [assess_customer_risk(acc) for acc in payload.accounts]
    return {"count": len(results), "assessments": results}


@router.get("/risk/customer/{customer_id}", response_model=RiskAssessResponse)
def get_customer_risk(customer_id: str):
    if customer_id not in LATEST_ASSESSMENTS:
        raise HTTPException(status_code=404, detail="No cached assessment found for this customer in AI service")
    return LATEST_ASSESSMENTS[customer_id]


@router.get("/risk/model-info")
def model_info():
    return get_model_metadata()


@router.post("/sentiment/analyze", response_model=SentimentAnalyzeResponse)
def sentiment_analyze(payload: SentimentAnalyzeRequest):
    return analyze_sentiment(payload)


@router.post("/voice/simulate", response_model=VoiceSimulateResponse)
def voice_simulate(payload: VoiceSimulateRequest):
    return simulate_voice_turn(payload)


@router.post("/voice/transcribe", response_model=TranscribeResponse)
def voice_transcribe(payload: TranscribeRequest):
    return transcribe_simulated_audio(payload)

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class RiskAssessRequest(BaseModel):
    customer_id: str
    loan_account_id: Optional[str] = None
    dpd: int = Field(ge=0, default=0)
    missed_emi_count: int = Field(ge=0, default=0)
    outstanding_amount: float = Field(ge=0, default=0.0)
    emi_amount: float = Field(ge=0, default=0.0)
    repayment_history_score: float = Field(ge=0, le=100, default=70.0)
    broken_promises_count: int = Field(ge=0, default=0)
    total_promises_count: int = Field(ge=0, default=0)
    recent_delay_days_avg: float = Field(ge=0, default=0.0)
    loan_type: str = "Personal Loan"
    dispute_flag: bool = False
    hardship_flag: bool = False
    thresholds: Optional[Dict[str, int]] = None


class RiskFactor(BaseModel):
    factor: str
    impact: str
    weight: float
    detail: str


class RiskAssessResponse(BaseModel):
    customer_id: str
    risk_score: int = Field(ge=0, le=100)
    risk_category: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
    repayment_probability: float = Field(ge=0.0, le=1.0)
    prediction_window_days: int = 30
    factors: List[RiskFactor]
    explanation: str
    recommended_action: str
    model_version: str
    is_baseline_rule_model: bool = True
    requires_human_review: bool = False
    assessed_at: str


class BulkRiskAssessRequest(BaseModel):
    accounts: List[RiskAssessRequest]


class SentimentAnalyzeRequest(BaseModel):
    text: str
    language: Optional[str] = None
    customer_id: Optional[str] = None
    source_type: str = "VOICE_TRANSCRIPT"


class SentimentAnalyzeResponse(BaseModel):
    sentiment_label: Literal[
        "POSITIVE_REPAYMENT_INTENT",
        "NEUTRAL",
        "FINANCIAL_HARDSHIP",
        "DISPUTE_OR_DISAGREEMENT",
        "UNWILLING_TO_RESPOND",
        "NEEDS_HUMAN_ASSISTANCE",
    ]
    confidence: float
    detected_language: str
    extracted_commitment: Optional[str] = None
    extracted_date_hint: Optional[str] = None
    extracted_amount_hint: Optional[float] = None
    hardship_detected: bool = False
    dispute_detected: bool = False
    recommended_action: str
    suggested_response: str


class VoiceSimulateRequest(BaseModel):
    customer_id: str
    customer_name: str
    language: Literal["en", "hi", "mr"] = "en"
    overdue_amount: float = 0.0
    emi_amount: float = 0.0
    borrower_utterance: str
    turn_index: int = 1


class VoiceSimulateResponse(BaseModel):
    ai_disclosure: str
    ai_prompt: str
    borrower_transcript: str
    detected_language: str
    sentiment: SentimentAnalyzeResponse
    interaction_summary: str
    follow_up_recommendation: str
    should_create_ptp: bool = False
    ptp_pending_confirmation: bool = True
    is_simulated: bool = True
    timestamp: str


class TranscribeRequest(BaseModel):
    audio_text_hint: Optional[str] = None
    language: Literal["en", "hi", "mr"] = "en"
    scenario: Optional[str] = None


class TranscribeResponse(BaseModel):
    transcript: str
    language: str
    confidence: float
    provider: str = "browser-simulation-adapter"
    is_simulated: bool = True

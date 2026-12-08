from datetime import datetime, timezone
from app.schemas.ai_schemas import (
    SentimentAnalyzeRequest,
    TranscribeRequest,
    TranscribeResponse,
    VoiceSimulateRequest,
    VoiceSimulateResponse,
)
from app.services.sentiment_engine import analyze_sentiment

AI_DISCLOSURE = {
    "en": "Hello, this is RecoverIQ's automated AI payment assistant calling on behalf of your financial institution.",
    "hi": "नमस्ते, यह आपके वित्तीय संस्थान की ओर से RecoverIQ का स्वचालित AI भुगतान सहायक है।",
    "mr": "नमस्कार, मी आपल्या वित्तीय संस्थेच्या वतीने RecoverIQ चा स्वयंचलित AI पेमेंट सहाय्यक बोलत आहे.",
}

PROMPTS = {
    "en": "Your EMI payment of INR {emi:,.0f} is currently overdue (total overdue INR {overdue:,.0f}). Would you like assistance or to schedule your payment?",
    "hi": "आपकी INR {emi:,.0f} की EMI भुगतान लंबित है (कुल बकाया INR {overdue:,.0f})। क्या आप भुगतान करने या सहायता प्राप्त करने के लिए समय तय करना चाहेंगे?",
    "mr": "आपला INR {emi:,.0f} चा EMI हप्ता प्रलंबित आहे (एकूण थकबाकी INR {overdue:,.0f}). आपण पेमेंट नियोजित करू इच्छिता किंवा मदत हवी आहे का?",
}

DEMO_SCENARIOS = {
    "en": "I am facing a temporary financial problem. I can pay next Monday.",
    "hi": "मेरी नौकरी में थोड़ी समस्या है, लेकिन मैं अगले सोमवार को भुगतान कर दूंगा।",
    "mr": "मला सध्या थोडी आर्थिक अडचण आहे, पण मी पुढच्या सोमवारी पैसे भरेन.",
}


def simulate_voice_turn(req: VoiceSimulateRequest) -> VoiceSimulateResponse:
    lang = req.language
    disclosure = AI_DISCLOSURE[lang]
    ai_prompt = PROMPTS[lang].format(emi=req.emi_amount, overdue=req.overdue_amount)

    sentiment = analyze_sentiment(
        SentimentAnalyzeRequest(
            text=req.borrower_utterance,
            language=lang,
            customer_id=req.customer_id,
            source_type="VOICE_TRANSCRIPT",
        )
    )

    should_create_ptp = bool(
        sentiment.extracted_date_hint
        or sentiment.sentiment_label == "POSITIVE_REPAYMENT_INTENT"
    )

    if sentiment.dispute_detected:
        summary = f"[Simulated AI Call] Borrower {req.customer_name} raised a billing/payment dispute in {lang.upper()}. Escalated for human verification."
    elif sentiment.hardship_detected and should_create_ptp:
        summary = (
            f"[Simulated AI Call] Borrower {req.customer_name} reported temporary financial hardship "
            f"and proposed repayment ({sentiment.extracted_commitment or 'upcoming date'}). PTP queued pending confirmation."
        )
    elif sentiment.hardship_detected:
        summary = f"[Simulated AI Call] Borrower {req.customer_name} reported financial hardship. Recommended compassionate manager review."
    elif should_create_ptp:
        summary = (
            f"[Simulated AI Call] Borrower {req.customer_name} expressed positive repayment intent "
            f"({sentiment.extracted_commitment or 'commitment stated'}). Follow-up scheduled."
        )
    else:
        summary = f"[Simulated AI Call] Borrower {req.customer_name} responded ({sentiment.sentiment_label}). {sentiment.recommended_action}"

    return VoiceSimulateResponse(
        ai_disclosure=disclosure,
        ai_prompt=ai_prompt,
        borrower_transcript=req.borrower_utterance,
        detected_language=sentiment.detected_language,
        sentiment=sentiment,
        interaction_summary=summary,
        follow_up_recommendation=sentiment.recommended_action,
        should_create_ptp=should_create_ptp,
        ptp_pending_confirmation=True,
        is_simulated=True,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )


def transcribe_simulated_audio(req: TranscribeRequest) -> TranscribeResponse:
    text = (req.audio_text_hint or "").strip()
    if not text:
        text = DEMO_SCENARIOS.get(req.language, DEMO_SCENARIOS["en"])
    return TranscribeResponse(
        transcript=text,
        language=req.language,
        confidence=0.93,
        provider="browser-simulation-adapter",
        is_simulated=True,
    )

import re
from typing import Optional
from app.schemas.ai_schemas import SentimentAnalyzeRequest, SentimentAnalyzeResponse

HINDI_MARKERS = [
    "मैं", "हूँ", "हूं", "कर", "नहीं", "पैसा", "पैसे", "भुगतान", "किस्त", "अगले",
    "सोमवार", "मंगलवार", "सप्ताह", "नौकरी", "समस्या", "कृपया", "माफ", "kal", "agale",
    "somwar", "paisa", "nahi", "karunga", "karenge", "naukri", "emi bhar",
]

MARATHI_MARKERS = [
    "मी", "आहे", "नाही", "पुढच्या", "सोमवारी", "मंगळवारी", "पैसे", "भरणा", "हप्ता",
    "नोकरी", "अडचण", "कृपया", "माझा", "करेन", "करतो", "pudhcya", "somwari", "bharna",
    "adchan", "aahe", "karen", "nako",
]

HARDSHIP_PATTERNS = [
    r"lost my job", r"job loss", r"medical", r"hospital", r"salary delay", r"financial problem",
    r"hardship", r"cannot pay right now", r"unable to pay", r"income stopped",
    r"नौकरी चली", r"नौकरी नहीं", r"बीमार", r"अस्पताल", r"आर्थिक समस्या", r"तनख्वाह",
    r"नोकरी गेली", r"आजारी", r"आर्थिक अडचण", r"पगार नाही", r"naukri", r"adchan",
]

DISPUTE_PATTERNS = [
    r"already paid", r"wrong amount", r"dispute", r"fraud", r"never took", r"incorrect",
    r"गलत", r"पहले ही भर", r"पहले से भुगतान", r"विवाद",
    r"आधीच भरले", r"चुकीची रक्कम", r"तक्रार",
]

UNWILLING_PATTERNS = [
    r"won't pay", r"will not pay", r"stop calling", r"don't call", r"refuse",
    r"नहीं दूंगा", r"मत कॉल", r"कॉल मत", r"देणार नाही", r"फोन करू नका",
]

POSITIVE_PATTERNS = [
    r"will pay", r"can pay", r"clear my emi", r"promise", r"next monday", r"tomorrow",
    r"this week", r"by friday", r"transfer today", r"arrange",
    r"भर दूंगा", r"भुगतान कर", r"सोमवार को", r"कल भर", r"कर दूंगा", r"पैसे जमा",
    r"भरेन", r"सोमवारी भरेन", r"उद्या भरेन", r"जमा करेन", r"somwar", r"somwari", r"bhar",
]

ASSISTANCE_PATTERNS = [
    r"talk to manager", r"human", r"agent", r"restructure", r"help me", r"extension",
    r"सहायता", r"बात करनी", r"मदत", r"अधिकारी",
]

DATE_EXTRACTION_REGEX = re.compile(
    r"(next\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|"
    r"tomorrow|today|this\s+(?:friday|saturday|weekend|week)|"
    r"in\s+\d+\s+days?|by\s+\d{1,2}(?:st|nd|rd|th)?(?:\s+[a-z]+)?|"
    r"\d{4}-\d{2}-\d{2}|"
    r"अगले\s+सोमवार|सोमवार\s+को|कल|अगले\s+सप्ताह|"
    r"पुढच्या\s+सोमवारी|सोमवारी|उद्या|पुढच्या\s+आठवड्यात)",
    re.IGNORECASE,
)

AMOUNT_REGEX = re.compile(r"(?:rs\.?|inr|₹)\s*([0-9,]+(?:\.[0-9]{1,2})?)", re.IGNORECASE)


def detect_language(text: str, hint: Optional[str] = None) -> str:
    if hint in ("en", "hi", "mr"):
        # Double-check Devanagari script cues if hint provided, otherwise respect explicit selection
        if any("\u0900" <= ch <= "\u097f" for ch in text):
            lower = text.lower()
            mr_hits = sum(1 for m in MARATHI_MARKERS if m in lower)
            hi_hits = sum(1 for m in HINDI_MARKERS if m in lower)
            if mr_hits > hi_hits:
                return "mr"
            if hi_hits > mr_hits:
                return "hi"
        return hint

    lower = text.lower()
    mr_hits = sum(1 for m in MARATHI_MARKERS if m in lower)
    hi_hits = sum(1 for m in HINDI_MARKERS if m in lower)
    if mr_hits > hi_hits and mr_hits > 0:
        return "mr"
    if hi_hits > 0:
        return "hi"
    if any("\u0900" <= ch <= "\u097f" for ch in text):
        return "hi"
    return "en"


def analyze_sentiment(req: SentimentAnalyzeRequest) -> SentimentAnalyzeResponse:
    text = req.text.strip()
    lower = text.lower()
    lang = detect_language(text, req.language)

    date_match = DATE_EXTRACTION_REGEX.search(text)
    extracted_date = date_match.group(0) if date_match else None

    amt_match = AMOUNT_REGEX.search(text)
    extracted_amount = None
    if amt_match:
        try:
            extracted_amount = float(amt_match.group(1).replace(",", ""))
        except ValueError:
            extracted_amount = None

    dispute_detected = any(re.search(p, lower) for p in DISPUTE_PATTERNS)
    hardship_detected = any(re.search(p, lower) for p in HARDSHIP_PATTERNS)
    unwilling_detected = any(re.search(p, lower) for p in UNWILLING_PATTERNS)
    positive_detected = any(re.search(p, lower) for p in POSITIVE_PATTERNS)
    assistance_detected = any(re.search(p, lower) for p in ASSISTANCE_PATTERNS)

    if dispute_detected:
        label = "DISPUTE_OR_DISAGREEMENT"
        confidence = 0.91
        recommended_action = "Pause recovery automation and route case to Manager Review for billing/payment verification."
        suggested_response = {
            "en": "We understand your concern. We have paused automated reminders and escalated this for statement verification.",
            "hi": "हम आपकी बात समझते हैं। हमने स्वचालित रिमाइंडर रोक दिए हैं और जांच के लिए प्रबंधक को भेजा है।",
            "mr": "आम्ही आपली तक्रार नोंदवली आहे. स्वयंचलित स्मरणपत्रे थांबवली असून व्यवस्थापक तपासणी करत आहेत.",
        }[lang]
    elif hardship_detected and not positive_detected:
        label = "FINANCIAL_HARDSHIP"
        confidence = 0.89
        recommended_action = "Route to Human Manager Review and offer permitted restructuring or temporary relief options."
        suggested_response = {
            "en": "Thank you for informing us about your situation. A recovery manager will review permitted hardship assistance options with you.",
            "hi": "अपनी स्थिति बताने के लिए धन्यवाद। हमारे प्रबंधक आपके लिए अनुमत सहायता या पुनर्गठन विकल्पों की समीक्षा करेंगे।",
            "mr": "आपली परिस्थिती कळवल्याबद्दल धन्यवाद. व्यवस्थापक आपल्यासाठी अनुमत मदत किंवा पुनर्रचना पर्याय तपासतील.",
        }[lang]
    elif hardship_detected and positive_detected:
        label = "FINANCIAL_HARDSHIP"
        confidence = 0.86
        recommended_action = "Record tentative Promise-to-Pay (pending confirmation) and flag account for supportive manager check-in."
        suggested_response = {
            "en": "Thank you for sharing your temporary difficulty and proposed date. We have logged your request for confirmation.",
            "hi": "अपनी अस्थायी कठिनाई और प्रस्तावित तिथि साझा करने के लिए धन्यवाद। हमने पुष्टि के लिए आपका अनुरोध दर्ज किया है।",
            "mr": "आपली तात्पुरती अडचण आणि प्रस्तावित तारीख कळवल्याबद्दल धन्यवाद. पुष्टीसाठी विनंती नोंदवली आहे.",
        }[lang]
    elif unwilling_detected:
        label = "UNWILLING_TO_RESPOND"
        confidence = 0.87
        recommended_action = "Respect communication boundaries, check consent/opt-out status, and escalate to Level-2 Manager."
        suggested_response = {
            "en": "We have noted your preference and will route this account for authorized manager review.",
            "hi": "हमने आपकी प्रतिक्रिया दर्ज कर ली है और इसे अधिकृत प्रबंधक समीक्षा के लिए भेज रहे हैं।",
            "mr": "आम्ही आपला प्रतिसाद नोंदवला असून अधिकृत व्यवस्थापक पुनरावलोकनासाठी पाठवत आहोत.",
        }[lang]
    elif positive_detected or extracted_date is not None:
        label = "POSITIVE_REPAYMENT_INTENT"
        confidence = 0.90
        recommended_action = (
            f"Create Promise-to-Pay (pending confirmation) for {extracted_date} and schedule polite reminder."
            if extracted_date
            else "Confirm repayment schedule and send official payment link."
        )
        suggested_response = {
            "en": "Thank you for confirming your repayment plan. We will share the official payment link and remind you on the scheduled date.",
            "hi": "अपनी भुगतान योजना की पुष्टि करने के लिए धन्यवाद। हम आधिकारिक भुगतान लिंक साझा करेंगे।",
            "mr": "आपल्या परतफेडीच्या नियोजनाबद्दल धन्यवाद. आम्ही अधिकृत पेमेंट लिंक पाठवू.",
        }[lang]
    elif assistance_detected:
        label = "NEEDS_HUMAN_ASSISTANCE"
        confidence = 0.84
        recommended_action = "Schedule callback with an authorized recovery specialist."
        suggested_response = {
            "en": "We will connect you with an authorized support specialist during permitted hours.",
            "hi": "हम अनुमत समय के दौरान आपको एक अधिकृत सहायता विशेषज्ञ से जोड़ेंगे।",
            "mr": "अनुमत वेळेत आमचे अधिकृत प्रतिनिधी आपल्याशी संपर्क साधतील.",
        }[lang]
    else:
        label = "NEUTRAL"
        confidence = 0.74
        recommended_action = "Log borrower response and schedule standard follow-up within contact limits."
        suggested_response = {
            "en": "Thank you for your response. Please reach out to our authorized support desk if you need assistance.",
            "hi": "आपकी प्रतिक्रिया के लिए धन्यवाद। सहायता के लिए कृपया हमारे अधिकृत सहायता केंद्र से संपर्क करें।",
            "mr": "आपल्या प्रतिसादाबद्दल धन्यवाद. मदतीसाठी कृपया आमच्या अधिकृत सहाय्य कक्षाशी संपर्क साधा.",
        }[lang]

    commitment = None
    if extracted_date or extracted_amount:
        parts = []
        if extracted_amount:
            parts.append(f"INR {extracted_amount:,.0f}")
        if extracted_date:
            parts.append(f"on/by {extracted_date}")
        commitment = " ".join(parts)

    return SentimentAnalyzeResponse(
        sentiment_label=label,
        confidence=confidence,
        detected_language=lang,
        extracted_commitment=commitment,
        extracted_date_hint=extracted_date,
        extracted_amount_hint=extracted_amount,
        hardship_detected=hardship_detected,
        dispute_detected=dispute_detected,
        recommended_action=recommended_action,
        suggested_response=suggested_response,
    )

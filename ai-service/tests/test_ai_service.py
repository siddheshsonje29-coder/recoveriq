from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_low_risk_assessment():
    res = client.post(
        "/api/ai/risk/assess",
        json={
            "customer_id": "cust-low-1",
            "dpd": 12,
            "missed_emi_count": 1,
            "outstanding_amount": 25000,
            "emi_amount": 5000,
            "repayment_history_score": 90,
            "broken_promises_count": 0,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["risk_category"] == "LOW"
    assert 0 <= data["risk_score"] <= 30
    assert data["is_baseline_rule_model"] is True


def test_critical_risk_assessment():
    res = client.post(
        "/api/ai/risk/assess",
        json={
            "customer_id": "cust-crit-1",
            "dpd": 120,
            "missed_emi_count": 5,
            "outstanding_amount": 240000,
            "emi_amount": 12000,
            "repayment_history_score": 25,
            "broken_promises_count": 3,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["risk_category"] == "CRITICAL"
    assert data["risk_score"] >= 81
    assert data["requires_human_review"] is True


def test_multilingual_sentiment_and_voice_simulation():
    res = client.post(
        "/api/ai/voice/simulate",
        json={
            "customer_id": "cust-1",
            "customer_name": "Rahul Sharma",
            "language": "en",
            "overdue_amount": 12000,
            "emi_amount": 6000,
            "borrower_utterance": "I am facing a temporary financial problem. I can pay next Monday.",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["is_simulated"] is True
    assert data["should_create_ptp"] is True
    assert data["sentiment"]["hardship_detected"] is True
    assert data["sentiment"]["extracted_date_hint"].lower() == "next monday"

    hi_res = client.post(
        "/api/ai/sentiment/analyze",
        json={"text": "मैं अगले सोमवार को भुगतान कर दूंगा", "language": "hi"},
    )
    assert hi_res.status_code == 200
    assert hi_res.json()["sentiment_label"] == "POSITIVE_REPAYMENT_INTENT"

    mr_res = client.post(
        "/api/ai/sentiment/analyze",
        json={"text": "माझी नोकरी गेली आहे आणि सध्या आर्थिक अडचण आहे", "language": "mr"},
    )
    assert mr_res.status_code == 200
    assert mr_res.json()["sentiment_label"] == "FINANCIAL_HARDSHIP"

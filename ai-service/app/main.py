import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.routes import router

app = FastAPI(
    title="RecoverIQ AI Intelligence Service",
    description="Explainable debt recovery risk scoring, multilingual sentiment analysis, and simulated voice agent API.",
    version="1.2.0",
)

raw_origins = os.getenv("ALLOWED_ORIGINS", "")
frontend_url = os.getenv("FRONTEND_URL", "")
origins = [o.strip().rstrip("/") for o in raw_origins.split(",") if o.strip()]
if frontend_url and frontend_url.rstrip("/") not in origins:
    origins.append(frontend_url.rstrip("/"))

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins if origins else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)


@app.get("/")
def root():
    return {
        "service": "RecoverIQ AI Intelligence Service",
        "docs": "/docs",
        "health": "/api/ai/health",
    }

"""FastAPI entrypoint for PRAMAAN backend."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import (
    amendments,
    auth,
    benefit_iq,
    cargo_gate,
    documents,
    hs,
    intake,
    marketroute,
    notifications,
    passport,
    policies,
    repository,
    rodtep,
    rulepulse,
    truth_ledger,
)
from app.database import init_db
from app.services.uae_ingestion import ingest_uae_documents
from app.services.usa_ingestion import ingest_usa_documents


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    ingest_uae_documents()
    ingest_usa_documents()
    yield


app = FastAPI(
    title="PRAMAAN API",
    description="AI-Powered Export Compliance & Incentive Intelligence Assistant",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check():
    return {"status": "ok", "service": "pramaan-backend"}


app.include_router(intake.router, prefix="/api/v1/intake", tags=["intake"])
app.include_router(auth.router, prefix="/api/v1/auth", tags=["authentication"])
app.include_router(hs.router, prefix="/api/v1/hs", tags=["hs"])
app.include_router(passport.router, prefix="/api/v1/passport", tags=["passport"])
app.include_router(benefit_iq.router, prefix="/api/v1/benefitiq", tags=["benefit-iq"])
app.include_router(documents.router, prefix="/api/v1/documents", tags=["documents"])
app.include_router(marketroute.router, prefix="/api/v1/marketroute", tags=["marketroute"])
app.include_router(rulepulse.router, prefix="/api/v1/rulepulse", tags=["rulepulse"])
app.include_router(rodtep.router, prefix="/api/v1/rodtep", tags=["rodtep"])
app.include_router(policies.router, prefix="/api/v1/policies", tags=["policies"])
app.include_router(notifications.router, prefix="/api/exporter/notifications", tags=["notifications"])
app.include_router(truth_ledger.router, prefix="/api/v1/truth-ledger", tags=["truth-ledger"])
app.include_router(cargo_gate.router, prefix="/api/v1/cargo-gate", tags=["cargo-gate"])
app.include_router(amendments.router, prefix="/api/v1/amendments", tags=["amendments"])
app.include_router(repository.router, prefix="/api/repository", tags=["repository"])

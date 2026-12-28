"""FastAPI application entrypoint for SEVA-LEDGER."""

from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine
from app.services.seed_service import init_clean_system


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        init_clean_system(db, reset=False)
    finally:
        db.close()
    yield


settings = get_settings()
app = FastAPI(
    title="SEVA-LEDGER API",
    description="NGO Donation, FEFO Inventory, Geolocation Volunteer & SHA-256 Audit Ledger Platform",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": "SEVA-LEDGER API",
        "database_dialect": engine.dialect.name,
    }

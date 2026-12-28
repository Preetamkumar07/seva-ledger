"""API v1 router aggregator."""

from fastapi import APIRouter

from app.api.v1 import admin, auth, inventory, ledger, notifications, public, volunteers

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.router)
api_router.include_router(public.router)
api_router.include_router(admin.router)
api_router.include_router(inventory.router)
api_router.include_router(volunteers.router)
api_router.include_router(ledger.router)
api_router.include_router(notifications.router)

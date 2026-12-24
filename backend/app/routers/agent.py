"""Authenticated REST + SSE router for the Phase 6 Gemini AI Agent."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.security import bearer_scheme, get_current_user, get_user_allergen_codes
from app.services import agent as agent_service
from app.services import translation as translation_service
from app.services.errors import CommerceError

FORBIDDEN_OWNERSHIP_PARAMS = frozenset({"user_id", "id", "owner_id"})


def _reject_ownership_query_params(request: Request) -> None:
    bad_params = sorted(FORBIDDEN_OWNERSHIP_PARAMS.intersection(request.query_params.keys()))
    if bad_params:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Query parameter(s) {bad_params} are not accepted. "
                "Conversation ownership is derived exclusively from the Bearer token."
            ),
        )


router = APIRouter(
    prefix="/api/agent",
    tags=["agent"],
    dependencies=[Depends(_reject_ownership_query_params)],
)


class CreateConversationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str | None = Field(default=None, max_length=200)


class ChatMessageRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str = Field(min_length=1, max_length=2000)
    language: str = Field(default="en", min_length=2, max_length=10)
    auto_detect_language: bool = False


class ConfirmPreviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    confirm_high_value: bool = False


@router.post("/conversations", status_code=status.HTTP_201_CREATED)
def create_conversation(
    payload: CreateConversationRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    title = payload.title if payload is not None else None
    return agent_service.create_conversation(db, current_user, title=title)


@router.get("/conversations")
def list_my_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    items = agent_service.list_conversations(db, current_user)
    return {"count": len(items), "conversations": items}


@router.get("/conversations/{conversation_id}")
def get_my_conversation(
    conversation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    try:
        return agent_service.get_conversation_detail(db, current_user, conversation_id)
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("/conversations/{conversation_id}/metrics")
def get_my_conversation_metrics(
    conversation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    try:
        metrics = agent_service.list_conversation_metrics(db, current_user, conversation_id)
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    return {"count": len(metrics), "metrics": metrics}


@router.post("/conversations/{conversation_id}/confirm")
def confirm_pending_preview(
    conversation_id: uuid.UUID,
    payload: ConfirmPreviewRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Explicit UI button approval for the conversation's pending preview."""
    try:
        confirm_hv = payload.confirm_high_value if payload is not None else False
        return agent_service.approve_conversation_preview(
            db,
            current_user,
            conversation_id,
            confirm_high_value=confirm_hv,
            approved_via="ui_button",
        )
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/conversations/{conversation_id}/cancel-preview")
def cancel_pending_preview(
    conversation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    try:
        return agent_service.clear_conversation_preview(db, current_user, conversation_id)
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/conversations/{conversation_id}/chat")
async def chat_stream(
    conversation_id: uuid.UUID,
    payload: ChatMessageRequest,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    """Stream one multi-turn Gemini + MCP agent turn over Server-Sent Events (SSE)."""
    if credentials is None or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing Bearer token.")
    # Verify conversation ownership BEFORE opening the SSE stream so unauthorized
    # access cleanly returns HTTP 404 instead of failing mid-stream.
    try:
        lang_spec = translation_service.validate_language_code(payload.language)
        agent_service.get_conversation_detail(db, current_user, conversation_id)
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    user_allergens = get_user_allergen_codes(db, current_user.id)

    async def event_gen():
        async for chunk in agent_service.run_agent_turn_stream(
            db=db,
            user=current_user,
            user_bearer_token=credentials.credentials,
            conversation_id=conversation_id,
            user_message=payload.message,
            user_allergens=user_allergens,
            language=lang_spec.code,
        ):
            yield chunk

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )

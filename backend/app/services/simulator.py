"""Order-status simulator service.

Lifecycle:
    PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED

Uses an injectable `now` clock and `step_seconds` so tests are 100% deterministic
without waiting 20 seconds per transition. All transitions delegate to the shared
`transition_order_status()` service (atomic UPDATE + append-only event).
"""

from __future__ import annotations

import logging
import threading
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import SessionLocal
from app.models import Order, OrderStatusEvent
from app.services.errors import InvalidTransitionError
from app.services.orders import ACTIVE_NON_TERMINAL_STATUSES, transition_order_status

logger = logging.getLogger(__name__)

SIMULATOR_SEQUENCE: tuple[str, ...] = (
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
)

NEXT_SIMULATOR_STATUS: dict[str, str] = {
    SIMULATOR_SEQUENCE[i]: SIMULATOR_SEQUENCE[i + 1]
    for i in range(len(SIMULATOR_SEQUENCE) - 1)
}


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def advance_order_if_due(
    db: Session,
    order_id: str,
    *,
    now: datetime | None = None,
    step_seconds: int | None = None,
) -> list[str]:
    """Advance one order by as many simulator steps as have elapsed (one atomic step each).

    Returns list of newly applied statuses (empty if not due or already terminal).
    """
    current_time = _as_utc(now) if now is not None else datetime.now(timezone.utc)
    interval = settings.simulator_step_seconds if step_seconds is None else step_seconds
    if interval <= 0:
        return []

    applied: list[str] = []
    while True:
        order = db.execute(select(Order).where(Order.id == order_id)).scalar_one_or_none()
        if order is None or order.status not in NEXT_SIMULATOR_STATUS:
            break

        last_event = db.execute(
            select(OrderStatusEvent)
            .where(OrderStatusEvent.order_id == order_id)
            .order_by(OrderStatusEvent.created_at.desc(), OrderStatusEvent.id.desc())
            .limit(1)
        ).scalar_one_or_none()

        last_time = _as_utc(last_event.created_at if last_event is not None else order.placed_at)
        elapsed = (current_time - last_time).total_seconds()
        if elapsed < interval:
            break

        next_status = NEXT_SIMULATOR_STATUS[order.status]
        from datetime import timedelta

        event_time = last_time + timedelta(seconds=interval)
        try:
            transition_order_status(
                db,
                order_id=order_id,
                target_status=next_status,
                note=f"Simulated status advance to {next_status}.",
                expected_status=order.status,
                now=event_time,
                commit=True,
            )
            applied.append(next_status)
        except InvalidTransitionError:
            db.rollback()
            break

    return applied


def advance_all_due_orders(
    db: Session,
    *,
    now: datetime | None = None,
    step_seconds: int | None = None,
) -> int:
    """Advance all non-terminal orders whose next simulator step is due."""
    active_ids = db.execute(
        select(Order.id).where(Order.status.in_(ACTIVE_NON_TERMINAL_STATUSES))
    ).scalars().all()
    total_transitions = 0
    for oid in active_ids:
        total_transitions += len(
            advance_order_if_due(db, oid, now=now, step_seconds=step_seconds)
        )
    return total_transitions


class OrderStatusSimulator:
    """Single-worker background polling loop controlled by FastAPI lifespan."""

    def __init__(self, poll_interval_seconds: float = 2.0) -> None:
        self._poll_interval = poll_interval_seconds
        self._stop_event = threading.Event()
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None

    def start(self) -> bool:
        """Start background thread once (no-op if already running or disabled)."""
        if not settings.simulator_enabled:
            return False
        with self._lock:
            if self._thread is not None and self._thread.is_alive():
                return False
            self._stop_event.clear()
            self._thread = threading.Thread(
                target=self._run_loop, name="twiggy-order-simulator", daemon=True
            )
            self._thread.start()
            return True

    def stop(self, timeout: float = 3.0) -> None:
        """Signal the simulator thread to stop cleanly."""
        with self._lock:
            self._stop_event.set()
            thread = self._thread
        if thread is not None and thread.is_alive():
            thread.join(timeout=timeout)

    def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                if settings.db_password and settings.db_password != "CHANGE_ME":
                    with SessionLocal() as db:
                        advance_all_due_orders(db)
            except Exception as exc:  # pragma: no cover - defensive background guard
                logger.warning("Order simulator tick error (%s)", type(exc).__name__)
            self._stop_event.wait(self._poll_interval)


simulator = OrderStatusSimulator()

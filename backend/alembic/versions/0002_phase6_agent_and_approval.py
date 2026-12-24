"""Phase 6 additive tables: conversations, messages, order_approvals, agent_turn_metrics.

Revision ID: 0002_phase6_agent_and_approval
Revises: 0001_initial_schema
Create Date: 2026-12-23
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0002_phase6_agent_and_approval"
down_revision: str | Sequence[str] | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create 4 additive Phase 6 tables (zero changes to existing 13 tables)."""
    op.create_table(
        "conversations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("title", sa.String(200), nullable=True),
        sa.Column(
            "active_restaurant_id",
            sa.String(16),
            sa.ForeignKey("restaurants.id", ondelete="RESTRICT"),
            nullable=True,
        ),
        sa.Column(
            "pending_confirmation_id",
            sa.String(64),
            sa.ForeignKey("order_confirmations.id", ondelete="RESTRICT"),
            nullable=True,
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_index("ix_conversations_user_updated", "conversations", ["user_id", "updated_at"])

    op.create_table(
        "conversation_messages",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "conversation_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("conversations.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("role", sa.String(20), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("tool_calls_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint(
            "role IN ('user','assistant','system')", name="ck_conversation_messages_role"
        ),
    )
    op.create_index(
        "ix_conversation_messages_conv_created",
        "conversation_messages",
        ["conversation_id", "created_at"],
    )

    op.create_table(
        "order_approvals",
        sa.Column("id", sa.String(64), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "confirmation_id",
            sa.String(64),
            sa.ForeignKey("order_confirmations.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "conversation_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("conversations.id", ondelete="RESTRICT"),
            nullable=True,
        ),
        sa.Column("token_hash", sa.CHAR(64), nullable=False),
        sa.Column("cart_hash", sa.CHAR(64), nullable=False),
        sa.Column("expected_total", sa.Numeric(10, 2), nullable=False),
        sa.Column("approved_via", sa.String(32), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("token_hash", name="uq_order_approvals_token_hash"),
        sa.CheckConstraint("expected_total >= 0", name="ck_order_approvals_total_nonneg"),
        sa.CheckConstraint(
            "approved_via IN ('ui_button','explicit_message','api')",
            name="ck_order_approvals_approved_via",
        ),
    )
    op.create_index("ix_order_approvals_user_conf", "order_approvals", ["user_id", "confirmation_id"])
    op.create_index("ix_order_approvals_expires_at", "order_approvals", ["expires_at"])

    op.create_table(
        "agent_turn_metrics",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "conversation_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("conversations.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("model_name", sa.String(100), nullable=False),
        sa.Column("input_tokens", sa.Integer(), nullable=True),
        sa.Column("output_tokens", sa.Integer(), nullable=True),
        sa.Column("total_tokens", sa.Integer(), nullable=True),
        sa.Column("gemini_latency_ms", sa.Integer(), nullable=True),
        sa.Column("total_turn_latency_ms", sa.Integer(), nullable=False),
        sa.Column("tool_call_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("tool_calls_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("tool_failure_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("api_failure_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("retry_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("estimated_cost_usd", sa.Numeric(12, 6), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint("total_turn_latency_ms >= 0", name="ck_agent_metrics_turn_latency"),
        sa.CheckConstraint("tool_call_count >= 0", name="ck_agent_metrics_tool_count"),
    )
    op.create_index(
        "ix_agent_turn_metrics_user_created", "agent_turn_metrics", ["user_id", "created_at"]
    )
    op.create_index(
        "ix_agent_turn_metrics_conv_created",
        "agent_turn_metrics",
        ["conversation_id", "created_at"],
    )


def downgrade() -> None:
    """Drop Phase 6 tables in reverse FK dependency order (manual rollback only)."""
    op.drop_index("ix_agent_turn_metrics_conv_created", table_name="agent_turn_metrics")
    op.drop_index("ix_agent_turn_metrics_user_created", table_name="agent_turn_metrics")
    op.drop_table("agent_turn_metrics")
    op.drop_index("ix_order_approvals_expires_at", table_name="order_approvals")
    op.drop_index("ix_order_approvals_user_conf", table_name="order_approvals")
    op.drop_table("order_approvals")
    op.drop_index("ix_conversation_messages_conv_created", table_name="conversation_messages")
    op.drop_table("conversation_messages")
    op.drop_index("ix_conversations_user_updated", table_name="conversations")
    op.drop_table("conversations")

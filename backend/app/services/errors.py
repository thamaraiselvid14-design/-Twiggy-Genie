"""Domain exception hierarchy raised by services and mapped cleanly by REST/MCP."""


class CommerceError(Exception):
    """Base domain error for commerce operations."""

    status_code: int = 400

    def __init__(self, message: str, code: str = "commerce_error") -> None:
        super().__init__(message)
        self.message = message
        self.code = code


class NotFoundError(CommerceError):
    status_code = 404

    def __init__(self, message: str, code: str = "not_found") -> None:
        super().__init__(message, code)


class ValidationError(CommerceError):
    status_code = 400

    def __init__(self, message: str, code: str = "validation_error") -> None:
        super().__init__(message, code)


class SafetyViolationError(CommerceError):
    status_code = 400

    def __init__(self, message: str, code: str = "safety_violation") -> None:
        super().__init__(message, code)


class ConflictError(CommerceError):
    status_code = 409

    def __init__(self, message: str, code: str = "conflict") -> None:
        super().__init__(message, code)


class ClosedRestaurantError(ConflictError):
    def __init__(self, message: str = "This restaurant is currently closed.") -> None:
        super().__init__(message, code="restaurant_closed")


class ConfirmationError(ConflictError):
    def __init__(self, message: str, code: str = "invalid_confirmation") -> None:
        super().__init__(message, code=code)


class HighValueConfirmationRequiredError(ConflictError):
    def __init__(self, message: str) -> None:
        super().__init__(message, code="high_value_confirmation_required")


class ApprovalRequiredError(ConflictError):
    def __init__(
        self,
        message: str = (
            "Explicit user approval is required before placing this order. "
            "Review the preview and confirm first."
        ),
        code: str = "explicit_approval_required",
    ) -> None:
        super().__init__(message, code=code)


class InvalidTransitionError(ConflictError):
    def __init__(self, message: str) -> None:
        super().__init__(message, code="invalid_order_transition")

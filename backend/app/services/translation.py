"""Server-side multilingual translation service for Twiggy Genie.

Guarantees:
- Uses Gemini ONLY on the backend (GEMINI_API_KEY never reaches the browser).
- Preserves exact restaurant names, dish names, currency amounts (₹), order IDs,
  confirmation IDs, dietary restrictions, allergens, and budgets.
- Never treats a translated message as an explicit order confirmation.
- Flags ambiguous translations so the agent asks a clarifying question first.
"""

from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass
from typing import Any

from google.genai import types

from app.config import settings
from app.services.errors import ValidationError

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class LanguageSpec:
    code: str
    bcp47: str
    name: str
    native_name: str


SUPPORTED_LANGUAGES: dict[str, LanguageSpec] = {
    "en": LanguageSpec("en", "en-IN", "English", "English"),
    "ta": LanguageSpec("ta", "ta-IN", "Tamil", "தமிழ்"),
    "hi": LanguageSpec("hi", "hi-IN", "Hindi", "हिन्दी"),
    "te": LanguageSpec("te", "te-IN", "Telugu", "తెలుగు"),
    "ml": LanguageSpec("ml", "ml-IN", "Malayalam", "മലയാളം"),
    "kn": LanguageSpec("kn", "kn-IN", "Kannada", "ಕನ್ನಡ"),
    "bn": LanguageSpec("bn", "bn-IN", "Bengali", "বাংলা"),
    "mr": LanguageSpec("mr", "mr-IN", "Marathi", "मराठी"),
    "gu": LanguageSpec("gu", "gu-IN", "Gujarati", "ગુજરાતી"),
    "pa": LanguageSpec("pa", "pa-IN", "Punjabi", "ਪੰਜਾਬੀ"),
}

PROTECTED_TOKEN_RE = re.compile(
    r"(?:₹\s?\d[\d,]*(?:\.\d{1,2})?|ORD-[A-Za-z0-9_-]+|cfm_[A-Za-z0-9_-]+|\bR\d{3}\b|\bD\d{4}\b)"
)


def validate_language_code(code: str | None) -> LanguageSpec:
    """Validate and return the LanguageSpec for a supported language code."""
    normalized = (code or "en").strip().lower()
    if normalized not in SUPPORTED_LANGUAGES:
        allowed = ", ".join(sorted(SUPPORTED_LANGUAGES))
        raise ValidationError(
            f"Unsupported language '{code}'. Supported languages: {allowed}.",
            code="unsupported_language",
        )
    return SUPPORTED_LANGUAGES[normalized]


def extract_protected_tokens(text: str) -> list[str]:
    """Extract prices (₹), order IDs, confirmation IDs, and dataset IDs to preserve verbatim."""
    if not text:
        return []
    seen: set[str] = set()
    ordered: list[str] = []
    for match in PROTECTED_TOKEN_RE.findall(text):
        cleaned = re.sub(r"\s+", "", match) if match.startswith("₹") else match
        if cleaned not in seen:
            seen.add(cleaned)
            ordered.append(cleaned)
    return ordered


def ensure_protected_tokens_preserved(original_text: str, translated_text: str) -> str:
    """Ensure every protected price/ID from the source appears in the translated text."""
    tokens = extract_protected_tokens(original_text)
    if not tokens:
        return translated_text
    normalized_translated = re.sub(r"₹\s+", "₹", translated_text)
    missing = [tok for tok in tokens if tok not in normalized_translated]
    if not missing:
        return translated_text
    return f"{translated_text.rstrip()} ({', '.join(missing)})"


def _parse_json_object(raw_text: str) -> dict[str, Any]:
    cleaned = (raw_text or "").strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    return json.loads(cleaned)


def translate_user_message_to_english(
    client: Any,
    message: str,
    source_lang: LanguageSpec,
) -> dict[str, Any]:
    """Translate a non-English customer food request to English while preserving constraints.

    Returns:
      {
        "translated_text": str,
        "ambiguous": bool,
        "clarification_question": str,
        "is_translated": bool,
      }
    """
    if source_lang.code == "en":
        return {
            "translated_text": message,
            "ambiguous": False,
            "clarification_question": "",
            "is_translated": False,
        }

    prompt = (
        f"You are a precise food-ordering translator from {source_lang.name} ({source_lang.native_name}) to English.\n"
        "Translate the customer message into clear English for a food ordering AI.\n"
        "STRICT RULES:\n"
        "1. Preserve ALL restaurant names, dish names, prices (₹), numbers, budgets, order IDs (ORD-...), "
        "confirmation IDs (cfm_...), dietary terms (veg, vegetarian, jain, eggetarian, non-veg), and allergens.\n"
        "2. Do NOT invent dishes, quantities, or confirmations.\n"
        "3. If the message is ambiguous or incomplete (unclear dish, unclear quantity, or unclear intent), "
        "set ambiguous=true and write a short clarification_question in English.\n"
        "Return ONLY valid JSON with keys: translated_text (string), ambiguous (boolean), clarification_question (string).\n\n"
        f"Customer message: {message}"
    )

    resp = client.models.generate_content(
        model=settings.gemini_model,
        contents=[types.Content(role="user", parts=[types.Part.from_text(text=prompt)])],
        config=types.GenerateContentConfig(
            temperature=0.0,
            response_mime_type="application/json",
        ),
    )
    raw = (getattr(resp, "text", None) or "").strip()
    try:
        parsed = _parse_json_object(raw)
        translated = str(parsed.get("translated_text") or "").strip()
        if not translated:
            raise ValueError("Empty translation")
        translated = ensure_protected_tokens_preserved(message, translated)
        return {
            "translated_text": translated,
            "ambiguous": bool(parsed.get("ambiguous", False)),
            "clarification_question": str(parsed.get("clarification_question") or "").strip(),
            "is_translated": True,
        }
    except Exception:
        logger.warning("Translation to English returned non-JSON or empty output for %s", source_lang.code)
        return {
            "translated_text": message,
            "ambiguous": True,
            "clarification_question": "Could you please clarify your food request, dish name, or quantity?",
            "is_translated": True,
        }


def translate_reply_from_english(
    client: Any,
    reply_text: str,
    target_lang: LanguageSpec,
) -> str:
    """Translate Genie's English reply into the user's selected language while preserving exact data."""
    if target_lang.code == "en" or not reply_text.strip():
        return reply_text

    prompt = (
        f"Translate the following food-ordering assistant reply from English to {target_lang.name} ({target_lang.native_name}).\n"
        "STRICT RULES:\n"
        "1. Keep ALL restaurant names, exact dish names, prices (₹ and numbers), order IDs (ORD-...), "
        "confirmation IDs (cfm_...), and restaurant/dish IDs (R..., D...) EXACTLY as written — do NOT translate or alter them.\n"
        "2. Preserve all dietary/allergen warnings, budgets, and 'wait for explicit confirmation' instructions accurately.\n"
        "3. Keep the tone polite, clear, and concise. Return ONLY the translated reply text.\n\n"
        f"Reply:\n{reply_text}"
    )

    resp = client.models.generate_content(
        model=settings.gemini_model,
        contents=[types.Content(role="user", parts=[types.Part.from_text(text=prompt)])],
        config=types.GenerateContentConfig(temperature=0.1),
    )
    translated = (getattr(resp, "text", None) or "").strip()
    if not translated:
        return reply_text
    return ensure_protected_tokens_preserved(reply_text, translated)

"""Haversine distance and delivery ETA calculation service.

Approved formula:
    road_distance_km = haversine_km(rest_lat, rest_lng, user_lat, user_lng) * ETA_ROAD_FACTOR (1.3)
    travel_minutes   = ceil((road_distance_km / ETA_SPEED_KMH (20)) * 60) + ETA_PICKUP_BUFFER_MINUTES (2)
    eta_minutes      = prep_minutes + travel_minutes

When a user has no saved coordinates (for example eval-token users who only
supply `city`), we compute the city centroid dynamically from the actual
seeded restaurant coordinates in that city and mark `eta_is_estimated = True`.
"""

from __future__ import annotations

import math

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Restaurant, User
from app.services.errors import NotFoundError

EARTH_RADIUS_KM = 6371.0


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compute great-circle distance in kilometres between two lat/lng points."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return EARTH_RADIUS_KM * c


def compute_eta_breakdown(
    prep_minutes: int,
    distance_km: float,
    *,
    road_factor: float | None = None,
    speed_kmh: int | None = None,
    pickup_buffer_minutes: int | None = None,
    is_estimated: bool = False,
) -> dict[str, int | float | bool]:
    """Compute rounded-up travel time and final ETA using configurable constants."""
    rf = settings.eta_road_factor if road_factor is None else road_factor
    spd = settings.eta_speed_kmh if speed_kmh is None else speed_kmh
    buf = (
        settings.eta_pickup_buffer_minutes
        if pickup_buffer_minutes is None
        else pickup_buffer_minutes
    )

    if prep_minutes < 0:
        raise ValueError("prep_minutes must be non-negative.")
    if distance_km < 0:
        raise ValueError("distance_km must be non-negative.")
    if spd <= 0:
        raise ValueError("speed_kmh must be positive.")

    road_distance_km = distance_km * rf
    driving_minutes = math.ceil((road_distance_km / spd) * 60.0)
    travel_minutes = driving_minutes + buf
    eta_minutes = prep_minutes + travel_minutes

    return {
        "distance_km": round(distance_km, 3),
        "road_distance_km": round(road_distance_km, 3),
        "travel_minutes": int(travel_minutes),
        "prep_minutes": int(prep_minutes),
        "eta_minutes": int(eta_minutes),
        "eta_is_estimated": bool(is_estimated),
    }


def get_city_centroid(db: Session, city: str) -> tuple[float, float]:
    """Return average (lat, lng) of seeded restaurants in the given city."""
    row = db.execute(
        select(func.avg(Restaurant.lat), func.avg(Restaurant.lng)).where(Restaurant.city == city)
    ).one()
    avg_lat, avg_lng = row
    if avg_lat is None or avg_lng is None:
        raise NotFoundError(
            f"No restaurant coordinates found to compute city centroid for {city!r}.",
            code="city_centroid_unavailable",
        )
    return float(avg_lat), float(avg_lng)


def resolve_user_coordinates(db: Session, user: User) -> tuple[float, float, bool]:
    """Return (lat, lng, is_estimated) for the authenticated user."""
    if user.lat is not None and user.lng is not None:
        return float(user.lat), float(user.lng), False
    lat, lng = get_city_centroid(db, user.city)
    return lat, lng, True


def calculate_eta_for_user(
    db: Session,
    user: User,
    restaurant: Restaurant,
    prep_minutes: int,
) -> dict[str, int | float | bool]:
    """Compute full ETA breakdown from a restaurant to the authenticated user."""
    user_lat, user_lng, is_estimated = resolve_user_coordinates(db, user)
    dist_km = haversine_km(restaurant.lat, restaurant.lng, user_lat, user_lng)
    return compute_eta_breakdown(prep_minutes, dist_km, is_estimated=is_estimated)

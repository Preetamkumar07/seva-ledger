"""Haversine geolocation verification for volunteer field attendance.

Note: HTML5 Geolocation coordinates verify proximity to an event site within a
configured radius, which assists attendance logging but is not a foolproof
anti-spoofing identity proof.
"""

import math

EARTH_RADIUS_METERS = 6_371_000.0


def haversine_distance_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compute great-circle distance in meters between two WGS-84 coordinates."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(EARTH_RADIUS_METERS * c, 2)


def verify_event_proximity(
    *,
    volunteer_lat: float,
    volunteer_lng: float,
    event_lat: float,
    event_lng: float,
    allowed_radius_meters: int,
) -> dict:
    """Evaluate whether a volunteer coordinate falls within the event radius."""
    distance = haversine_distance_meters(volunteer_lat, volunteer_lng, event_lat, event_lng)
    within = distance <= float(allowed_radius_meters)
    return {
        "distance_meters": distance,
        "allowed_radius_meters": allowed_radius_meters,
        "within_radius": within,
        "status": "PRESENT" if within else "REJECTED_OUT_OF_RANGE",
    }

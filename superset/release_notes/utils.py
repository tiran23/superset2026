import re
from datetime import datetime

from marshmallow import ValidationError


def validate_date_dd_mm_yyyy(value: str) -> None:
    """
    Validate that the provided string is a valid date in dd-mm-yyyy format.

    Args:
        value: Date string to validate

    Raises:
        ValidationError: If date format is invalid
    """
    if not value:
        raise ValidationError("Date is required")

    date_pattern = re.compile(r"^\d{2}-\d{2}-\d{4}$")
    if not date_pattern.match(value):
        raise ValidationError("Date must be in dd-mm-yyyy format (e.g., 26-01-2026)")

    try:
        day, month, year = map(int, value.split("-"))
        datetime(year, month, day)
    except ValueError as e:
        raise ValidationError(f"Invalid date: {str(e)}") from e

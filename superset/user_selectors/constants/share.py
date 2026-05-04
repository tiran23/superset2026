from superset.constants import AppStringEnum


class ShareType(AppStringEnum):
    """Enum for share type"""

    ALL = "all"
    INTERNAL = "internal"
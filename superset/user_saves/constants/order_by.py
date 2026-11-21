from superset.constants import AppStringEnum


class UserSavesOrderBy(AppStringEnum):
    """Sorting keys of "My saves" page"""

    NEWEST = "newest"
    OLDEST = "oldest"
    NAME = "name"
    DASHBOARD = "dashboard"
    SLUG = "slug"
    VALUE_TYPE = "value_type"
    ORDER = "order"


DEFAULT_ORDER_BY = UserSavesOrderBy.NEWEST.value

COMMON_ORDER_BY = [
    UserSavesOrderBy.NEWEST.value,
    UserSavesOrderBy.OLDEST.value,
    UserSavesOrderBy.NAME.value,
    UserSavesOrderBy.ORDER.value,
]

USER_SELECTORS_ORDER_BY = COMMON_ORDER_BY + [
    UserSavesOrderBy.DASHBOARD.value,
    UserSavesOrderBy.SLUG.value,
]
USER_CUSTOM_SELECTORS_ORDER_BY = COMMON_ORDER_BY + [UserSavesOrderBy.VALUE_TYPE.value]
CUSTOM_PRODUCTS_ORDER_BY = COMMON_ORDER_BY

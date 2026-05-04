from superset.constants import AppStringEnum


class UserCustomSelectorsValueType(AppStringEnum):
    """Enum for user custom selectors value type"""

    MARKET = "MARKET"
    MARKET_100 = "MARKET_100"
    PRODUCT = "PRODUCT"
    PRODUCT_100 = "PRODUCT_100"
    PERIOD = "PERIOD"
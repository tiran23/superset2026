from typing import Any, TYPE_CHECKING, Optional

if TYPE_CHECKING:
    from superset.korus_plugin.custom_models import CustomProducts
else:
    CustomProducts = Any

CustomProductsList = list[CustomProducts]
CustomProductsOptional = Optional[CustomProducts]

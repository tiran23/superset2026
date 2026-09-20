from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import pandas as pd

# колонка -> {значение: порядковый номер из селектора}
DataframeSorting = dict[str, dict[Any, int]]


@dataclass
class ExportContext:
    """
    Служебные данные экспорта, передаются от сборки листа к процессорам viz_type.
    Раньше подмешивались в form_data ключами excelDataframeSorting,
    excelDataframeExtraData и korusExportInfo.
    """
    sorting: DataframeSorting = field(default_factory=dict)
    extra_data: pd.DataFrame = field(default_factory=pd.DataFrame)
    export_info: dict[str, Any] = field(default_factory=dict)

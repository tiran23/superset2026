from typing import Any, Mapping

# настройки чарта с фронта: внутри экспорта только читаются,
# служебные данные передаются через ExportContext
FormData = Mapping[str, Any]
VizParams = dict[str, Any]

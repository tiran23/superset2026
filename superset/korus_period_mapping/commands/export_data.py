import hashlib
import json
import logging
from datetime import datetime, timezone
from io import BytesIO
from zipfile import ZipFile

import yaml

from superset.commands.base import BaseCommand
from superset.constants import (
    EXPORT_IMPORT_PERIOD_MAP_VERSION,
    EXPORT_IMPORT_PERIOD_MAP_METADATA,
    EXPORT_IMPORT_PERIOD_MAP_DATA,
)
from superset.korus_period_mapping.constants import PeriodMapList
from superset.korus_period_mapping.services import PeriodMapRepository

logger = logging.getLogger(__name__)

class ExportPeriodMapCommand(BaseCommand):
    """
    Команда для экспорта сущностей PeriodMap в структурированный ZIP-архив.
    
    Эта команда выполняет экспорт данных PeriodMap в структурированный ZIP-файл,
    содержащий:
    - metadata.yaml: Метаданные экспорта, включая версию, временную метку и хэш содержимого
    - period_map/mappings.json: Сериализованные записи PeriodMap в формате JSON
    
    Экспортируемый архив предназначен для совместимости с соответствующей командой импорта
    для целей миграции между экземплярами Superset.
    """
    
    def __init__(self, period_map_repository: PeriodMapRepository):
        """
        Инициализация команды экспорта PeriodMap.

        Эта команда подготавливает и экспортирует все сущности PeriodMap из репозитория в 
        структурированный формат архива, содержащий файлы метаданных и данных для последующего импорта.

        Args:
            period_map_repository: Экземпляр репозитория, используемый для получения и экспорта объектов PeriodMap.
                                 Если указано None, создается экземпляр PeriodMapRepository по умолчанию.
                                 Значение по умолчанию: None
        """
        self._repository = period_map_repository if period_map_repository else PeriodMapRepository()
        self._metadata_file_name = EXPORT_IMPORT_PERIOD_MAP_METADATA
        self._data_file_name = EXPORT_IMPORT_PERIOD_MAP_DATA
        self._export_version = EXPORT_IMPORT_PERIOD_MAP_VERSION
        self._object_name = "PeriodMap"

    def run(self) -> bytes:
        """
        Выполнение процесса экспорта PeriodMap.

        Этот метод:
        1. Проверяет наличие данных в репозитории, пригодных для экспорта
        2. Получает все сущности PeriodMap из репозитория
        3. Сериализует данные в формате JSON
        4. Создает файл метаданных с информацией об экспорте и контрольной суммой
        5. Упаковывает оба файла в ZIP-архив

        Returns:
            Полное содержимое ZIP-архива в виде байтов, содержащее:
            - period_map/mappings.json: Сериализованные данные PeriodMap
            - metadata.yaml: Метаданные экспорта, включая версию, временную метку, хэш
        """
        logger.debug(f"{self._object_name} export process started")
        logger.info(f"{self._object_name} export process started")
        
        self.validate()
        logger.debug("Export validation passed")
        
        logger.debug(f"Retrieving {self._object_name} objects from repository")
        period_map_list = self._repository.get_all()
        logger.debug(f"Retrieved {len(period_map_list)} {self._object_name} objects")

        logger.debug("Creating ZIP buffer")
        zip_buffer = BytesIO()
        
        with ZipFile(zip_buffer, 'w') as zip_file:
            logger.debug(f"Exporting {self._object_name} data to JSON")
            data_content = self._export_data(period_map_list)
            zip_file.writestr(self._data_file_name, data_content)
            logger.debug(f"{self._object_name} data written to ZIP: {self._data_file_name}")
            
            logger.debug("Exporting metadata to YAML")
            metadata_content = self._export_metadata(period_map_list, data_content)
            zip_file.writestr(self._metadata_file_name, metadata_content)
            logger.debug(f"Metadata written to ZIP: {self._metadata_file_name}")
        
        zip_buffer.seek(0)
        zip_content = zip_buffer.getvalue()

        logger.debug(f"{self._object_name} export process finished")
        logger.info(f"{self._object_name} export process finished")
        
        return zip_content
        
    
    def validate(self) -> None:
        """
        Проверка параметров экспорта и пригодности данных.

        Этот метод гарантирует, что:
        1. Доступен валидный экземпляр репозитория
        2. В репозитории присутствуют объекты PeriodMap, которые можно экспортировать

        Raises:
            ValueError: Если репозиторий равен None или если нет объектов PeriodMap для экспорта.
                       Сообщения об ошибках включают:
                       - "PeriodMapRepository is required" - если репозиторий не предоставлен
                       - "No PeriodMap objects found to export" - если репозиторий пуст
        """
        logger.debug("Validating export parameters")
        
        if not self._repository:
            logger.error("Validation failed: repository is required")
            raise ValueError("PeriodMapRepository is required")

        data_count = self._repository.get_count()
        logger.debug(f"Found {data_count} {self._object_name} objects in repository")
        
        if data_count == 0:
            logger.error(f"No {self._object_name} objects found to export")
            raise ValueError(f"No {self._object_name} objects found to export")
        
        logger.debug("Export validation completed successfully")

    
    def _export_metadata(self, data: PeriodMapList, data_content: str) -> str:
        """
        Генерация содержимого файла metadata.yaml для экспортного архива.

        Этот метод создает метаданные, содержащие информацию о версии, временную метку экспорта,
        количество записей и MD5-хэш содержимого данных для проверки целостности.

        Args:
            data: Список экспортируемых объектов PeriodMap. Длина этого списка 
                  определяет поле total_records в метаданных.
            data_content: JSON-строка экспортированных данных PeriodMap.
                         Используется для вычисления hash_sum для проверки целостности данных.

        Returns:
            Строка в формате YAML, содержащая структуру метаданных со следующими ключами:
            - version: Константа версии формата экспорта
            - type: Тип экспортируемого объекта (например, "PeriodMap")
            - timestamp: Временная метка создания экспорта в формате ISO 8601 UTC
            - export_info: Словарь, содержащий:
                - total_records: Количество экспортированных объектов
                - source_system: Идентификатор систем-источника ("superset")
                - description: Человеко-читаемое описание экспорта
                - hash_sum: MD5-хэш содержимого данных для проверки целостности
        """
        logger.debug(f"Creating metadata for {len(data)} {self._object_name} objects")
        
        metadata_timestamp = datetime.now(tz=timezone.utc).isoformat()
        metadata = {
            "version": self._export_version,
            "type": self._object_name,
            "timestamp": metadata_timestamp,
            "export_info": {
                "total_records": len(data),
                "source_system": "superset",
                "description": f"Export of {self._object_name} objects for migration",
                "hash_sum": hashlib.md5(data_content.encode()).hexdigest()
            }
        }
        
        logger.debug(
            f"Metadata created with version: {self._export_version}, "
            f"timestamp: {metadata_timestamp}"
        )
        
        return yaml.safe_dump(metadata, sort_keys=False)
    
    def _export_data(self, period_map_list: PeriodMapList) -> str:
        """
        Сериализация списка PeriodMap в строку формата JSON.

        Этот метод преобразует список объектов сущностей PeriodMap в JSON-массив путем:
        1. Вызова метода to_json() для каждого экземпляра PeriodMap
        2. Сериализации полученного массива с читаемым отступом
        3. Обеспечения правильного кодирования (UTF-8) для символов вне ASCII

        Args:
            period_map_list: Список объектов PeriodMap для сериализации.
                            Каждый объект должен иметь валидный метод to_json().

        Returns:
            Корректное строковое представление JSON-списка данных, отформатированное:
            - 2-символьным отступом для удобства чтения
            - UTF-8 кодировкой (ensure_ascii=False) для сохранения русских символов
            - Размер содержимого отслеживается через логирование (в символах)

        Raises:
            AttributeError: Если какой-либо объект PeriodMap не имеет метода to_json()
            TypeError: Если любой объект в списке не может быть конвертирован в JSON
        """
        logger.debug(f"Converting {len(period_map_list)} {self._object_name} objects to dictionary")
        data = [period_map.to_json() for period_map in period_map_list]
        
        logger.debug(f"Serializing {self._object_name} objects to JSON")
        json_content = json.dumps(data, indent=2, ensure_ascii=False)
        logger.debug(
            f"{self._object_name} objects serialized, "
            f"content size: {len(json_content)} characters"
        )
        
        return json_content
    
import json
import logging
from io import BytesIO
from zipfile import ZipFile
from datetime import datetime, timezone
import hashlib

import yaml

from superset.commands.base import BaseCommand
from superset.korus_plugin.custom_models import BiFactList
from superset.bi_facts.services.bi_fact_repository import BiFactRepository
from superset.bi_facts.constants import BiFactListDict
from superset.constants import EXPORT_IMPORT_BI_FACTS_VERSION

logger = logging.getLogger(__name__)

class ExportBiFactsCommand(BaseCommand):
    """
    Command for exporting BI Facts to ZIP archive.
    
    This command handles the export of BI Facts data to a structured ZIP file
    containing metadata.yaml and bi_facts/facts.json files.
    """
    
    def __init__(self, bi_fact_repository: BiFactRepository):
        """
        Initialize export command.

        Args:
            bi_fact_repository: The repository to use for exporting BI Facts
        """
        self.bi_fact_repository = bi_fact_repository if bi_fact_repository else BiFactRepository()
        self.yaml_file_name = "metadata.yaml"
        self.facts_file_name = "bi_facts/facts.json"
        self.export_version = EXPORT_IMPORT_BI_FACTS_VERSION

    def run(self) -> bytes:
        """
        Execute the export process.
        
        Returns:
            ZIP file content as bytes
        """
        logger.debug("Starting BI Facts export process")
        logger.info("Executing export command")
        
        self.validate()
        logger.debug("Export validation passed")
        
        logger.debug("Retrieving all BI Facts from repository")
        facts = self.bi_fact_repository.get_all()
        logger.info("Retrieved %s BI Facts for export", len(facts))

        logger.debug("Creating ZIP buffer")
        zip_buffer = BytesIO()
        
        with ZipFile(zip_buffer, 'w') as zip_file:
            logger.debug("Exporting facts data to JSON")
            content = self._export_facts(facts)
            zip_file.writestr(self.facts_file_name, content)
            logger.debug("Facts data written to ZIP: %s", self.facts_file_name)
            
            logger.debug("Exporting metadata to YAML")
            content = self._export_metadata(facts, content)
            zip_file.writestr(self.yaml_file_name, content)
            logger.debug("Metadata written to ZIP: %s", self.yaml_file_name)
        
        zip_buffer.seek(0)
        zip_content = zip_buffer.getvalue()
        logger.info("BI Facts export completed successfully")
        logger.debug("ZIP file size: %s bytes", len(zip_content))
        
        return zip_content
        
    
    def validate(self) -> None:
        """
        Validate export parameters and data.
        
        Raises:
            CommandException: If validation fails
        """
        logger.debug("Validating export parameters")
        
        if not self.bi_fact_repository:
            logger.error("BiFactRepository validation failed: repository is required")
            raise ValueError("BiFactRepository is required")

        facts_count = self.bi_fact_repository.get_count()
        logger.debug("Found %s BI Facts in repository", facts_count)
        
        if facts_count == 0:
            logger.error("No BI Facts found to export")
            raise ValueError("No BI Facts found to export")
        
        logger.debug("Export validation completed successfully")

    
    def _export_metadata(self, facts: list[BiFactList], facts_content: str) -> str:
        """
        Export metadata.yaml file.
        
        Args:
            facts: List of BI Facts to export
            
        Returns:
            Metadata content
        """
        logger.debug("Creating metadata for %s facts", len(facts))
        
        metadata = {
            "version": self.export_version,
            "type": "bi_facts",
            "timestamp": datetime.now(tz=timezone.utc).isoformat(),
            "export_info": {
                "total_records": len(facts),
                "source_system": "superset",
                "description": "Export of BI Facts for migration",
                "hash_sum": hashlib.md5(facts_content.encode()).hexdigest()
            }
        }
        
        logger.debug("Metadata created with version: %s, timestamp: %s", 
                    self.export_version, metadata["timestamp"])
        
        return yaml.safe_dump(metadata, sort_keys=False)
    
    def _export_facts(self, facts: list[BiFactList]) -> str:
        """
        Export facts data to JSON file.
        
        Args:
            facts: List of BI Facts to export
            
        Returns:
            Facts content
        """
        logger.debug("Converting %s facts to dictionary format", len(facts))
        facts_data = [self._fact_to_dict(fact) for fact in facts]
        
        logger.debug("Serializing facts data to JSON")
        json_content = json.dumps(facts_data, indent=2, ensure_ascii=False)
        logger.debug("Facts data serialized, content size: %s characters", len(json_content))
        
        return json_content
    
    def _fact_to_dict(self, fact: BiFactList) -> BiFactListDict:
        """
        Convert BiFactList object to dictionary.
        
        Args:
            fact: BiFactList object to convert
            
        Returns:
            Dictionary representation of the fact
        """
        return {
            "ext_code": fact.ext_code,
            "sdesc": fact.sdesc,
            "ldesc": fact.ldesc,
            "sdesc_ru": fact.sdesc_ru,
            "ldesc_ru": fact.ldesc_ru,
            "calc_rule": fact.calc_rule,
            "calc_rule_ru": fact.calc_rule_ru,
            "calc_rule_ecode": fact.calc_rule_ecode,
            "calc_rule_sql": fact.calc_rule_sql,
            "fact_type": fact.fact_type,
            "definition": fact.definition,
            "aggr_per": fact.aggr_per,
            "aggr_prod": fact.aggr_prod,
            "aggr_mkt": fact.aggr_mkt,
            "source_data_column": fact.source_data_column,
            "show_estimation_mark": fact.show_estimation_mark,
            "name_rating": fact.name_rating,
            "display_order_rating": fact.display_order_rating,
        }

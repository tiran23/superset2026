import json
import logging
import yaml
from io import BytesIO
from zipfile import ZipFile
import hashlib
from typing import Optional

from superset.commands.base import BaseCommand
from superset.bi_facts.services.bi_fact_repository import BiFactRepository
from superset.korus_plugin.custom_models import BiFactList
from superset.constants import (
    BI_FACTS_COLUMNS_FOR_JSON,
    EXPORT_IMPORT_BI_FACTS_VERSION,
    IMPORT_STATUS_MAPPING,
)
from superset.bi_facts.constants import ImportStats, ImportResult
from superset.bi_facts.services.formula_parser import BiFactFormulaParser

logger = logging.getLogger(__name__)


class ImportBiFactsCommand(BaseCommand):
    """
    Command for importing BI Facts from ZIP archive.
    
    This command handles the import of BI Facts data from a structured ZIP file
    containing metadata.yaml and bi_facts/facts.json files.
    """
    
    def __init__(self, bi_fact_repository: BiFactRepository, zip_content: bytes, is_check: Optional[bool] = None):
        """
        Initialize import command.
        
        Args:
            zip_content: ZIP file content as bytes
            is_check: If True, only check the import and do not create or update facts
        """
        self.zip_content = zip_content
        self.repository = bi_fact_repository if bi_fact_repository else BiFactRepository()
        self._metadata = None
        self._facts_data = None
        self.import_version = EXPORT_IMPORT_BI_FACTS_VERSION
        self.bi_fact_formula_parser = BiFactFormulaParser()
        self.records = None
        self.is_check = is_check
    
    def run(self) -> ImportStats:
        """
        Execute the import process.
        
        Returns:
            Import result with statistics
        """
        logger.debug("Starting BI Facts import process")
        logger.info("Executing import command")
        
        self.validate()
        logger.debug("Import validation passed")
        
        self._load_zip_data()
        logger.debug("ZIP data loaded successfully")
        
        self._validate_metadata()
        logger.debug("Metadata validation passed")
        
        logger.info("Processing %s facts for import", len(self._facts_data))
        
        stats: ImportStats = {
            "updated": 0,
            "created": 0,
            "skipped": 0,
            "errors": 0,
            "total_imported": len(self._facts_data),
            "updated_facts": [],
            "created_facts": [],
            "skipped_facts": [],
            "errors_facts": []
        }
        
        for i, fact_data in enumerate(self._facts_data, 1):
            try:
                ext_code = fact_data["ext_code"]
                logger.debug("Processing fact %s/%s: %s", i, len(self._facts_data), ext_code)
                
                if existing_fact := self.repository.get_by_ext_code(ext_code):
                    logger.debug("Fact %s already exists, checking for changes", ext_code)
                    if self._is_fact_identical(fact_data, existing_fact):
                        logger.debug("Fact %s is identical, skipping", ext_code)
                        stats["skipped"] += 1
                        stats["skipped_facts"].append(fact_data)
                    else:
                        logger.debug("Fact %s has changes, updating", ext_code)
                        self._update_fact(fact_data)
                        stats["updated"] += 1
                        stats["updated_facts"].append(fact_data)
                else:
                    logger.debug("Fact %s is new, creating", ext_code)
                    self._create_fact(fact_data)
                    stats["created"] += 1
                    stats["created_facts"].append(fact_data)
            except Exception as e:
                logger.error("Error processing fact %s: %s", ext_code, str(e), exc_info=True)
                stats["errors"] += 1
                stats["errors_facts"].append({
                    "fact_data": fact_data,
                    "ext_code": ext_code,
                    "error": str(e)
                })

        self.records = None
        
        logger.info("Import completed: %s created, %s updated, %s skipped, %s errors", 
                   stats["created"], stats["updated"], stats["skipped"], stats["errors"])
        logger.debug("Import statistics: %s", stats)

        if self.is_check:
            stats["_status"] = IMPORT_STATUS_MAPPING["CHECKED"]
        else:
            stats["_status"] = IMPORT_STATUS_MAPPING["IMPORTED"]

        return stats
    
    def validate(self) -> None:
        """
        Validate import data and ZIP structure.
        
        Raises:
            CommandException: If validation fails
        """
        logger.debug("Validating import parameters and ZIP structure")
        
        if not self.zip_content:
            logger.error("ZIP content validation failed: content is required")
            raise ValueError("ZIP content is required")

        logger.debug("Checking ZIP file structure")
        with ZipFile(BytesIO(self.zip_content), 'r') as zip_file:
            file_list = zip_file.namelist()
            logger.debug("ZIP file contains: %s", file_list)

            if "metadata.yaml" not in file_list:
                logger.error("Required file metadata.yaml not found in ZIP")
                raise ValueError("metadata.yaml not found in ZIP")
                
            if "bi_facts/facts.json" not in file_list:
                logger.error("Required file bi_facts/facts.json not found in ZIP")
                raise ValueError("bi_facts/facts.json not found in ZIP")
        
        logger.debug("ZIP structure validation passed")
    
    def _validate_metadata(self) -> None:
        """Validate metadata.yaml file."""
        logger.debug("Validating metadata and hash sum")
        
        hash_sum = self._metadata["export_info"]["hash_sum"]
        facts_data = self._facts_data
        calculated_hash = hashlib.md5(json.dumps(facts_data, indent=2, ensure_ascii=False).encode()).hexdigest()
        
        if calculated_hash != hash_sum:
            logger.error("Hash sum validation failed: calculated %s, expected %s", calculated_hash, hash_sum)
            raise ValueError("Hash sum of facts data does not match")
        
        logger.debug("Hash sum validation passed")
        
        metadata_version = self._metadata["version"]
        if metadata_version != self.import_version:
            logger.error("Version mismatch: import version %s does not match %s", metadata_version, self.import_version)
            raise ValueError(f"Import version {metadata_version} does not match {self.import_version}")
        
        logger.debug("Metadata validation passed")
    
    def _load_zip_data(self) -> None:
        """Load data from ZIP file."""
        logger.debug("Loading data from ZIP file")
        
        with ZipFile(BytesIO(self.zip_content), 'r') as zip_file:
            logger.debug("Reading metadata.yaml from ZIP")
            metadata_content = zip_file.read("metadata.yaml").decode('utf-8')
            self._metadata = yaml.safe_load(metadata_content)
            logger.debug("Metadata loaded successfully")
            
            logger.debug("Reading bi_facts/facts.json from ZIP")
            facts_content = zip_file.read("bi_facts/facts.json").decode('utf-8')
            self._facts_data = json.loads(facts_content)
            logger.debug("Facts data loaded: %s facts", len(self._facts_data))
    
    def _update_fact(self, fact_data: ImportResult) -> None:
        """
        Update existing fact by ext_code.
        
        Args:
            fact_data: Import result
        """
        ext_code = fact_data["ext_code"]
        logger.debug("Updating existing fact: %s", ext_code)
        
        existing_fact = self.repository.get_by_ext_code(ext_code)
        
        if existing_fact:
            update_data = {k: v for k, v in fact_data.items() 
                          if k not in ["ext_code", "id"] and k in BI_FACTS_COLUMNS_FOR_JSON}
            
            logger.debug("Parsing formula for fact: %s", ext_code)
            update_data["calc_rule_sql_parsed"] = self._parse_fact_formula(update_data["calc_rule_sql"])
            if self.is_check:
                return
            self.repository.update(existing_fact.id, update_data)
            logger.debug("Fact updated successfully: %s", ext_code)
    
    def _create_fact(self, fact_data: ImportResult) -> None:
        """
        Create new fact.
        
        Args:
            fact_data: Import result
        """
        ext_code = fact_data["ext_code"]
        logger.debug("Creating new fact: %s", ext_code)
        
        fact_data_clean = {k: v for k, v in fact_data.items() if k != "id" and k in BI_FACTS_COLUMNS_FOR_JSON}
        
        logger.debug("Parsing formula for new fact: %s", ext_code)
        fact_data_clean["calc_rule_sql_parsed"] = self._parse_fact_formula(fact_data_clean["calc_rule_sql"])
        if self.is_check:
            return
        new_fact = BiFactList(**fact_data_clean)
        self.repository.create(new_fact)
        logger.debug("New fact created successfully: %s", ext_code)
    
    def _is_fact_identical(self, fact_data: ImportResult, existing_fact: BiFactList) -> bool:
        """
        Check if imported fact is identical to existing fact.
        
        Args:
            fact_data: Import result
            existing_fact: Existing fact
        
        Returns:
            True if imported fact is identical to existing fact, False otherwise
        """
        
        for field in BI_FACTS_COLUMNS_FOR_JSON:
            import_value = fact_data.get(field)
            existing_value = getattr(existing_fact, field)

            if import_value is None and existing_value is None:
                continue
            if import_value is None or existing_value is None:
                return False
            if str(import_value) != str(existing_value):
                return False
        
        return True

    def _parse_fact_formula(self, formula: str) -> str:
        """
        Parse fact data.
        
        Args:
            formula: Formula to parse
        """
        logger.debug("Parsing formula: %s", formula)
        
        if self.records is None:
            logger.debug("Loading records for formula parser")
            self.records = self.repository.get_for_parser()
        
        parsed_formula = self.bi_fact_formula_parser.expand_formula(formula, self.records)
        result = str(parsed_formula) if parsed_formula is not None else formula
        logger.debug("Formula parsed: %s -> %s", formula, result)
        
        return result

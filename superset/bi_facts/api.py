import logging

from flask import request, Response, send_file
from flask_appbuilder.api import expose, protect, safe, permission_name
from marshmallow import ValidationError
from datetime import datetime
from io import BytesIO

from superset.constants import MODEL_API_RW_METHOD_PERMISSION_MAP, FACT_TYPE_MAPPING
from superset.extensions import event_logger
from superset.views.base_api import BaseSupersetApi, requires_json, statsd_metrics
from superset.korus_plugin.custom_models import BiFactList
from superset.bi_facts.schemas import (
    BiFactCreateSchema,
    BiFactPatchUpdateSchema,
    BiFactResponseSchema,
    ParseAllResponseSchema,
    ParseSingleResponseSchema,
    BiFactQuerySchema,
    GetByFilterSchema,
    ImportResponseSchema,
    ImportErrorSchema,
)
from superset.bi_facts.exceptions import ParserError, DuplicateFieldError, InvalidFilterValueError
from superset.bi_facts.helpers import BiFactHelpers
from superset.bi_facts.commands import ExportBiFactsCommand
from superset.bi_facts.commands.import_data import ImportBiFactsCommand


logger = logging.getLogger(__name__)


class BiFactsRestApi(BaseSupersetApi, BiFactHelpers):
    method_permission_name = MODEL_API_RW_METHOD_PERMISSION_MAP
    allow_browser_login = True
    class_permission_name = "BiFactList"
    resource_name = "bi_facts"
    openapi_spec_tag = "BI Facts"
    openapi_spec_component_schemas = (
        BiFactCreateSchema,
        BiFactPatchUpdateSchema,
        BiFactResponseSchema,
        ParseAllResponseSchema,
        ParseSingleResponseSchema,
        BiFactQuerySchema,
        GetByFilterSchema,
        ImportResponseSchema,
        ImportErrorSchema,
    )

    def __init__(self):
        BaseSupersetApi.__init__(self)
        BiFactHelpers.__init__(self)
        self.create_schema = BiFactCreateSchema()
        self.update_schema = BiFactPatchUpdateSchema()
        self.response_schema = BiFactResponseSchema()
        self.parse_all_schema = ParseAllResponseSchema()
        self.parse_single_schema = ParseSingleResponseSchema()
        self.query_schema = BiFactQuerySchema()
        self.get_by_filter_schema = GetByFilterSchema()
        self.import_schema = ImportResponseSchema()
        self.export_command = ExportBiFactsCommand(self.bi_fact_repository)

    @expose("/", methods=("GET",))
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.get_list",
        log_to_statsd=True,
    )
    def get_list(self) -> Response:
        """Get list of BI Facts
        ---
        get:
          summary: Get a list of BI Facts
          description: "Retrieves a list of all BI Facts with their metadata and calculation rules.<br/>Supports sorting by any field.<br/>Returns complete information about each fact, including descriptions in Russian and English, calculation rules and aggregations.<br/><br/><b>Functionality:</b><br/>- Retrieves all records from bi_fact_list table<br/>- Sorting by any field (default by id)<br/>- Returns complete information about each fact<br/><br/><b>Parameters:</b><br/>- order_by (optional) - Field to sort by (default: id)<br/>- order_direction (optional) - Sort direction: asc or desc (default: asc)"
          security:
            - jwt: []
          parameters:
            - in: query
              name: order_by
              required: false
              schema:
                type: string
                enum: [id, ext_code, sdesc, ldesc, sdesc_ru, ldesc_ru, calc_rule, calc_rule_ru, calc_rule_ecode, calc_rule_sql, fact_type, definition, aggr_per, aggr_prod, aggr_mkt, calc_rule_sql_parsed, source_data_column, name_rating, display_order_rating]
                default: id
              description: Field to sort by
            - in: query
              name: order_direction
              required: false
              schema:
                type: string
                enum: [asc, desc]
                default: asc
              description: Sort direction
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    type: array
                    items:
                      $ref: '#/components/schemas/BiFactResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Getting list of BI Facts by query params")
        logger.info("Processing get_list request")
        
        try:
            query_params = self.query_schema.load(request.args)
            logger.debug("Query parameters validated: %s", query_params)
            
            results = self.bi_fact_repository.get_all_sorted(
                order_by=query_params['order_by'],
                order_direction=query_params['order_direction']
            )
            
            logger.info("Retrieved %s BI Facts from database", len(results))
            result = self.response_schema.dump(results, many=True)
            logger.debug("Response serialized successfully")
            
            return self.response(200, result=result)
            
        except ValidationError as e:
            logger.error("Validation error in get_list: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())
            
        except Exception as e:
            logger.error("Error getting list of BI Facts: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting list of BI Facts by query params")

    @expose("/by-order/<int:order_id>", methods=("GET",))
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.get_filtered_list",
        log_to_statsd=True,
    )
    def get_filtered_list(self, order_id: int) -> Response:
        """Get filtered list of BI Facts by order id
        ---
        get:
          summary: Get a filtered list of BI Facts by order id
          description: "Retrieves a filtered list of BI Facts by order id.<br/><br/><b>Functionality:</b><br/>- Retrieves a list of BI Facts by order id<br/>- Returns complete information about each fact<br/>- Returns 404 if order not found<br/><br/><b>Required parameters:</b><br/>- order_id (integer) - Unique identifier of the order to get BI Facts for"
          security:
            - jwt: []
          parameters:
            - in: path
              name: order_id
              required: true
              schema:
                type: integer
              description: ID of the order to get BI Facts for
              example: 1
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    type: array
                    items:
                      $ref: '#/components/schemas/BiFactResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        try:
            results = self._get_bi_facts_by_order_id(order_id)
            logger.info("Retrieved %s BI Facts for order_id=%s", len(results), order_id)
            return self.response(200, result=self.response_schema.dump(results, many=True))
        except Exception as e:
            logger.error("Error getting filtered BI Facts: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting filtered BI Facts")
    
    @expose("/<int:id>", methods=("GET",))
    @protect()
    @safe
    @statsd_metrics
    @permission_name("read")
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.get",
        log_to_statsd=True,
    )
    def get(self, id: int) -> Response:
        """Get BI Fact by id
        ---
        get:
          summary: Get a BI Fact by id
          description: "Retrieves a specific BI Fact by its ID with complete metadata and calculation rules.<br/><br/><b>Functionality:</b><br/>- Retrieves a single BI Fact record by ID<br/>- Returns complete information including all fields<br/>- Returns 404 if fact not found<br/><br/><b>Required parameters:</b><br/>- id (integer) - Unique identifier of the BI Fact"
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the BI Fact
              example: 1
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/BiFactResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Getting BI Fact by id: %s", id)
        logger.info("Processing get request for BI Fact")
        
        try:
            bi_fact = self.bi_fact_repository.get_by_id(id)
            if not bi_fact:
                logger.warning("BI Fact not found with id: %s", id)
                return self.response(404, message="BI Fact not found")
            
            logger.info("BI Fact retrieved successfully: %s", bi_fact.ext_code)
            result = self.response_schema.dump(bi_fact)
            logger.debug("Response serialized successfully")
            
            return self.response(200, result=result)
            
        except ValidationError as e:
            logger.error("Validation error in get: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())
            
        except Exception as e:
            logger.error("Error getting BI Fact by id: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting BI Fact by id")
    
    @expose("/find-by-key", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @permission_name("read")
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.find_by_key",
        log_to_statsd=True,
    )
    def find_by_key(self) -> Response:
        """Find BI Facts by filter
        ---
        post:
          summary: Find BI Facts by filter
          description: "Search BI Facts by specified filter criteria. Supports multiple filters with different search types. Returns all records matching all specified criteria.<br/><br/><b>Functionality:</b><br/>- Search by one or multiple fields simultaneously<br/>- Support for exact and partial search<br/>- Logical AND between all filters<br/>- Returns complete information about found records<br/><br/><b>Required fields in request:</b><br/>- key (string) - Field to search in<br/>- value (string) - Value to search for<br/>- is_extract_match (boolean) - Search type<br/><br/><b>Available search fields (key):</b><br/>- ext_code - External fact code (unique identifier)<br/>- sdesc - Short description in English<br/>- ldesc - Long description in English<br/>- sdesc_ru - Short description in Russian<br/>- ldesc_ru - Long description in Russian<br/>- calc_rule - Calculation rule in English<br/>- calc_rule_ru - Calculation rule in Russian<br/>- calc_rule_ecode - Calculation rule with codes<br/>- calc_rule_sql - SQL calculation rule<br/>- fact_type - Fact type (e.g., 'Расчётный', 'Базовый')<br/>- definition - Fact definition<br/>- aggr_per - Aggregation by periods<br/>- aggr_prod - Aggregation by products<br/>- aggr_mkt - Aggregation by markets<br/>- calc_rule_sql_parsed - Parsed SQL rule<br/>- source_data_column - Source data column<br/>- name_rating - Fact name in the rating window<br/>- display_order_rating - Fact position in the rating dropdown<br/><br/><b>Search types (is_extract_match):</b><br/>- true - Exact match<br/>- false - Partial match"
          security:
            - jwt: []
          requestBody:
            description: List of filter criteria
            required: true
            content:
              application/json:
                schema:
                  type: array
                  items:
                    $ref: '#/components/schemas/GetByFilterSchema'
                example:
                  - key: "ext_code"
                    value: "PU"
                    is_extract_match: true
                  - key: "fact_type"
                    value: "Расчётный"
                    is_extract_match: false
                  - key: "source_data_column"
                    value: "net_revenue"
                    is_extract_match: true
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    type: array
                    items:
                      $ref: '#/components/schemas/BiFactResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Finding BI Facts by filter")
        logger.info("Processing find_by_key request")
        
        try:
            filters_data = self.get_by_filter_schema.load(request.json, many=True)
            logger.debug("Filter data validated: %s filters", len(filters_data))
            
            results = self._find_by_filter(filters_data)
            logger.info("Found %s BI Facts matching filters", len(results))
            
            serialized_results = self.response_schema.dump(results, many=True)
            logger.debug("Response serialized successfully")
            
            return self.response(200, result=serialized_results)
            
        except ValidationError as e:
            logger.error("Validation error in find_by_key: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())
            
        except InvalidFilterValueError as e:
            logger.error("Invalid Filter Value error in find_by_key: %s", str(e))
            return self.response(422, message=str(e))

        except Exception as e:
            logger.error("Error finding BI Facts by key: %s", str(e), exc_info=True)
            return self.response(500, message="Error finding BI Facts by key")

    @expose("/<int:id>", methods=("DELETE",))
    @protect()
    @safe
    @statsd_metrics
    @permission_name("write")
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.delete",
        log_to_statsd=True,
    )
    def delete(self, id: int) -> Response:
        """Delete BI Fact by id
        ---
        delete:
          summary: Delete a BI Fact by id
          description: "Deletes a BI Fact by its ID. Checks for dependencies before deletion.<br/><br/><b>Functionality:</b><br/>- Deletes a BI Fact record by ID<br/>- Checks if fact is used in other formulas<br/>- Prevents deletion if dependencies exist<br/>- Returns 400 if fact is in use<br/><br/><b>Required parameters:</b><br/>- id (integer) - Unique identifier of the BI Fact to delete"
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the BI Fact to delete
              example: 1
          responses:
            204:
              description: No content
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      message:
                        type: string
                        example: "BI Fact deleted successfully"
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Deleting BI Fact by id: %s", id)
        logger.info("Processing delete request for BI Fact")
        
        try:
            bi_fact = self.bi_fact_repository.get_by_id(id)
            if not bi_fact:
                logger.warning("BI Fact not found with id: %s", id)
                return self.response(404, message="BI Fact not found")
            
            logger.debug("Checking dependencies for BI Fact: %s", bi_fact.ext_code)
            usage_message = self._delete_bi_fact(bi_fact)
            if usage_message:
                logger.warning("Cannot delete BI Fact '%s' - used in formulas: %s", bi_fact.ext_code, usage_message)
                return self.response(400, message=f"BI Fact '{bi_fact.ext_code}' cannot be deleted because it is used in the following formulas: {usage_message}")

            # очищаем кеш формул для фактов в SqlaTable
            from superset.connectors.sqla.models import SqlaTable
            SqlaTable.clear_facts_mapping_cache()
            logger.info("BI Fact deleted successfully: %s", bi_fact.ext_code)
            logger.debug("Cache cleared after deletion")
            
            return self.response(204, result="BI Fact deleted successfully")
            
        except ValidationError as e:
            logger.error("Validation error in delete: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())
            
        except Exception as e:
            logger.error("Error deleting BI Fact by id: %s", str(e), exc_info=True)
            return self.response(500, message=f"Error deleting BI Fact by id")
    
    @expose("/", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @permission_name("write")
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.post",
        log_to_statsd=True,
    )
    @requires_json
    def post(self) -> Response:
        """
        Create a new BI Fact
        ---
        post:
          summary: Create a new BI Fact
          description: "Creates a new BI Fact with the provided data. The calc_rule will be automatically parsed and expanded using existing BI Facts.<br/><br/><b>Functionality:</b><br/>- Creates a new BI Fact record in the database<br/>- Automatically parses and expands calculation rules<br/>- Validates ext_code uniqueness<br/>- Updates calc_rule_sql_parsed field with parsed formula<br/><br/><b>Required fields:</b><br/>- ext_code (string) - External code (must be unique)<br/>- calc_rule_sql (string) - SQL calculation rule<br/>- fact_type (string) - Type of fact (e.g., 'Расчётный', 'Базовый')<br/>- sdesc_ru (string) - Short description in Russian<br/><br/><b>Optional fields:</b><br/>- sdesc (string) - Short description in English<br/>- ldesc (string) - Long description in English<br/>- ldesc_ru (string) - Long description in Russian<br/>- calc_rule (string) - Calculation rule in English<br/>- calc_rule_ru (string) - Calculation rule in Russian<br/>- calc_rule_ecode (string) - Calculation rule with codes<br/>- definition (string) - Fact definition<br/>- aggr_per (string) - Aggregation by periods<br/>- aggr_prod (string) - Aggregation by products<br/>- aggr_mkt (string) - Aggregation by markets<br/>- source_data_column (string) - Source data column<br/>- show_estimation_mark (boolean) - Show estimation mark for the fact<br/>- name_rating (string) - Fact name shown in the product rating window. Empty value hides the fact from rating<br/>- display_order_rating (integer) - Fact position in the rating dropdown. Empty values go last, alphabetically"
          security:
            - jwt: []
          requestBody:
            description: BI Fact data for creation
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/BiFactCreateSchema'
                example:
                  ext_code: "PU"
                  sdesc: "Price per Unit"
                  ldesc: "Price per Unit"
                  sdesc_ru: "Цена за упаковку"
                  ldesc_ru: "Средняя цена за упаковку"
                  calc_rule: "Sales Value / Sales Units"
                  calc_rule_ru: "Продажи, руб. / Продажи в упаковках"
                  calc_rule_ecode: "V / U"
                  calc_rule_sql: "V_CUR / U_CUR"
                  fact_type: "Расчётный"
                  definition: "Средневзвешенная цена за упаковку продукта. Например, продажи Бренда составили 600 тыс. рублей, в упаковках - 8 тыс. Средняя цена за упаковку Бренда = 600 000 / 8 000 = 75 руб/уп."
                  aggr_per: "Сумма переменных -> расчёт формулы"
                  aggr_prod: "Сумма переменных -> расчёт формулы"
                  aggr_mkt: "Сумма переменных -> расчёт формулы"
                  source_data_column: null
                  show_estimation_mark: false
                  name_rating: null
                  display_order_rating: null
          responses:
            201:
              description: BI Fact created successfully
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      data:
                        $ref: '#/components/schemas/BiFactResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            422:
              $ref: '#/components/responses/422'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Creating new BI Fact")
        logger.info("Processing post request for BI Fact creation")
        
        try:
            data = self.create_schema.load(request.json)
            logger.debug("Create data validated for ext_code: %s", data.get('ext_code'))
            
            # if self.bi_fact_repository.exists_by_ext_code(data['ext_code']):
            #     logger.warning("BI Fact with ext_code '%s' already exists", data['ext_code'])
            #     return self.response(400, message=f"Record with this ext_code: {data['ext_code']} already exists")

            self._check_unique_fields(data)
                        
            self._validate_source_data_column(data)
    
            if data.get('calc_rule_sql'):
                logger.debug("Processing SQL formula for BI Fact: %s", data['ext_code'])
                parsed_result = self._process_data(data['calc_rule_sql'])
                if parsed_result is None:
                    logger.error("Invalid SQL formula for BI Fact: %s", data['ext_code'])
                    return self.response(400, message="Invalid SQL formula")
                data['calc_rule_sql_parsed'] = str(parsed_result)
                logger.debug("SQL formula parsed successfully")
            
            new_bi_fact = BiFactList(**data)
            self.bi_fact_repository.create(new_bi_fact)
            logger.info("BI Fact created successfully: %s", new_bi_fact.ext_code)

            # очищаем кеш формул для фактов в SqlaTable
            from superset.connectors.sqla.models import SqlaTable
            SqlaTable.clear_facts_mapping_cache()
            logger.debug("Cache cleared after creation")
            
            result = self.response_schema.dump(new_bi_fact)
            logger.debug("Response serialized successfully")
            
            return self.response(201, result=result)
            
        except DuplicateFieldError as e:
                logger.warning("Duplicate field in BI Fact creation: %s", str(e))
                return self.response(400, message=str(e))

        except ParserError as e:
            logger.error("Parser error in post: %s", str(e))
            return self.response(400, message=str(e))
    
        except ValueError as e:
            logger.error("Validation error in post: %s", str(e))
            return self.response(400, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in post: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())
            
        except Exception as e:
            logger.error("Error creating BI Fact: %s", str(e), exc_info=True)
            return self.response(500, message="Error creating BI Fact")

    @expose("/<int:id>", methods=("PATCH",))
    @protect()
    @safe
    @statsd_metrics
    @permission_name("write")
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.patch",
        log_to_statsd=True,
    )
    @requires_json
    def patch(self, id: int) -> Response:
        """
        Update fact in BI list
        ---
        patch:
          summary: Update a BI Fact
          description: "Updates a BI Fact with the provided data. The calc_rule will be automatically parsed and expanded using existing BI Facts.<br/><br/><b>Functionality:</b><br/>- Updates an existing BI Fact record by ID<br/>- Automatically parses and expands calculation rules<br/>- Updates calc_rule_sql_parsed field with parsed formula<br/>- Supports partial updates (only provided fields are updated)<br/><br/><b>Required parameters:</b><br/>- id (integer) - Unique identifier of the BI Fact to update<br/><br/><b>Optional fields (any combination):</b><br/>- ext_code (string) - External code<br/>- sdesc (string) - Short description in English<br/>- ldesc (string) - Long description in English<br/>- sdesc_ru (string) - Short description in Russian<br/>- ldesc_ru (string) - Long description in Russian<br/>- calc_rule (string) - Calculation rule in English<br/>- calc_rule_ru (string) - Calculation rule in Russian<br/>- calc_rule_ecode (string) - Calculation rule with codes<br/>- calc_rule_sql (string) - SQL calculation rule<br/>- fact_type (string) - Type of fact<br/>- definition (string) - Fact definition<br/>- aggr_per (string) - Aggregation by periods<br/>- aggr_prod (string) - Aggregation by products<br/>- aggr_mkt (string) - Aggregation by markets<br/>- source_data_column (string) - Source data column<br/>- show_estimation_mark (boolean) - Show estimation mark for the fact<br/>- name_rating (string) - Fact name shown in the product rating window. Empty value hides the fact from rating<br/>- display_order_rating (integer) - Fact position in the rating dropdown. Empty values go last, alphabetically"
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the BI Fact
              example: 1
          requestBody:
            description: BI Fact data for update
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/BiFactPatchUpdateSchema'
                example:
                  ext_code: "PU"
                  sdesc: "Price per Unit"
                  ldesc: "Price per Unit"
                  sdesc_ru: "Цена за упаковку"
                  ldesc_ru: "Средняя цена за упаковку"
                  calc_rule: "Sales Value / Sales Units"
                  calc_rule_ru: "Продажи, руб. / Продажи в упаковках"
                  calc_rule_ecode: "V / U"
                  calc_rule_sql: "V_CUR / U_CUR"
                  fact_type: "Расчётный"
                  definition: "Средневзвешенная цена за упаковку продукта. Например, продажи Бренда составили 600 тыс. рублей, в упаковках - 8 тыс. Средняя цена за упаковку Бренда = 600 000 / 8 000 = 75 руб/уп."
                  aggr_per: "Сумма переменных -> расчёт формулы"
                  aggr_prod: "Сумма переменных -> расчёт формулы"
                  aggr_mkt: "Сумма переменных -> расчёт формулы"
                  source_data_column: null
                  show_estimation_mark: false
                  name_rating: null
                  display_order_rating: null
          responses:
            200:
              description: BI Fact updated successfully
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      data:
                        $ref: '#/components/schemas/BiFactResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Updating BI Fact by id: %s", id)
        logger.info("Processing patch request for BI Fact")
        
        try:
            data = self.update_schema.load(request.json, partial=True)
            logger.debug("Update data validated for id: %s", id)

            self._validate_source_data_column(data, id=id, is_update=True)

            if data.get('calc_rule_sql'):
                logger.debug("Processing SQL formula for BI Fact id: %s", id)
                parsed_result = self._process_data(data['calc_rule_sql'])
                if parsed_result is None:
                    logger.error("Invalid SQL formula for BI Fact id: %s", id)
                    return self.response(400, message="Invalid SQL formula")
                data['calc_rule_sql_parsed'] = str(parsed_result)
                logger.debug("SQL formula parsed successfully")

            patched_record = self.bi_fact_repository.update(id, data)

            logger.info("BI Fact updated successfully: %s", patched_record.ext_code)
            
            # очищаем кеш формул для фактов в SqlaTable
            from superset.connectors.sqla.models import SqlaTable
            SqlaTable.clear_facts_mapping_cache()
            logger.debug("Cache cleared after update")
            
            result = self.response_schema.dump(patched_record)
            logger.debug("Response serialized successfully")
            
            return self.response(200, result=result)
            
        except ParserError as e:
            logger.error("Parser error in patch: %s", str(e))
            return self.response(400, message=str(e))

        except ValueError as e:
            logger.error("Validation error in patch: %s", str(e))
            return self.response(400, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in patch: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())
            
        except Exception as e:
            logger.error("Error updating BI Fact: %s", str(e), exc_info=True)
            return self.response(500, message="Error updating BI Fact")


    @expose("/parse-all", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @permission_name("write")
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.parse_all",
        log_to_statsd=True,
    )
    def parse_all(self) -> Response:
        """Parse all BI Facts formulas
        ---
        post:
          summary: Parse all BI Facts formulas
          description: "Parses and expands all BI Facts formulas using the formula parser. Updates the calc_rule_sql_parsed field for all records.<br/><br/><b>Functionality:</b><br/>- Parses all BI Facts formulas in the database<br/>- Expands formulas using existing BI Facts references<br/>- Updates calc_rule_sql_parsed field for all records<br/>- Returns statistics about parsing results<br/><br/><b>Required parameters:</b> None"
          security:
            - jwt: []
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/ParseAllResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Parsing all BI Facts formulas")
        logger.info("Processing parse_all request")
        
        try:
            results = self._parse_all_formulas()
            logger.info("Parsed %s formulas successfully", results.get('total_processed', 0))
            logger.debug("Parse results: %s successful, %s failed", 
                        results.get('successful', 0), results.get('failed', 0))

            # очищаем кеш формул для фактов в SqlaTable
            from superset.connectors.sqla.models import SqlaTable
            SqlaTable.clear_facts_mapping_cache()
            logger.debug("Cache cleared after parsing")

            result = self.parse_all_schema.dump(results)
            logger.debug("Response serialized successfully")
            
            return self.response(200, result=result)
            
        except ValidationError as e:
            logger.error("Validation error in parse_all: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())
            
        except Exception as e:
            logger.error("Error parsing all BI Facts formulas: %s", str(e), exc_info=True)
            return self.response(500, message="Error parsing all BI Facts formulas")

    @expose("/parse/<int:id>", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @permission_name("write")
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.parse_single",
        log_to_statsd=True,
    )
    def parse_single(self, id: int) -> Response:
        """Parse a single BI Fact formula by id
        ---
        post:
          summary: Parse a single BI Fact formula by id
          description: "Parses and expands a single BI Fact formula using the formula parser. Updates the calc_rule_sql_parsed field for the specified record.<br/><br/><b>Functionality:</b><br/>- Parses a single BI Fact formula by ID<br/>- Expands formula using existing BI Facts references<br/>- Updates calc_rule_sql_parsed field for the record<br/>- Returns parsing result and statistics<br/><br/><b>Required parameters:</b><br/>- id (integer) - Unique identifier of the BI Fact to parse"
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the BI Fact to parse
              example: 1
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/ParseSingleResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Parsing single BI Fact formula by id: %s", id)
        logger.info("Processing parse_single request")
        
        try:
            bi_fact = self.bi_fact_repository.get_by_id(id)
            if not bi_fact:
                logger.warning("BI Fact not found with id: %s", id)
                return self.response(404, message="BI Fact not found")
            
            logger.debug("Parsing formula for BI Fact: %s", bi_fact.ext_code)
            result = self._parse_single_formula(bi_fact)
        
            if result['parsed_formula']:
                logger.debug("Updating BI Fact with parsed formula: %s", bi_fact.ext_code)
                self.bi_fact_repository.update(bi_fact.id, {
                    'calc_rule_sql_parsed': result['parsed_formula']
                })
                logger.info("BI Fact formula parsed and updated successfully: %s", bi_fact.ext_code)
            else:
                logger.warning("No parsed formula generated for BI Fact: %s", bi_fact.ext_code)
            
            # очищаем кеш формул для фактов в SqlaTable
            from superset.connectors.sqla.models import SqlaTable
            SqlaTable.clear_facts_mapping_cache()
            logger.debug("Cache cleared after parsing")

            result_data = self.parse_single_schema.dump(result)
            logger.debug("Response serialized successfully")
            
            return self.response(200, result=result_data)
            
        except ParserError as e:
            logger.error("Parser error in parse_single: %s", str(e))
            return self.response(400, message=str(e))
            
        except ValidationError as e:
            logger.error("Validation error in parse_single: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())
            
        except Exception as e:
            logger.error("Error parsing single BI Fact formula: %s", str(e), exc_info=True)
            return self.response(500, message="Error parsing single BI Fact formula")
    
    @expose("/<ext_code>", methods=("GET",))
    @protect()
    @safe
    @statsd_metrics
    @permission_name("read")
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.get_by_ext_code",
        log_to_statsd=True,
    )
    def get_by_ext_code(self, ext_code: str) -> Response:
        """Get BI Fact by ext code
        ---
        get:
          summary: Get a BI Fact by ext code
          description: "Retrieves a specific BI Fact by its external code with complete metadata and calculation rules.<br/><br/><b>Functionality:</b><br/>- Retrieves a single BI Fact record by external code<br/>- Returns complete information including all fields<br/>- Returns 404 if fact not found<br/><br/><b>Required parameters:</b><br/>- ext_code (string) - External code of the BI Fact (unique identifier)"
          security:
            - jwt: []
          parameters:
            - in: path
              name: ext_code
              required: true
              schema:
                type: string
              description: External code of the BI Fact
              example: U
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/BiFactResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Getting BI Fact by ext_code: %s", ext_code)
        logger.info("Processing get_by_ext_code request")
        
        try:
            bi_fact = self.bi_fact_repository.get_by_ext_code(ext_code)
            if not bi_fact:
                logger.warning("BI Fact not found with ext_code: %s", ext_code)
                return self.response(404, message="BI Fact not found")
            
            logger.info("BI Fact retrieved successfully: %s", bi_fact.ext_code)
            result = self.response_schema.dump(bi_fact)
            logger.debug("Response serialized successfully")
            
            return self.response(200, result=result)
            
        except ValidationError as e:
            logger.error("Validation error in get_by_ext_code: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())
            
        except Exception as e:
            logger.error("Error getting BI Fact by ext code: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting BI Fact by ext code")
    
    @expose("/<ext_code>", methods=("DELETE",))
    @protect()
    @safe
    @statsd_metrics
    @permission_name("write")
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.delete_by_ext_code",
        log_to_statsd=True,
    )
    def delete_by_ext_code(self, ext_code: str) -> Response:
        """Delete BI Fact by ext code
        ---
        delete:
          summary: Delete a BI Fact by ext code
          description: "Deletes a BI Fact by its external code. Checks for dependencies before deletion.<br/><br/><b>Functionality:</b><br/>- Deletes a BI Fact record by external code<br/>- Checks if fact is used in other formulas<br/>- Prevents deletion if dependencies exist<br/>- Returns 400 if fact is in use<br/><br/><b>Required parameters:</b><br/>- ext_code (string) - External code of the BI Fact to delete (unique identifier)"
          security:
            - jwt: []
          parameters:
            - in: path
              name: ext_code
              required: true
              schema:
                type: string
              description: External code of the BI Fact to delete
              example: U
          responses:
            204:
              description: No content
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      message:
                        type: string
                        example: "BI Fact deleted successfully"
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Deleting BI Fact by ext_code: %s", ext_code)
        logger.info("Processing delete_by_ext_code request")
        
        try:
            bi_fact = self.bi_fact_repository.get_by_ext_code(ext_code)
            if not bi_fact:
                logger.warning("BI Fact not found with ext_code: %s", ext_code)
                return self.response(404, message="BI Fact not found")
            
            logger.debug("Checking dependencies for BI Fact: %s", bi_fact.ext_code)
            usage_message = self._delete_bi_fact(bi_fact)
            if usage_message:
                logger.warning("Cannot delete BI Fact '%s' - used in formulas: %s", bi_fact.ext_code, usage_message)
                return self.response(400, message=f"BI Fact '{bi_fact.ext_code}' cannot be deleted because it is used in the following formulas: {usage_message}")

            logger.info("BI Fact deleted successfully: %s", bi_fact.ext_code)
            return self.response(204, result="BI Fact deleted successfully")
            
        except ValidationError as e:
            logger.error("Validation error in delete_by_ext_code: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())
            
        except Exception as e:
            logger.error("Error deleting BI Fact by ext code: %s", str(e), exc_info=True)
            return self.response(500, message=f"Error deleting BI Fact by ext code")
    
    @expose("/<ext_code>", methods=("PATCH",))
    @protect()
    @safe
    @statsd_metrics
    @permission_name("write")
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.patch_by_ext_code",
        log_to_statsd=True,
    )
    @requires_json
    def patch_by_ext_code(self, ext_code: str) -> Response:
        """
        Update fact in BI list
        ---
        patch:
          summary: Update a BI Fact by ext code
          description: "Updates a BI Fact by its external code with the provided data. The calc_rule will be automatically parsed and expanded using existing BI Facts.<br/><br/><b>Functionality:</b><br/>- Updates an existing BI Fact record by external code<br/>- Automatically parses and expands calculation rules<br/>- Updates calc_rule_sql_parsed field with parsed formula<br/>- Supports partial updates (only provided fields are updated)<br/><br/><b>Required parameters:</b><br/>- ext_code (string) - External code of the BI Fact to update (unique identifier)<br/><br/><b>Optional fields (any combination):</b><br/>- ext_code (string) - External code<br/>- sdesc (string) - Short description in English<br/>- ldesc (string) - Long description in English<br/>- sdesc_ru (string) - Short description in Russian<br/>- ldesc_ru (string) - Long description in Russian<br/>- calc_rule (string) - Calculation rule in English<br/>- calc_rule_ru (string) - Calculation rule in Russian<br/>- calc_rule_ecode (string) - Calculation rule with codes<br/>- calc_rule_sql (string) - SQL calculation rule<br/>- fact_type (string) - Type of fact<br/>- definition (string) - Fact definition<br/>- aggr_per (string) - Aggregation by periods<br/>- aggr_prod (string) - Aggregation by products<br/>- aggr_mkt (string) - Aggregation by markets<br/>- source_data_column (string) - Source data column<br/>- show_estimation_mark (boolean) - Show estimation mark for the fact<br/>- name_rating (string) - Fact name shown in the product rating window. Empty value hides the fact from rating<br/>- display_order_rating (integer) - Fact position in the rating dropdown. Empty values go last, alphabetically"
          security:
            - jwt: []
          parameters:
            - in: path
              name: ext_code
              required: true
              schema:
                type: string
              description: External code of the BI Fact
              example: PU
          requestBody:
            description: BI Fact data for update
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/BiFactPatchUpdateSchema'
                example:
                  ext_code: "PU"
                  sdesc: "Price per Unit"
                  ldesc: "Price per Unit"
                  sdesc_ru: "Цена за упаковку"
                  ldesc_ru: "Средняя цена за упаковку"
                  calc_rule: "V / U"
                  calc_rule_ru: "Выручка / Количество"
                  calc_rule_ecode: "Vcur / Ucur"
                  calc_rule_sql: "Vcur / Ucur"
                  fact_type: "Расчётный"
                  definition: "Definition of the fact"
                  aggr_per: "Расчёт переменных -> расчёт формулы"
                  aggr_prod: "Расчёт переменных -> расчёт формулы"
                  aggr_mkt: "Расчёт переменных -> расчёт формулы"
                  source_data_column: "net_revenue"
                  show_estimation_mark: true
                  name_rating: null
                  display_order_rating: null
          responses:
            200:
              description: BI Fact updated successfully
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      data:
                        $ref: '#/components/schemas/BiFactResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Updating BI Fact by ext_code: %s", ext_code)
        logger.info("Processing patch_by_ext_code request")
        
        try:
            data = self.update_schema.load(request.json, partial=True)
            logger.debug("Update data validated for ext_code: %s", ext_code)

            self._validate_source_data_column(data, ext_code=ext_code, is_update=True)

            if data.get('calc_rule_sql'):
                logger.debug("Processing SQL formula for BI Fact ext_code: %s", ext_code)
                parsed_result = self._process_data(data['calc_rule_sql'])
                if parsed_result is None:
                    logger.error("Invalid SQL formula for BI Fact ext_code: %s", ext_code)
                    return self.response(400, message="Invalid SQL formula")
                data['calc_rule_sql_parsed'] = str(parsed_result)
                logger.debug("SQL formula parsed successfully")

            record = self.bi_fact_repository.get_by_ext_code(ext_code)
            if not record:
                logger.warning("BI Fact not found with ext_code: %s", ext_code)
                return self.response(404, message="BI Fact not found")

            patched_record = self.bi_fact_repository.update(record.id, data)
            
            if not patched_record:
                logger.warning("BI Fact not found after update with ext_code: %s", ext_code)
                return self.response(404, message="BI Fact not found")

            logger.info("BI Fact updated successfully: %s", patched_record.ext_code)
            result = self.response_schema.dump(patched_record)
            logger.debug("Response serialized successfully")
            
            return self.response(200, result=result)
            
        except ParserError as e:
            logger.error("Parser error in patch_by_ext_code: %s", str(e))
            return self.response(400, message=str(e))

        except ValueError as e:
            logger.error("Validation error in patch_by_ext_code: %s", str(e))
            return self.response(400, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in patch_by_ext_code: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())
            
        except Exception as e:
            logger.error("Error updating BI Fact by ext_code: %s", str(e), exc_info=True)
            return self.response(500, message="Error updating BI Fact")
    
    @expose("/parse/<ext_code>", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @permission_name("write")
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.parse_single_by_ext_code",
        log_to_statsd=True,
    )
    def parse_single_by_ext_code(self, ext_code: str) -> Response:
        """Parse a single BI Fact formula by ext code
        ---
        post:
          summary: Parse a single BI Fact formula by ext code
          description: "Parses and expands a single BI Fact formula using the formula parser. Updates the calc_rule_sql_parsed field for the specified record.<br/><br/><b>Functionality:</b><br/>- Parses a single BI Fact formula by external code<br/>- Expands formula using existing BI Facts references<br/>- Updates calc_rule_sql_parsed field for the record<br/>- Returns parsing result and statistics<br/><br/><b>Required parameters:</b><br/>- ext_code (string) - External code of the BI Fact to parse (unique identifier)"
          security:
            - jwt: []
          parameters:
            - in: path
              name: ext_code
              required: true
              schema:
                type: string
              description: External code of the BI Fact to parse
              example: PU
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/ParseSingleResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Parsing single BI Fact formula by ext_code: %s", ext_code)
        logger.info("Processing parse_single_by_ext_code request")
        
        try:
            bi_fact = self.bi_fact_repository.get_by_ext_code(ext_code)
            if not bi_fact:
                logger.warning("BI Fact not found with ext_code: %s", ext_code)
                return self.response(404, message="BI Fact not found")
            
            logger.debug("Parsing formula for BI Fact: %s", bi_fact.ext_code)
            result = self._parse_single_formula(bi_fact)
        
            if result['parsed_formula']:
                logger.debug("Updating BI Fact with parsed formula: %s", bi_fact.ext_code)
                self.bi_fact_repository.update(bi_fact.id, {
                    'calc_rule_sql_parsed': result['parsed_formula']
                })
                logger.info("BI Fact formula parsed and updated successfully: %s", bi_fact.ext_code)
            else:
                logger.warning("No parsed formula generated for BI Fact: %s", bi_fact.ext_code)
            
            result_data = self.parse_single_schema.dump(result)
            logger.debug("Response serialized successfully")
            
            return self.response(200, result=result_data)
            
        except ParserError as e:
            logger.error("Parser error in parse_single_by_ext_code: %s", str(e))
            return self.response(400, message=str(e))
            
        except ValidationError as e:
            logger.error("Validation error in parse_single_by_ext_code: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())
            
        except Exception as e:
            logger.error("Error parsing single BI Fact formula by ext_code: %s", str(e), exc_info=True)
            return self.response(500, message="Error parsing single BI Fact formula")
    
    @expose("/export", methods=("GET",))
    @protect()
    @safe
    @statsd_metrics
    @permission_name("read")
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.export_data",
        log_to_statsd=True,
    )
    def export_data(self) -> Response:
        """Export all BI Facts to ZIP archive
        ---
        get:
          summary: Export all BI Facts to ZIP archive
          description: "Exports all BI Facts to a structured ZIP file containing metadata and facts data.<br/><br/><b>Functionality:</b><br/>- Exports all BI Facts from the database<br/>- Creates a ZIP file with metadata.yaml, bi_facts/facts.json and bi_facts/fact_folders.json<br/>- Returns downloadable ZIP archive<br/><br/><b>Required parameters:</b> None"
          security:
            - jwt: []
          responses:
            200:
              description: ZIP file with BI Facts export
              content:
                application/zip:
                  schema:
                    type: string
                    format: binary
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Exporting all BI Facts to ZIP archive")
        logger.info("Processing export_data request")
        
        try:
            logger.debug("Running export command")
            zip_content = self.export_command.run()

            timestamp = datetime.now().strftime("%Y%m%dT%H%M%S")
            filename = f"bi_facts_export_{timestamp}.zip"
            logger.info("BI Facts export completed successfully: %s", filename)
            logger.debug("ZIP file size: %s bytes", len(zip_content))
            
            return send_file(
                BytesIO(zip_content),
                mimetype="application/zip",
                as_attachment=True,
                download_name=filename
            )
        except ValueError as e:
            logger.error("Value error in export_data: %s", str(e))
            return self.response(400, message=str(e))
        except Exception as e:
            logger.error("Error exporting BI Facts: %s", str(e), exc_info=True)
            return self.response(500, message="Error exporting BI Facts")
    
    @expose("/import", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @permission_name("write")
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.import_data",
        log_to_statsd=True,
    )
    def import_data(self) -> Response:
        """Import BI Facts from ZIP archive
        ---
        post:
          summary: Import BI Facts from ZIP archive
          description: "Imports BI Facts from a structured ZIP file containing metadata and facts data.<br/><br/><b>Functionality:</b><br/>- Imports BI Facts from ZIP archive<br/>- Updates existing facts by ext_code<br/>- Creates new facts for new ext_codes<br/>- Ignores existing facts not in import data<br/><br/><b>Algorithm:</b><br/>- If ext_code exists: update all fields except ext_code<br/>- If ext_code is new: create new fact<br/>- If ext_code exists in DB but not in import: ignore (keep unchanged)"
          security:
            - jwt: []
          parameters:
            - in: query
              name: is_check
              required: false
              schema:
                type: boolean
                default: false
              description: If it's needed import statistic only, use true. If false import Fact List will be done and the same statistic will be returned
          requestBody:
            description: ZIP file with BI Facts export
            required: true
            content:
              multipart/form-data:
                schema:
                  type: object
                  properties:
                    file:
                      type: string
                      format: binary
                      description: ZIP file containing metadata.yaml and bi_facts/facts.json
          responses:
            200:
              description: Import completed successfully
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/ImportResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Importing BI Facts from ZIP archive")
        logger.info("Processing import_data request")

        is_check = request.args.get('is_check', 'false').lower() == 'true'
        logger.debug("is_check parameter: %s", is_check)

        try:
            if 'file' not in request.files:
                logger.warning("No file provided in import request")
                return self.response(400, message="No file provided")

            file = request.files['file']
            if file.filename == '':
                logger.warning("No file selected in import request")
                return self.response(400, message="No file selected")

            if not file.filename.endswith('.zip'):
                logger.warning("Invalid file type provided: %s", file.filename)
                return self.response(400, message="File must be a ZIP archive")

            logger.debug("Reading ZIP file: %s", file.filename)
            zip_content = file.read()
            logger.debug("ZIP file size: %s bytes", len(zip_content))

            logger.debug("Running import command")
            import_command = ImportBiFactsCommand(self.bi_fact_repository, zip_content, is_check)
            stats = import_command.run()
            
            logger.info("BI Facts import completed successfully")
            logger.debug("Import statistics: %s", stats)

            from superset.connectors.sqla.models import SqlaTable
            SqlaTable.clear_facts_mapping_cache()
            logger.debug("Facts mapping cache cleared after import")

            stats_data = self.import_schema.dump(stats)
            logger.debug("Response serialized successfully")

            return self.response(200, result=stats_data) 
        except ValueError as e:
            logger.error("Value error in import_data: %s", str(e))
            return self.response(400, message=str(e))
        except Exception as e:
            logger.error("Error importing BI Facts: %s", str(e), exc_info=True)
            return self.response(500, message="Error importing BI Facts")

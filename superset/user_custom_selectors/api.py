import logging

from flask import g, request, Response
from flask_appbuilder.api import expose, protect, safe
from marshmallow import ValidationError

from superset.extensions import event_logger
from superset.constants import MODEL_API_RW_METHOD_PERMISSION_MAP
from superset.views.base_api import BaseSupersetApi, requires_json, statsd_metrics
from superset.korus_plugin.exceptions import NotFoundError, ForbiddenError
from superset.user_selectors.constants import ShareType
from superset.user_custom_selectors.helpers import UserCustomSelectorsHelpers
from superset.user_custom_selectors.schemas import (
    UserCustomSelectorsCreateSchema,
    UserCustomSelectorsResponseSchema,
    UserCustomSelectorsGetListQuerySchema,
    UserCustomSelectorsGetListResponseWithCanCreateSchema,
    UserCustomSelectorsPatchUpdateSchema,
    UserCustomSelectorsDeleteSchema,
    UserCustomSelectorsShareAllSchema,
    UserCustomSelectorsShareIntSchema,
    UserCustomSelectorsDeleteResponseSchema,
    UserCustomSelectorsShareResponseSchema,
    UserCustomSelectorsErrorSchema,
    UserCustomSelectorsCopyTypeSchema,
    UserCustomSelectorsListBodySchema,
    UserCustomSelectorsListPageSchema,
)
from superset.user_saves.schemas import UserSavesListQuerySchema
from superset.user_saves.services.filter_params import FilterParamsError


logger = logging.getLogger(__name__)


class UserCustomSelectorsRestApi(BaseSupersetApi, UserCustomSelectorsHelpers):
    # общую мапу не трогаем, post_list только для этого класса
    method_permission_name = {**MODEL_API_RW_METHOD_PERMISSION_MAP, "post_list": "read"}
    allow_browser_login = True
    class_permission_name = "UserCustomSelectorList"
    resource_name = "user_custom_selectors"
    openapi_spec_tag = "User Custom Selectors"
    openapi_spec_component_schemas = (  
        UserCustomSelectorsCreateSchema,
        UserCustomSelectorsResponseSchema,
        UserCustomSelectorsGetListQuerySchema,
        UserCustomSelectorsGetListResponseWithCanCreateSchema,
        UserCustomSelectorsPatchUpdateSchema,
        UserCustomSelectorsDeleteSchema,
        UserCustomSelectorsShareAllSchema,
        UserCustomSelectorsShareIntSchema,
        UserCustomSelectorsDeleteResponseSchema,
        UserCustomSelectorsShareResponseSchema,
        UserCustomSelectorsErrorSchema,
        UserCustomSelectorsCopyTypeSchema,
        UserCustomSelectorsListBodySchema,
        UserCustomSelectorsListPageSchema,
    )

    def __init__(self, *args, **kwargs):
        BaseSupersetApi.__init__(self, *args, **kwargs)
        UserCustomSelectorsHelpers.__init__(self)
        self.create_schema = UserCustomSelectorsCreateSchema()
        self.response_schema = UserCustomSelectorsResponseSchema()
        self.get_list_query_schema = UserCustomSelectorsGetListQuerySchema()
        self.get_list_response_with_can_create_schema = UserCustomSelectorsGetListResponseWithCanCreateSchema()
        self.update_schema = UserCustomSelectorsPatchUpdateSchema()
        self.delete_schema = UserCustomSelectorsDeleteSchema()
        self.delete_response_schema = UserCustomSelectorsDeleteResponseSchema()
        self.share_all_schema = UserCustomSelectorsShareAllSchema()
        self.share_int_schema = UserCustomSelectorsShareIntSchema()
        self.share_response_schema = UserCustomSelectorsShareResponseSchema()
        self.copy_type_schema = UserCustomSelectorsCopyTypeSchema()
        self.user_saves_query_schema = UserSavesListQuerySchema()
        self.user_saves_body_schema = UserCustomSelectorsListBodySchema()
        self.user_saves_response_schema = UserCustomSelectorsListPageSchema()

    @expose("/", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.create",
        log_to_statsd=True,
    )
    def create(self) -> Response:
        """Create a new user custom selector
        ---
        post:
          summary: Create a new user custom selector
          security:
            - jwt: []
          requestBody:
            description: User custom selector data
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/UserCustomSelectorsCreateSchema'
                example:
                  name: "My User Custom Selector"
                  company_id: 1
                  order_id: 1
                  selectors_value: {"value": "value"}
                  value_type: "PERIOD"
          responses:
            201:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserCustomSelectorsResponseSchema'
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
        logger.debug("Creating user custom selector")
        logger.info("Processing create request")
        
        try:
            data = self.create_schema.load(request.json)

            result = self.create_user_custom_selector(data, g.user.id)

            serialized_results = self.response_schema.dump(result)
            
            logger.debug("Response serialized successfully: %s", serialized_results)
            
            return self.response(201, result=serialized_results)

        except ForbiddenError as e:
            logger.error("Error creating user custom selector: %s", str(e))
            return self.response(403, message=str(e))

        except NotFoundError as e:
            logger.error("Error creating user custom selector: %s", str(e))
            return self.response(404, message=str(e))

        except ValueError as e:
            logger.error("Error creating user custom selector: %s", str(e))
            return self.response(409, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in create: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())
            
        except Exception as e:
            logger.error("Error creating user custom selector: %s", str(e), exc_info=True)
            return self.response(500, message="Error creating user custom selector")
    
    @expose("/<int:id>/copy", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.copy",
        log_to_statsd=True,
    )
    def copy(self, id: int) -> Response:
        """Copy a user custom selector
        ---
        post:
          summary: Copy a user custom selector
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the user custom selector to copy
          requestBody:
            description: Copy type
            required: false
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/UserCustomSelectorsCopyTypeSchema'
                example:
                  copy_type: "mine"
          responses:
            201:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserCustomSelectorsResponseSchema'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            409:
              $ref: '#/components/responses/409'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Copying user custom selector with id: %s", id)

        try:
            data = self.copy_type_schema.load(request.json or {})
            result = self.copy_user_custom_selector(id, g.user.id, data["copy_type"])
            return self.response(201, result=self.response_schema.dump(result))

        except ForbiddenError as e:
            logger.error("Error copying user custom selector: %s", str(e))
            return self.response(403, message=str(e))

        except NotFoundError as e:
            logger.error("Error copying user custom selector: %s", str(e))
            return self.response(404, message=str(e))

        except ValueError as e:
            logger.error("Error copying user custom selector: %s", str(e))
            return self.response(409, message=str(e))

        except ValidationError as e:
          logger.error("Validation error in copy: %s", e.normalized_messages())
          return self.response(422, message=e.normalized_messages())
        
        except Exception as e:
            logger.error("Error copying user custom selector: %s", str(e), exc_info=True)
            return self.response(500, message="Error copying user custom selector")
    
    @expose("/<int:id>/deep_copy", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.deep_copy",
        log_to_statsd=True,
    )
    def deep_copy(self, id: int) -> Response:
        """Deep copy a user custom selector
        ---
        post:
          summary: Deep copy a user custom selector
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the user custom selector to deep copy
          requestBody:
            description: Copy type
            required: false
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/UserCustomSelectorsCopyTypeSchema'
                example:
                  copy_type: "mine"
          responses:
            201:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserCustomSelectorsResponseSchema'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            409:
              $ref: '#/components/responses/409'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Deep copying user custom selector with id: %s", id)

        try:
            data = self.copy_type_schema.load(request.json or {})
            result = self.deep_copy_user_custom_selector(id, g.user.id, data["copy_type"])
            return self.response(201, result=self.response_schema.dump(result))

        except ForbiddenError as e:
            logger.error("Error deep copying user custom selector: %s", str(e))
            return self.response(403, message=str(e))

        except NotFoundError as e:
            logger.error("Error deep copying user custom selector: %s", str(e))
            return self.response(404, message=str(e))

        except ValueError as e:
            logger.error("Error deep copying user custom selector: %s", str(e))
            return self.response(409, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in deep_copy: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except Exception as e:
            logger.error("Error deep copying user custom selector: %s", str(e), exc_info=True)
            return self.response(500, message="Error deep copying user custom selector")
    
    @expose("/", methods=("GET",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.get_list_of_user_custom_selectors",
        log_to_statsd=False,
    )
    def get_list_of_user_custom_selectors(self) -> Response:
        """Get list of user custom selectors
        ---
        get:
          summary: Get list of user custom selectors
          security:
            - jwt: []
          parameters:
            - in: query
              name: order_id
              required: false
              schema:
                type: integer
                default: 1
              description: Order ID to filter user custom selectors
            - in: query
              name: company_id
              required: false
              schema:
                type: integer
                default: 1
              description: Company ID to filter user custom selectors
            - in: query
              name: value_type
              required: false
              schema:
                type: string
                default: "PERIOD"
                enum:
                  - MARKET
                  - MARKET_100
                  - PRODUCT
                  - PRODUCT_100
                  - PERIOD
              description: Value type to filter user custom selectors
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserCustomSelectorsGetListResponseWithCanCreateSchema'
            401:
              $ref: '#/components/responses/401'
            404:
              $ref: '#/components/responses/404'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Getting list of user custom selectors")
        logger.info("Processing get request")
        
        try:
            query_params = self.get_list_query_schema.load(request.args)
            results = self.get_user_custom_selectors(g.user.id, query_params)
            serialized_results = self.get_list_response_with_can_create_schema.dump(results)
            logger.debug("Response serialized successfully: %s", serialized_results)
            return self.response(200, result=serialized_results)

        except NotFoundError as e:
            logger.error("Error getting list of user custom selectors: %s", str(e))
            return self.response(404, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in get list of user custom selectors: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except Exception as e:
            logger.error("Error getting list of user custom selectors: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting list of user custom selectors")

    @expose("/list/", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.post_list",
        log_to_statsd=False,
    )
    def post_list(self) -> Response:
        """Get page of user custom selectors for "My saves" page
        ---
        post:
          summary: Get page of user custom selectors for "My saves" page
          description: >-
            Own user custom selectors and shared ones from available orders,
            with search, filter tree, quick filter by value types, sorting and pagination.
          security:
            - jwt: []
          parameters:
            - in: query
              name: search_string
              required: false
              schema:
                type: string
              description: Substring in name, order, company or author
            - in: query
              name: page_number
              required: false
              schema:
                type: integer
                default: 0
            - in: query
              name: page_size
              required: false
              schema:
                type: integer
                default: 50
          requestBody:
            required: false
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/UserCustomSelectorsListBodySchema'
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      result:
                        $ref: '#/components/schemas/UserCustomSelectorsListPageSchema'
            401:
              $ref: '#/components/responses/401'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        try:
            query_params = self.user_saves_query_schema.load(request.args)
            body = self.user_saves_body_schema.load(request.get_json(silent=True) or {})
            results = self.get_user_saves(g.user.id, query_params, body)
            return self.response(200, result=self.user_saves_response_schema.dump(results))

        except ValidationError as e:
            logger.error("Validation error in post list of user custom selectors: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except FilterParamsError as e:
            logger.error("Filter params error in post list of user custom selectors: %s", e.message)
            return self.response(422, message=e.message)

        except Exception as e:
            logger.error("Error in post list of user custom selectors: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting page of user custom selectors")

    @expose("/<int:id>", methods=("GET",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.get",
        log_to_statsd=False,
    )
    def get(self, id: int) -> Response:
        """Get a user custom selector
        ---
        get:
          summary: Get a user custom selector
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the user custom selector
              example: 1
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserCustomSelectorsResponseSchema'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Getting user custom selector")
        logger.info("Processing get request")
        
        try:
            result = self.get_user_custom_selector_by_id(id, g.user.id)
            serialized_result = self.response_schema.dump(result)
            logger.debug("Response serialized successfully: %s", serialized_result)
            return self.response(200, result=serialized_result)

        except ForbiddenError as e:
            logger.error("Error getting user custom selector: %s", str(e))
            return self.response(403, message=str(e))

        except NotFoundError as e:
            logger.error("Error getting user custom selector: %s", str(e))
            return self.response(404, message=str(e))

        except Exception as e:
            logger.error("Error getting user custom selector: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting user custom selector")

    @expose("/<int:id>", methods=("PATCH",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.patch",
        log_to_statsd=True,
    )
    def patch(self, id: int) -> Response:
        """Update a user custom selector
        ---
        patch:
          summary: Update a user custom selector
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the user custom selector
              example: 1
          requestBody:
            description: User custom selector data
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/UserCustomSelectorsPatchUpdateSchema'
                example:
                  name: "My User Custom Selector"
                  selectors_value: {"value": "value"}
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserCustomSelectorsResponseSchema'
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
        logger.debug("Updating user custom selector")
        logger.info("Processing patch request")
   
        try:
            data = self.update_schema.load(request.json)
            result = self.update_user_custom_selector(id, data, g.user.id)
            serialized_results = self.response_schema.dump(result)
            logger.debug("Response serialized successfully: %s", serialized_results)
            return self.response(200, result=serialized_results)

        except ForbiddenError as e:
            logger.error("Error updating user custom selector: %s", str(e))
            return self.response(403, message=str(e))

        except NotFoundError as e:
            logger.error("Error updating user custom selector: %s", str(e))
            return self.response(404, message=str(e))

        except ValueError as e:
            logger.error("Error updating user custom selector: %s", str(e))
            return self.response(409, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in patch: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except Exception as e:
            logger.error("Error updating user custom selector: %s", str(e), exc_info=True)
            return self.response(500, message="Error updating user custom selector")
    
    @expose("/", methods=("DELETE",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.delete",
        log_to_statsd=True,
    )
    def delete(self) -> Response:
        """Delete a user custom selector
        ---
        delete:
          summary: Delete a user custom selector
          security:
            - jwt: []
          requestBody:
            description: User custom selector data
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/UserCustomSelectorsDeleteSchema'
                example:
                    ids: [1, 2]
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserCustomSelectorsDeleteResponseSchema'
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
        logger.debug("Deleting user custom selector")
        logger.info("Processing delete request")

        try:
            data = self.delete_schema.load(request.json)
            result = self.delete_user_custom_selector(data, g.user.id)
            serialized_results = self.delete_response_schema.dump(result)
            logger.debug("Response serialized successfully: %s", serialized_results)
            return self.response(200, result=serialized_results)

        except ForbiddenError as e:
            logger.error("Error deleting user custom custom selector: %s", str(e))
            return self.response(403, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in delete: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except Exception as e:
            logger.error("Error deleting user custom custom selector: %s", str(e), exc_info=True)
            return self.response(500, message="Error deleting user custom custom selector")
    
    @expose("/share_all", methods=("PATCH",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.share_all",
        log_to_statsd=True,
    )
    def share_all(self) -> Response:
        """Share user custom selector all
        ---
        patch:
          summary: Share user custom selector all
          security:
            - jwt: []
          requestBody:
            description: User custom selector data
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/UserCustomSelectorsShareAllSchema'
                example:
                    ids: [1, 2]
                    is_shared: true
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserCustomSelectorsShareResponseSchema'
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
        logger.debug("Sharing user custom selector")
        logger.info("Processing share request")
        
        try:
            data = self.share_all_schema.load(request.json)
            result = self.share_user_custom_selector(data, g.user.id, ShareType.ALL)
            serialized_results = self.share_response_schema.dump(result)
            logger.debug("Response serialized successfully: %s", serialized_results)
            return self.response(200, result=serialized_results)

        except ForbiddenError as e:
            logger.error("Error sharing user custom selector all: %s", str(e))
            return self.response(403, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in share_user_custom_selector all: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except Exception as e:
            logger.error("Error sharing user custom selector all: %s", str(e), exc_info=True)
            return self.response(500, message="Error sharing user custom selector")
    
    @expose("/share_int", methods=("PATCH",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.share_int",
        log_to_statsd=True,
    )
    def share_int(self) -> Response:
        """Share user custom selector internally
        ---
        patch:
          summary: Share user custom selector internally
          security:
            - jwt: []
          requestBody:
            description: User custom selector data
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/UserCustomSelectorsShareIntSchema'
                example:
                    ids: [1, 2]
                    is_shared_internal: true
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserCustomSelectorsShareResponseSchema'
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
        logger.debug("Sharing user custom selector")
        logger.info("Processing share request")
        
        try:
            data = self.share_int_schema.load(request.json)
            result = self.share_user_custom_selector(data, g.user.id, ShareType.INTERNAL)
            serialized_results = self.share_response_schema.dump(result)
            logger.debug("Response serialized successfully: %s", serialized_results)
            return self.response(200, result=serialized_results)

        except ForbiddenError as e:
            logger.error("Error sharing user custom selector internally: %s", str(e))
            return self.response(403, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in share_user_custom_selector internally: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except Exception as e:
            logger.error("Error sharing user custom selector internally: %s", str(e), exc_info=True)
            return self.response(500, message="Error sharing user custom selector")
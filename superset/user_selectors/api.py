import logging

from flask import g, request, Response
from flask_appbuilder.api import expose, protect, safe
from marshmallow import ValidationError

from superset.extensions import event_logger
from superset.constants import MODEL_API_RW_METHOD_PERMISSION_MAP
from superset.views.base_api import BaseSupersetApi, requires_json, statsd_metrics
from superset.user_selectors.helpers import UserSelectorsHelpers
from superset.user_selectors.schemas import (
    UserSelectorsCreateSchema,
    UserSelectorsResponseSchema,
    UserSelectorsPatchUpdateSchema,
    UserSelectorsGetListQuerySchema,
    UserSelectorsDeleteResponseSchema,
    UserSelectorsDeleteSchema,
    UserSelectorsShareAllSchema,
    UserSelectorsShareIntSchema,
    UserSelectorsShareResponseSchema,
    UserSelectorsGetListResponseSchema,
    UserSelectorsGetListResponseWithCanCreateSchema,
    UserSelectorsCopyTypeSchema,
    UserSelectorsListBodySchema,
    UserSelectorsListPageSchema,
)
from superset.korus_plugin.exceptions import NotFoundError, ForbiddenError
from superset.user_saves.schemas import UserSavesListQuerySchema
from superset.user_saves.services.filter_params import FilterParamsError
from superset.user_selectors.constants import ShareType


logger = logging.getLogger(__name__)


class UserSelectorsRestApi(BaseSupersetApi, UserSelectorsHelpers):
    # общую мапу не трогаем, post_list только для этого класса
    method_permission_name = {**MODEL_API_RW_METHOD_PERMISSION_MAP, "post_list": "read"}
    allow_browser_login = True
    class_permission_name = "UserSelectorList"
    resource_name = "user_selectors"
    openapi_spec_tag = "User Selectors"
    openapi_spec_component_schemas = (  
        UserSelectorsCreateSchema,
        UserSelectorsResponseSchema,
        UserSelectorsPatchUpdateSchema,
        UserSelectorsDeleteSchema,
        UserSelectorsDeleteResponseSchema,
        UserSelectorsShareAllSchema,
        UserSelectorsShareIntSchema,
        UserSelectorsShareResponseSchema,
        UserSelectorsGetListResponseSchema,
        UserSelectorsGetListResponseWithCanCreateSchema,
        UserSelectorsCopyTypeSchema,
        UserSelectorsListBodySchema,
        UserSelectorsListPageSchema,
    )

    def __init__(self, *args, **kwargs):
        BaseSupersetApi.__init__(self, *args, **kwargs)
        UserSelectorsHelpers.__init__(self)
        self.create_schema = UserSelectorsCreateSchema()
        self.update_schema = UserSelectorsPatchUpdateSchema()
        self.response_schema = UserSelectorsResponseSchema()
        self.get_list_query_schema = UserSelectorsGetListQuerySchema()
        self.delete_schema = UserSelectorsDeleteSchema()
        self.delete_response_schema = UserSelectorsDeleteResponseSchema()
        self.share_all_schema = UserSelectorsShareAllSchema()
        self.share_int_schema = UserSelectorsShareIntSchema()
        self.share_response_schema = UserSelectorsShareResponseSchema()
        self.get_list_response_with_can_create_schema = UserSelectorsGetListResponseWithCanCreateSchema()
        self.copy_type_schema = UserSelectorsCopyTypeSchema()
        self.user_saves_query_schema = UserSavesListQuerySchema()
        self.user_saves_body_schema = UserSelectorsListBodySchema()
        self.user_saves_response_schema = UserSelectorsListPageSchema()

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
        """Create a new user selector
        ---
        post:
          summary: Create a new user selector
          security:
            - jwt: []
          requestBody:
            description: User selector data
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/UserSelectorsCreateSchema'
                example:
                  name: "My User Selector"
                  company_id: 1
                  order_id: 1
                  dashboard_id: 1
                  selectors_value: {"period": "2024-01-01", "product": "1", "market": "1"}
          responses:
            201:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserSelectorsResponseSchema'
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
        logger.debug("Creating user selector")
        logger.info("Processing create request")
        
        try:
            data = self.create_schema.load(request.json)

            result = self.create_user_selector(data, g.user.id)

            serialized_results = self.response_schema.dump(result)

            logger.debug("Response serialized successfully: %s", serialized_results)
            
            return self.response(201, result=serialized_results)

        except ForbiddenError as e:
            logger.error("Error creating user selector: %s", str(e))
            return self.response(403, message=str(e))

        except NotFoundError as e:
            logger.error("Error creating user selector: %s", str(e))
            return self.response(404, message=str(e))

        except ValueError as e:
            logger.error("Error creating user selector: %s", str(e))
            return self.response(409, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in create: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())
            
        except Exception as e:
            logger.error("Error creating user selector: %s", str(e), exc_info=True)
            return self.response(500, message="Error creating user selector")
    
    @expose("/", methods=("GET",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.get_list_of_user_selectors",
        log_to_statsd=False,
    )
    def get_list_of_user_selectors(self) -> Response:
        """Get list of user selectors
        ---
        get:
          summary: Get list of user selectors
          security:
            - jwt: []
          parameters:
            - in: query
              name: dashboard_id
              required: false
              schema:
                type: integer
                default: 1
              description: Dashboard ID to filter user selectors
            - in: query
              name: order_id
              required: false
              schema:
                type: integer
                default: 1
              description: Order ID to filter user selectors
            - in: query
              name: company_id
              required: false
              schema:
                type: integer
                default: 1
              description: Company ID to filter user selectors
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserSelectorsGetListResponseWithCanCreateSchema'
            401:
              $ref: '#/components/responses/401'
            404:
              $ref: '#/components/responses/404'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Getting list of user selectors")
        logger.info("Processing get request")
        
        try:
            query_params = self.get_list_query_schema.load(request.args)
            results = self.get_user_selectors(g.user.id, query_params)
            serialized_results = self.get_list_response_with_can_create_schema.dump(results)
            logger.debug("Response serialized successfully: %s", serialized_results)
            return self.response(200, result=serialized_results)

        except NotFoundError as e:
            logger.error("Error getting list of user selectors: %s", str(e))
            return self.response(404, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in get list of user selectors: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except Exception as e:
            logger.error("Error getting list of user selectors: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting list of user selectors")

    @expose("/list/", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.post_list",
        log_to_statsd=False,
    )
    def post_list(self) -> Response:
        """Get page of user selectors for "My saves" page
        ---
        post:
          summary: Get page of user selectors for "My saves" page
          description: >-
            Own user selectors and shared ones from available orders,
            with search, filter tree, sorting and pagination.
          security:
            - jwt: []
          parameters:
            - in: query
              name: search_string
              required: false
              schema:
                type: string
              description: Substring in name, dashboard, slug, order, company or author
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
                  $ref: '#/components/schemas/UserSelectorsListBodySchema'
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      result:
                        $ref: '#/components/schemas/UserSelectorsListPageSchema'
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
            logger.error("Validation error in post list of user selectors: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except FilterParamsError as e:
            logger.error("Filter params error in post list of user selectors: %s", e.message)
            return self.response(422, message=e.message)

        except Exception as e:
            logger.error("Error in post list of user selectors: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting page of user selectors")

    @expose("/<int:id>", methods=("GET",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.get",
        log_to_statsd=False,
    )
    def get(self, id: int) -> Response:
        """Get a user selector
        ---
        get:
          summary: Get a user selector
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the user selector
              example: 1
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserSelectorsResponseSchema'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Getting user selector")
        logger.info("Processing get request")
        
        try:
            result = self.get_user_selector_by_id(id, g.user.id)
            serialized_result = self.response_schema.dump(result)
            logger.debug("Response serialized successfully: %s", serialized_result)
            return self.response(200, result=serialized_result)

        except ForbiddenError as e:
            logger.error("Error getting user selector: %s", str(e))
            return self.response(403, message=str(e))

        except NotFoundError as e:
            logger.error("Error getting user selector: %s", str(e))
            return self.response(404, message=str(e))

        except Exception as e:
            logger.error("Error getting user selector: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting user selector")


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
        """Update a user selector
        ---
        patch:
          summary: Update a user selector
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the user selector
              example: 1
          requestBody:
            description: User selector data
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/UserSelectorsPatchUpdateSchema'
                example:
                  name: "My User Selector"
                  selectors_value: {"period": "2024-01-01", "product": "1", "market": "1"}
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserSelectorsResponseSchema'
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
        logger.debug("Updating user selector")
        logger.info("Processing patch request")
   
        try:
            data = self.update_schema.load(request.json)
            result = self.update_user_selector(id, data, g.user.id)
            serialized_results = self.response_schema.dump(result)
            logger.debug("Response serialized successfully: %s", serialized_results)
            return self.response(200, result=serialized_results)

        except ForbiddenError as e:
            logger.error("Error updating user selector: %s", str(e))
            return self.response(403, message=str(e))

        except NotFoundError as e:
            logger.error("Error updating user selector: %s", str(e))
            return self.response(404, message=str(e))

        except ValueError as e:
            logger.error("Error updating user selector: %s", str(e))
            return self.response(409, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in patch: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except Exception as e:
            logger.error("Error updating user selector: %s", str(e), exc_info=True)
            return self.response(500, message="Error updating user selector")
    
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
        """Copy a user selector
        ---
        post:
          summary: Copy a user selector
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the user selector to copy
          requestBody:
            description: Copy type
            required: false
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/UserSelectorsCopyTypeSchema'
                example:
                  copy_type: "mine"
          responses:
            201:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserSelectorsResponseSchema'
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
        logger.debug("Copying user selector with id: %s", id)

        try:
            data = self.copy_type_schema.load(request.json or {})
            result = self.copy_user_selector(id, g.user.id, data["copy_type"])
            return self.response(201, result=self.response_schema.dump(result))

        except ForbiddenError as e:
            logger.error("Error copying user selector: %s", str(e))
            return self.response(403, message=str(e))

        except NotFoundError as e:
            logger.error("Error copying user selector: %s", str(e))
            return self.response(404, message=str(e))

        except ValueError as e:
            logger.error("Error copying user selector: %s", str(e))
            return self.response(409, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in copy: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())
        
        except Exception as e:
            logger.error("Error copying user selector: %s", str(e), exc_info=True)
            return self.response(500, message="Error copying user selector")
    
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
        """Deep copy a user selector
        ---
        post:
          summary: Deep copy a user selector
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the user selector to deep copy
          requestBody:
            description: Copy type
            required: false
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/UserSelectorsCopyTypeSchema'
                example:
                  copy_type: "mine"
          responses:
            201:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserSelectorsResponseSchema'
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
        logger.debug("Deep copying user selector with id: %s", id)

        try:
            data = self.copy_type_schema.load(request.json or {})
            result = self.deep_copy_user_selector(id, g.user.id, data["copy_type"])
            return self.response(201, result=self.response_schema.dump(result))

        except ForbiddenError as e:
            logger.error("Error deep copying user selector: %s", str(e))
            return self.response(403, message=str(e))

        except NotFoundError as e:
            logger.error("Error deep copying user selector: %s", str(e))
            return self.response(404, message=str(e))

        except ValueError as e:
            logger.error("Error deep copying user selector: %s", str(e))
            return self.response(409, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in deep_copy: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())
        
        except Exception as e:
            logger.error("Error deep copying user selector: %s", str(e), exc_info=True)
            return self.response(500, message="Error deep copying user selector")
    
    @expose("/", methods=("DELETE",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.delete",
        log_to_statsd=True,
    )
    def delete(self) -> Response:
        """Delete a user selector
        ---
        delete:
          summary: Delete a user selector
          security:
            - jwt: []
          requestBody:
            description: User selector data
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/UserSelectorsDeleteSchema'
                example:
                    ids: [1, 2]
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserSelectorsDeleteResponseSchema'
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
        logger.debug("Deleting user selector")
        logger.info("Processing delete request")

        try:
            data = self.delete_schema.load(request.json)
            result = self.delete_user_selector(data, g.user.id)
            serialized_results = self.delete_response_schema.dump(result)
            logger.debug("Response serialized successfully: %s", serialized_results)
            return self.response(200, result=serialized_results)

        except ForbiddenError as e:
            logger.error("Error deleting user selector: %s", str(e))
            return self.response(403, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in delete: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except Exception as e:
            logger.error("Error deleting user selector: %s", str(e), exc_info=True)
            return self.response(500, message="Error deleting user selector")
    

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
        """Share user selector all
        ---
        patch:
          summary: Share user selector all
          security:
            - jwt: []
          requestBody:
            description: User selector data
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/UserSelectorsShareAllSchema'
                example:
                    ids: [1, 2]
                    is_shared: true
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserSelectorsShareResponseSchema'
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
        logger.debug("Sharing user selector")
        logger.info("Processing share request")
        
        try:
            data = self.share_all_schema.load(request.json)
            result = self.share_user_selector(data, g.user.id, ShareType.ALL)
            serialized_results = self.share_response_schema.dump(result)
            logger.debug("Response serialized successfully: %s", serialized_results)
            return self.response(200, result=serialized_results)

        except ForbiddenError as e:
            logger.error("Error sharing user selector all: %s", str(e))
            return self.response(403, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in share_user_selector all: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except Exception as e:
            logger.error("Error sharing user selector all: %s", str(e), exc_info=True)
            return self.response(500, message="Error sharing user selector")
    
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
        """Share user selector internally
        ---
        patch:
          summary: Share user selector internally
          security:
            - jwt: []
          requestBody:
            description: User selector data
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/UserSelectorsShareIntSchema'
                example:
                    ids: [1, 2]
                    is_shared_internal: true
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/UserSelectorsShareResponseSchema'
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
        logger.debug("Sharing user selector")
        logger.info("Processing share request")
        
        try:
            data = self.share_int_schema.load(request.json)
            result = self.share_user_selector(data, g.user.id, ShareType.INTERNAL)
            serialized_results = self.share_response_schema.dump(result)
            logger.debug("Response serialized successfully: %s", serialized_results)
            return self.response(200, result=serialized_results)

        except ForbiddenError as e:
            logger.error("Error sharing user selector internally: %s", str(e))
            return self.response(403, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in share_user_selector internally: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except Exception as e:
            logger.error("Error sharing user selector internally: %s", str(e), exc_info=True)
            return self.response(500, message="Error sharing user selector")
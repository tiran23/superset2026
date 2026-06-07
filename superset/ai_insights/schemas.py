from marshmallow import Schema, fields


class ExplainRequestSchema(Schema):
    dashboard_id = fields.Integer(required=True)


class ExplainResponseSchema(Schema):
    explanations = fields.Dict(keys=fields.String(), values=fields.String())

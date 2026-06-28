from marshmallow import Schema, fields, validate


class ExplainRequestSchema(Schema):
    dashboard_id = fields.Integer(required=True)


class ExplainResponseSchema(Schema):
    explanations = fields.Dict(keys=fields.String(), values=fields.String())


class ChatHistoryItemSchema(Schema):
    role = fields.String(required=True)
    content = fields.String(required=True)


class ChatInsightItemSchema(Schema):
    chart_id = fields.Raw(required=False, allow_none=True)
    text = fields.String(required=False, allow_none=True)


class ChatRequestSchema(Schema):
    message = fields.String(
        required=True, validate=validate.Length(min=1, max=4000)
    )
    dashboard_id = fields.Integer(required=False, allow_none=True)
    history = fields.List(fields.Nested(ChatHistoryItemSchema), required=False)
    # готовые AI-объяснения графиков дашборда (доп. контекст для чата)
    insights = fields.List(
        fields.Nested(ChatInsightItemSchema), required=False, allow_none=True
    )


class ChatReferenceSchema(Schema):
    type = fields.String()
    title = fields.String()
    slug = fields.String()
    url = fields.String()
    # id графика для ссылки-сноски с подсветкой на дашборде (type="chart")
    chart_id = fields.Integer(required=False, allow_none=True)


class ChatResponseSchema(Schema):
    reply = fields.String()
    references = fields.List(fields.Nested(ChatReferenceSchema))
    intent = fields.String()
    cached = fields.Boolean()
    # короткие follow-up подсказки (кнопки «что спросить дальше»)
    suggestions = fields.List(fields.String())


class ChatTicketRequestSchema(Schema):
    dashboard_id = fields.Integer(required=False, allow_none=True)


class ChatTicketResponseSchema(Schema):
    ticket = fields.String()
    ws_url = fields.String()

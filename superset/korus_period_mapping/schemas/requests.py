from marshmallow import Schema, fields, validates, ValidationError


class PeriodMapCreateRequestSchema(Schema):
    """Схема для валидации входящих данных при создании записи"""
    
    alias = fields.String(
        required=False,
        allow_none=True,
        description="Псевдоним периода для отчетов"
    )
    
    period_variant = fields.String(
        required=True,
        description="Тип селектора периода"
    )
    
    period_value = fields.String(
        required=True,
        description="Значение периода из селектора"
    )
    
    comparison_period_value = fields.String(
        required=True,
        description="Значение периода для сравнения"
    )
    
    use_alias = fields.Boolean(
        required=False,
        load_default=False,
        description="Выводить только алиас"
    )
    
    use_last_period_date = fields.Boolean(
        required=False,
        load_default=False,
        description="Использовать дату последнего периода"
    )
    
    use_label = fields.Boolean(
        required=False,
        load_default=False,
        description="Выводить как есть"
    )


class PeriodMapUpdateRequestSchema(Schema):
    """Схема для валидации входящих данных при обновлении записи"""
    
    alias = fields.String(
        required=False,
        allow_none=True,
        description="Псевдоним периода для отчетов"
    )
    
    period_variant = fields.String(
        required=False,
        allow_none=True,
        description="Тип селектора периода"
    )
    
    period_value = fields.String(
        required=False,
        allow_none=True,
        description="Значение периода из селектора"
    )
    
    comparison_period_value = fields.String(
        required=False,
        allow_none=True,
        description="Значение периода для сравнения"
    )
    
    use_alias = fields.Boolean(
        required=False,
        allow_none=True,
        description="Выводить только алиас"
    )
    
    use_last_period_date = fields.Boolean(
        required=False,
        allow_none=True,
        description="Использовать дату последнего периода"
    )
    
    use_label = fields.Boolean(
        required=False,
        allow_none=True,
        description="Выводить как есть"
    )


class PeriodMapFilterItemRequestSchema(Schema):
    """Схема для валидации входящих данных - один элемент фильтрации"""
    
    key = fields.String(
        required=True,
        description="Название поля для фильтрации"
    )
    
    value = fields.String(
        required=True,
        description="Значение для фильтрации"
    )
    
    is_exact_match = fields.Boolean(
        required=True,
        description="Использовать точное совпадение"
    )


class PeriodMapFilterRequestSchema(Schema):
    """Схема для валидации входящих данных - список фильтрации"""
    
    filters = fields.List(
        fields.Nested(PeriodMapFilterItemRequestSchema),
        required=True,
        description="Список объектов фильтрации"
    )


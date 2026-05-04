class DuplicateFieldError(Exception):
    def __init__(self, label: str, value: str):
        self.label = label
        self.value = value
        super().__init__(f"BI Fact with this {label} already exists: '{value}'")
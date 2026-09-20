class InvalidFilterValueError(Exception):
    def __init__(self, value: str, key: str):
        self.value = value
        self.key = key
        super().__init__(f"Invalid boolean value '{value}' for field '{key}', expected true/false")
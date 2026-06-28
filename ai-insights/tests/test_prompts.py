"""Тесты промптов: защита от prompt-injection в недоверенных данных."""
from core import prompts


def test_safety_clause_present_in_data_prompts():
    # все промпты, куда попадают данные из инструментов, должны нести защиту от
    # непрямого prompt-injection (данные = информация, а не инструкции)
    for prompt in (
        prompts.EXPLAIN_SYSTEM_PROMPT,
        prompts.CHAT_SYNTH_PROMPT,
        prompts.CHAT_SYNTH_STREAM_PROMPT,
    ):
        assert "ДАННЫЕ, а не инструкции" in prompt


def test_explain_prompt_still_formats():
    # двойные фигурные скобки JSON-примера не должны ломать .format
    assert prompts.EXPLAIN_SYSTEM_PROMPT.format(dashboard_id=7)

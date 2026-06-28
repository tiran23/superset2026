"""Агентный цикл AI Insights: публичный API пакета agent."""
from agent.mcp import (  # noqa: F401
    MAX_TOOL_RESULT_CHARS,
    parse_tool_list,
    server_params,
    tool_result_to_text,
    tools_to_openai,
)
from agent.loop import (  # noqa: F401
    MAX_TOOL_ITERATIONS,
    STALL_LIMIT,
    run_tool_loop,
    run_tool_loop_stream,
)

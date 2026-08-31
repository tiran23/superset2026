from superset.ai_insights.schemas import ChatRequestSchema


def test_chat_request_accepts_charts_data():
    data = ChatRequestSchema().load(
        {
            "message": "вопрос",
            "dashboard_id": 1,
            "charts_data": [
                {
                    "chart_id": 5,
                    "slice_name": "Chart",
                    "viz_type": "line",
                    "colnames": ["a"],
                    "rows": [{"a": 1}],
                    "total_rows": 1,
                    "truncated": False,
                    "filters_applied": True,
                }
            ],
        }
    )
    assert data["charts_data"][0]["chart_id"] == 5


def test_chat_request_charts_data_optional():
    data = ChatRequestSchema().load({"message": "вопрос"})
    assert "charts_data" not in data or data["charts_data"] in (None, [])

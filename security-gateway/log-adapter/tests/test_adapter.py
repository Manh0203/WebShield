import json
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import adapter


class AccessLogBotDetectorTests(unittest.TestCase):
    def make_entry(self, timestamp: float, status: int, user_agent: str = "Mozilla/5.0") -> dict:
        return {
            "timestamp": datetime.fromtimestamp(timestamp, timezone.utc).isoformat(),
            "client_ip": "192.0.2.10",
            "method": "GET",
            "path": "/api/courses?token=must-not-be-stored",
            "status": status,
            "user_agent": user_agent,
            "request_id": f"req-{timestamp}",
        }

    def test_repeated_suspicious_api_traffic_emits_detection(self):
        detector = adapter.AccessLogBotDetector()
        event = None
        for offset in range(21):
            event = detector.observe(self.make_entry(1_800_000_000 + offset / 10, 404, "curl/8.0"))
        self.assertIsNotNone(event)
        self.assertEqual(event["rule_id"], "BOT-LOG-001")
        self.assertEqual(event["action"], "detected")
        self.assertGreaterEqual(event["risk_score"], 60)
        self.assertEqual(event["path"], "/api/courses")

    def test_upstream_5xx_does_not_count_as_bot_error_signal(self):
        detector = adapter.AccessLogBotDetector()
        event = None
        for offset in range(21):
            event = detector.observe(self.make_entry(1_800_000_000 + offset / 10, 502))
        self.assertIsNone(event)

    def test_access_log_parser_ignores_non_object_json(self):
        self.assertIsNone(adapter.parse_nginx_access_entry('["not", "an", "object"]'))


class GatewayEventAdapterTests(unittest.TestCase):
    def test_modsecurity_event_keeps_attack_rules_and_strips_query(self):
        line = json.dumps({
            "transaction": {
                "time_stamp": "Tue Dec 16 12:00:00 2026",
                "client_ip": "192.0.2.11",
                "request": {
                    "method": "GET",
                    "uri": "/api/courses?q=secret",
                    "http_version": "1.1",
                    "headers": {"User-Agent": "test"},
                },
                "response": {"http_code": 403},
                "messages": [
                    {"message": "Inbound Anomaly Score Exceeded", "details": {"ruleId": "949110"}},
                    {"message": "SQL Injection Attack", "details": {"ruleId": "942100"}},
                ],
                "unique_id": "tx-1",
            }
        })
        event = adapter.parse_modsec_line(line)
        self.assertEqual(event["rule_id"], "942100")
        self.assertEqual(event["protocol"], "HTTP/1.1")
        self.assertEqual(event["path"], "/api/courses")
        self.assertIn("949110", event["rule_msg"])
        self.assertIn("942100", event["rule_msg"])

    def test_event_queue_survives_restart_and_removes_delivered_event(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            queue_path = str(Path(temp_dir) / "pending.jsonl")
            payload = {
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "request_id": "req-1",
                "rule_id": "BOT-LOG-001",
            }
            first = adapter.DurableEventQueue(queue_path)
            first.enqueue(payload)
            restarted = adapter.DurableEventQueue(queue_path)
            self.assertEqual(list(restarted.pending), [payload])
            with patch.object(adapter, "_post_event", return_value=True):
                restarted.flush()
            self.assertFalse(restarted.pending)
            self.assertEqual(Path(queue_path).read_text(encoding="utf-8"), "")


if __name__ == "__main__":
    unittest.main()

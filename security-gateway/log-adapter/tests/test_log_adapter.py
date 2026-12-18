
import unittest

from pathlib import Path

from access_log_adapter import convert_access_entry
from log_parser import parse_access_log_line
from modsecurity_adapter import convert_audit_record
from normalizer import (
    merge_events,
    serialize_events,
    validate_serialized_events,
)


def make_audit_record(
    status=403,
    interrupted=True,
    messages=None,
):
    return {
        "transaction": {
            "client_ip": "192.0.2.10",
            "time_stamp": "Tue Dec 15 16:04:51 2026",
            "unique_id": "test-transaction-001",
            "is_interrupted": interrupted,
            "request": {
                "method": "GET",
                "uri": "/test",
                "hostname": "localhost",
                "headers": {
                    "User-Agent": "TestClient/1.0",
                    "Host": "localhost",
                },
            },
            "response": {
                "http_code": status,
            },
            "messages": messages or [],
        }
    }


class ModSecurityAdapterTests(unittest.TestCase):

    def test_waf_detection(self):
        messages = [
            {
                "message": "XSS Attack Detected via libinjection",
                "details": {"ruleId": "941100"},
            },
            {
                "message": (
                    "Inbound Anomaly Score Exceeded "
                    "(Total Score: 20)"
                ),
                "details": {"ruleId": "949110"},
            },
        ]

        event = convert_audit_record(
            make_audit_record(messages=messages)
        )

        self.assertEqual(event.event_type, "waf_detection")
        self.assertEqual(event.security.action, "blocked")
        self.assertEqual(
            event.security.rule_ids,
            ["941100", "949110"],
        )
        self.assertEqual(event.security.anomaly_score, 20)

    def test_rate_limit_classification(self):
        event = convert_audit_record(
            make_audit_record(
                status=429,
                interrupted=False,
            )
        )

        self.assertEqual(event.event_type, "rate_limit")
        self.assertEqual(event.security.action, "blocked")

    def test_access_denied_classification(self):
        event = convert_audit_record(
            make_audit_record(
                status=403,
                interrupted=False,
            )
        )

        self.assertEqual(event.event_type, "access_denied")
        self.assertEqual(event.security.action, "blocked")

    def test_gateway_error_classification(self):
        event = convert_audit_record(
            make_audit_record(
                status=502,
                interrupted=False,
            )
        )

        self.assertEqual(event.event_type, "gateway_error")
        self.assertEqual(event.security.action, "observed")

    def test_normal_http_classification(self):
        event = convert_audit_record(
            make_audit_record(
                status=200,
                interrupted=False,
            )
        )

        self.assertEqual(event.event_type, "http_access")
        self.assertEqual(event.security.action, "observed")


class AccessLogAdapterTests(unittest.TestCase):

    def test_access_log_conversion(self):
        line = (
            '192.0.2.20 - - '
            '[15/Dec/2026:16:04:51 +0000] '
            '"GET /courses HTTP/1.1" '
            '200 123 "-" "Mozilla/5.0" "-"'
        )

        entry = parse_access_log_line(line)
        event = convert_access_entry(entry)

        self.assertEqual(event.event_source, "nginx")
        self.assertEqual(event.event_type, "http_access")
        self.assertEqual(event.client_ip, "192.0.2.20")
        self.assertEqual(event.http.method, "GET")
        self.assertEqual(event.http.status, 200)
        self.assertEqual(event.security.action, "observed")


class NormalizerTests(unittest.TestCase):

    def test_merge_sort_and_json_validation(self):
        access_event = convert_access_entry(
            parse_access_log_line(
                '192.0.2.20 - - '
                '[15/Dec/2026:16:04:52 +0000] '
                '"GET /home HTTP/1.1" '
                '200 100 "-" "Mozilla/5.0" "-"'
            )
        )

        waf_event = convert_audit_record(
            make_audit_record()
        )

        events = merge_events(
            [access_event],
            [waf_event],
        )

        self.assertEqual(len(events), 2)

        self.assertLessEqual(
            events[0].timestamp,
            events[1].timestamp,
        )

        serialized = serialize_events(events)

        self.assertEqual(
            validate_serialized_events(serialized),
            2,
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)

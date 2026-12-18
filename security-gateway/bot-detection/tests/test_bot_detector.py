
import unittest
from datetime import datetime, timedelta, timezone

from log_parser import AccessLogEntry
from bot_detector import detect_bots


BASE_TIME = datetime(2026, 12, 15, 12, 0, 0, tzinfo=timezone.utc)


def make_entry(
    ip: str,
    second: int,
    uri: str,
    status: int = 200,
    user_agent: str | None = "Mozilla/5.0 Chrome/120.0",
) -> AccessLogEntry:
    return AccessLogEntry(
        client_ip=ip,
        timestamp=BASE_TIME + timedelta(seconds=second),
        method="GET",
        uri=uri,
        protocol="HTTP/1.1",
        status=status,
        body_bytes_sent=100,
        referer=None,
        user_agent=user_agent,
        forwarded_for=None,
    )


class BotDetectionTests(unittest.TestCase):

    def test_normal_user(self):
        entries = [
            make_entry(
                "192.0.2.10",
                i,
                "/home" if i % 2 == 0 else "/courses",
            )
            for i in range(5)
        ]

        finding = detect_bots(entries)[0]

        self.assertEqual(finding.classification, "normal")
        self.assertEqual(finding.risk_score, 0)

    def test_suspicious_user(self):
        entries = []

        paths = [f"/page/{i}" for i in range(16)]
        paths += [f"/page/{i}" for i in range(4)]

        for i, path in enumerate(paths):
            status = 404 if i < 10 else 200

            entries.append(
                make_entry(
                    "192.0.2.20",
                    i % 10,
                    path,
                    status,
                )
            )

        finding = detect_bots(entries)[0]

        self.assertEqual(finding.classification, "suspicious")
        self.assertEqual(finding.risk_score, 35)

    def test_likely_bot(self):
        entries = []

        for i in range(25):
            status = 429 if i < 15 else 200

            entries.append(
                make_entry(
                    "192.0.2.30",
                    i % 10,
                    "/api/search",
                    status,
                )
            )

        finding = detect_bots(entries)[0]

        self.assertEqual(finding.classification, "likely_bot")
        self.assertEqual(finding.risk_score, 65)

    def test_multiple_clients(self):
        entries = [
            make_entry("192.0.2.10", 1, "/home"),
            make_entry("192.0.2.20", 1, "/courses"),
        ]

        findings = detect_bots(entries)

        self.assertEqual(len(findings), 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)

import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[3]


class GatewayNginxConfigTests(unittest.TestCase):
    def test_gateway_hardening_and_scoped_metrics_defaults(self):
        default_conf = (ROOT / "security-gateway/nginx/conf.d/default.conf.template").read_text()
        common_conf = (ROOT / "security-gateway/nginx/templates/includes/location_common.conf.template").read_text()
        headers = (ROOT / "security-gateway/nginx/templates/includes/security-headers.conf.template").read_text()

        self.assertIn("client_max_body_size 10m;", default_conf)
        self.assertIn("return 405;", default_conf)
        self.assertIn("allow ${METRICS_ALLOW_FROM};", common_conf)
        self.assertIn("deny ${METRICS_DENY_FROM};", common_conf)
        self.assertIn("default_type text/plain;", common_conf)
        self.assertNotIn("add_header Content-Type", common_conf)
        self.assertIn('X-Content-Type-Options "nosniff" always;', headers)

    def test_production_tls_listener_restricts_protocols(self):
        tls_conf = (ROOT / "security-gateway/nginx/conf.d/tls-server.conf.template").read_text()
        self.assertIn("listen 8443 ssl;", tls_conf)
        self.assertIn("ssl_protocols TLSv1.2 TLSv1.3;", tls_conf)
        self.assertIn("/etc/nginx/certs/fullchain.pem", tls_conf)
        self.assertIn("/etc/nginx/certs/privkey.pem", tls_conf)


if __name__ == "__main__":
    unittest.main()

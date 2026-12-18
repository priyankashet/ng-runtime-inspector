# Security policy

## Reporting a vulnerability

Please do not disclose security vulnerabilities in public issues. Contact the repository maintainer privately through the contact method listed in the GitHub repository profile.

## Security boundaries

The collector is designed for local development and binds to `127.0.0.1`. Do not expose it to an untrusted network. The optional Chrome DevTools Protocol connection grants substantial debugging access to the selected Chrome profile; use a disposable profile and keep the debugging port local.

Please do not include credentials, secrets, personal data, request/response bodies or user-entered text in custom telemetry metadata.

# BlanketRun — Engineering, Security & Accessibility Standards

## 1. SOLID & OOP Engineering Checklist
- **S — Single Responsibility**: Each class/module has one cohesive responsibility and one reason to change.
- **O — Open/Closed**: Add variants via strategy tables, interfaces, or composition instead of modifying core switch/if-else ladders.
- **L — Liskov Substitution**: Derived implementations must uphold base preconditions, postconditions, and error contracts.
- **I — Interface Segregation**: Keep port interfaces small and client-specific; avoid forcing callers to depend on unused methods.
- **D — Dependency Inversion**: Domain logic depends on abstractions (ports); DB, HTTP, queue, and filesystem adapters live at the edges.
- **OOP Practice**: Prefer composition over deep inheritance; enforce invariants at construction; keep domain entities pure from framework/I/O imports.

## 2. Ponytail Minimalism Discipline
1. YAGNI -> 2. Reuse existing repo code -> 3. Stdlib -> 4. Native platform -> 5. Existing dependency -> 6. One line -> 7. Minimum working code.
- Never sacrifice trust-boundary validation, data-loss prevention, OWASP security, or WCAG AA accessibility for shorter code.
- Every `ponytail:` deferral comment must declare its ceiling and upgrade trigger.

## 3. OWASP Top 10 Production Security Baseline
- **A01 Broken Access Control**: Server-side authz check on every endpoint/action; deny by default; verify resource ownership (anti-IDOR).
- **A02 Cryptographic Failures**: Zero secrets in git; use `Argon2id`/`bcrypt`/`scrypt` for passwords; TLS everywhere; CSPRNG for tokens.
- **A03 Injection**: Parameterized queries/ORM bindings only; strict schema validation (`zod`, `pydantic`, etc.) at every boundary; escape HTML/URLs; strict CSP.
- **A04 Insecure Design**: Threat model sensitive flows (auth, payments, uploads, webhooks) during Architecture stage.
- **A05 Security Misconfiguration**: Explicit security headers (`CSP`, `HSTS`, `X-Content-Type-Options: nosniff`), locked CORS origins, no stack traces to clients.
- **A06 Vulnerable Components**: Automated dependency audits (`npm audit` / `pip-audit`); minimal dependency footprint.
- **A07 Identification & Auth Failures**: Rate limiting, brute-force protection, secure `HttpOnly; SameSite; Secure` cookies, short-lived tokens.
- **A08 Software & Data Integrity**: Verify webhook HMAC signatures, lockfile integrity (`npm ci`), CI artifact integrity.
- **A09 Logging & Monitoring Failures**: Structured logs for auth/admin/failure events; scrub tokens, passwords, and PII.
- **A10 SSRF**: Validate/allowlist outbound fetch hosts; block private/link-local IP ranges (`169.254.169.254`, `10.0.0.0/8`, `127.0.0.1`).

## 4. WCAG 2.2 Level AA Accessibility Baseline
- **Perceivable**: Semantic HTML, `alt` text on informative images, >= 4.5:1 normal text contrast, >= 3:1 large text & UI borders, responsive up to 200–400% zoom without horizontal scroll loss.
- **Operable**: 100% keyboard reachable (`Tab`/`Shift+Tab`/`Enter`/`Space`/`Escape`), visible `:focus-visible` indicator, skip link to `<main>`, >= 24x24 CSS px target size, `prefers-reduced-motion` honored.
- **Understandable**: Associated `<label for>`, inline accessible error messages (`aria-invalid`, `aria-describedby`), clear focus order.
- **Robust**: Valid ARIA roles/states only when native HTML cannot express the control; test dynamic updates with `aria-live`.

## 5. Production Readiness & SRE Baseline
- Graceful shutdown (`SIGTERM`/`SIGINT`), bounded request/DB timeouts, idempotency keys for mutating retries.
- `/healthz` (liveness) and `/readyz` (dependency readiness) endpoints.
- Backward-compatible schema migrations + documented rollback plan before every production deploy.

# Security policy

## Reporting a problem

If you find a security problem in this project, please open an issue on this repository and describe it
without posting working exploit details or any secrets. I will read it and reply when I can. This is a
personal project, so there is no guaranteed response time.

## Scope and supported versions

This is a learning project, and I only support the latest commit on `main`. The security measures I
implemented, and the tests that check them, are listed in the README under **Security**.

## Known limitations

These are deliberate trade-offs, not vulnerabilities:

- The JWT is kept in `sessionStorage`, so script running on the page could read it. I know of no XSS in the app
  and React escapes output, but an httpOnly cookie plus CSRF protection would be stronger.
- Registering with an existing email returns `409`, which reveals that the email is registered. Login does
  not leak this.
- There are no refresh tokens, email verification, password reset or account lockout (only rate limiting).

# AROGYA — API Reference

- **Base path:** `/api/v1`
- **Format:** JSON everywhere except multipart image uploads (`multipart/form-data`, field name `images`)
- **Error envelope:** `{ "error": { "code": "ERROR_CODE", "message": "Human readable", "details": ... } }`
- **Pagination:** `?page=1&pageSize=20` → `{ "items": [...], "total": 0, "page": 1, "pageSize": 20 }`
- **OpenAPI 3 Spec (non-production):** `GET /api/v1/docs`

## Auth & Session Flow
- `POST /auth/register`, `POST /auth/login` return `{ accessToken, user }` and set an `httpOnly`, `SameSite=Lax` (`Secure` in production) rotating refresh cookie `arogya_refresh`.
- `POST /auth/refresh` rotates the cookie token and issues a new short-lived access JWT.
- `POST /auth/logout` revokes the session and clears the cookie.
- `POST /auth/forgot-password`, `POST /auth/reset-password` use neutral responses and single-use SHA-256-hashed tokens.

## Key Endpoint Groups
- **System:** `GET /health`, `GET /ready`, `GET /integrations/status`
- **Users (Auth):** `GET /users/me`, `PATCH /users/me`, `DELETE /users/me`, `GET /users/me/export`
- **Scans (Auth, owner-checked):** `POST /scans/product`, `POST /scans/ingredients`, `POST /scans/ingredients/manual`, `GET /scans`, `GET /scans/:id`, `GET /scans/:id/images/:imageId`, `PATCH /scans/:id/text`, `POST /scans/:id/images`, `POST /scans/:id/confirm`, `DELETE /scans/:id`
- **Products (Auth):** `GET /products/search?q=&type=`, `GET /products/:id`, `GET /products/:id/analysis`, `GET /products/:id/alternatives`, `POST /products/compare`, `POST /products/submissions`
- **Ingredients (Auth):** `GET /ingredients/search?q=`, `GET /ingredients/:id`
- **Favorites (Auth):** `GET /favorites`, `POST /favorites`, `DELETE /favorites/:productId`
- **Admin (ADMIN role required):** `GET /admin/stats`, `GET /admin/errors`, `GET/PATCH /admin/users`, `GET /admin/products`, `GET/POST /admin/verification-queue`, `GET/POST/DELETE /admin/ingredients`, `GET/POST/DELETE /admin/references`, `GET/PATCH /admin/ai-review`, `GET/POST/PATCH /admin/scoring-rules`, `POST /admin/scoring-rules/:id/preview`, `POST /admin/scoring-rules/:id/publish`, `GET /admin/submissions`, `POST /admin/submissions/:id/approve`, `POST /admin/submissions/:id/reject`

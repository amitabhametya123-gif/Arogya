# AROGYA — Privacy & Regulatory Compliance Notes

AROGYA is designed with data minimization and transparency to align with **GDPR** principles and India's **Digital Personal Data Protection (DPDP) Act, 2023**.

## What Data Is Collected
- Account identity (`email`, `name`, `argon2id` password hash).
- User preferences (`locale`, dietary highlights, allergen alerts, `retainImages` toggle).
- Uploaded product/label photos (processed via `sharp` to strip EXIF metadata including GPS coordinates).
- Extracted OCR text, user-edited text, scan history, favorites, and product submissions.

## Third-Party Processing Notice
When optional external OCR (`GOOGLE_CLOUD_VISION_API_KEY`) or Vision/LLM (`ANTHROPIC_API_KEY`) providers are enabled on the server, uploaded label images are transmitted securely to those configured providers strictly for text reading and structuring. Users can disable image retention in Settings or enter text manually without uploading images.

## User Rights Implemented in Code
- **Image Retention Toggle:** Setting "Do not store my images after analysis" (`retainImages = false`) deletes original stored image objects immediately upon scan completion while retaining only extracted text and results.
- **Right of Access / Portability:** `GET /api/v1/users/me/export` downloads profile, scans, OCR text, favorites, and submissions as JSON.
- **Right to Erasure:** `DELETE /api/v1/users/me` removes all stored scan images from object storage and cascades deletion of the user account and associated records.
- **Per-Scan Deletion:** `DELETE /api/v1/scans/:id` deletes the scan and its underlying image objects.

## Security Controls
- Zero API keys or secrets in the frontend bundle.
- Magic-byte file validation + full `sharp` decode/re-encode (mitigates polyglot uploads & removes EXIF/GPS).
- Uploads stored under random UUID keys and never served as executable static files from the app origin (`X-Content-Type-Options: nosniff`).
- Strict object-level ownership checks on all `/scans/:id` endpoints.
- Admin mutations recorded in `AuditLog`.
- No sale of personal data and no invasive cross-site tracking.

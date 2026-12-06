# Add a bag from a photo (issue #8)

The phone opens Cubby's existing **Add bag** form through the LAN QR link.
Cubby is a static skin. It cannot safely keep a search API key or broker
requests itself. Keep manual entry available without setup or network access.

## Flow

1. Offer **Photo of the bag** in the QR add flow. Let the phone take a picture
   or choose an existing one. Use a lazy-loaded OCR worker with its assets
   bundled locally (evaluate Tesseract.js on representative labels and both
   supported phone browsers). Bound image size, discard it after reading, and
   leave the form usable on failure. Don't upload or persist the image.
2. Show an editable search phrase from the recognized roaster and coffee
   label. Only send that text when the user taps **Search online**, with the
   configured provider named beside the action. Don't send the photo, EXIF,
   full OCR transcript, bean library, or shot history.
3. Show the matching roaster page and suggest coffee name, roaster, country,
   region, process, variety, and tasting notes where supported by that page.
   Leave unknown or ambiguous fields blank. Let the user apply suggestions
   without overwriting edits, review the form, and use the existing
   **Save & load bag** button. Search and Apply must not save a bean.

## Lookup boundary

A separately installed Decaid plugin is a candidate, not a dependency of the
skin. Decaid v0.9.3 supports write-only secure plugin settings for provider
credentials; store the key there, never in Cubby, its build variables, or a
QR URL. Exa is a candidate for text-only search with source evidence, not a
chosen service. The endpoint should accept a small JSON search phrase only,
validate it, bound runtime and provider usage, and return only proposed
fields and safe source links. Don't log photos, text, or credentials.

The default LAN QR is HTTP, and [Decaid plugin endpoints][decaid] do not
authenticate callers. Before enabling paid lookup, require trusted HTTPS for
the phone UI and lookup path; do not send an access token over plain HTTP.
Use an authenticated, rate-limited backend session or pairing flow; no
provider credential reaches the phone. Prefer one HTTPS origin. If lookup
must be cross-origin, allow only explicitly configured HTTPS skin origins
with narrow methods and headers; reject wildcard, null, and unexpected
origins. Check the request origin and use CSRF protection when cookies are
involved. CORS and Origin checks do not authenticate non-browser clients.
Until that deployment is configured, leave lookup unavailable and retain
manual entry; local OCR need not start a network request.

## Release checks

- Use sample labels with known answers, ambiguity, and OCR failure; test the
  actual QR route on iPhone and Android.
- Verify that choosing a photo creates no upload, the approved search sends
  only the edited phrase, and nothing writes to Decaid until Save.
- Test no plugin/key, provider timeout, unauthorized LAN requester,
  cross-site requests, rate limits, and stale responses after a new photo.

[decaid]: https://github.com/decentespresso/decaid/blob/v0.9.3/doc/Plugins.md#serving-http-endpoints

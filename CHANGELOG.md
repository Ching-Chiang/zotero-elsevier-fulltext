# Changelog

## 0.5.2 - 2026-07-23

- Add a context-menu command to find legacy one-page Elsevier preview attachments in the selected items.
- Require confirmation and move matched attachments to the Zotero trash instead of permanently erasing them.
- Limit cleanup to attachments titled `Elsevier Full Text PDF` whose page count is confirmed as one.

## 0.5.1 - 2026-07-22

- Reject Elsevier first-page preview PDFs returned for requests without full-text entitlement.
- Inspect `X-ELS-Status` before importing an attachment.
- Report a clear authorization error instead of attaching the preview as full text.
- Ignore confirmed single-page attachments created by older plugin versions when checking whether an item already has full text.

## 0.5.0 - 2026-07-21

- Initial public release.
- Download entitled Elsevier PDFs through the official Article Retrieval API.
- Configure API Key and optional Institutional Token in Zotero preferences.
- Batch selection with configurable 1–100 item limit.
- Skip existing PDFs and validate downloaded PDF content before attachment.
- Classify common authentication, entitlement, rate-limit, DNS and timeout errors.

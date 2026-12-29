# 📡 API Reference Manual — SmartFormFlow

Comprehensive documentation for all REST API endpoints provided by the SmartFormFlow backend server.

---

## 📑 Table of Contents
- [Authentication & Headers](#authentication--headers)
- [1. Authentication Module (`/api/auth`)](#1-authentication-module-apiauth)
- [2. Organization Management (`/api/orgs`)](#2-organization-management-apiorgs)
- [3. Organization Invites (`/api/invites`)](#3-organization-invites-apiinvites)
- [4. Event Management (`/api/events`)](#4-event-management-apievents)
- [5. Dynamic Form Builder (`/api/forms`)](#5-dynamic-form-builder-apiforms)
- [6. Form Submissions & Public Renderer (`/api/submissions`)](#6-form-submissions--public-renderer-apisubmissions)
- [7. File Uploads & Storage (`/api/files`)](#7-file-uploads--storage-apifiles)
- [8. Analytics & Metrics (`/api/analytics`)](#8-analytics--metrics-apianalytics)
- [9. Payments & Razorpay (`/api/payments`)](#9-payments--razorpay-apipayments)
- [10. Certificates (`/api/certificates`)](#10-certificates-apicertificates)
- [11. Outbound Messaging (`/api/messages`)](#11-outbound-messaging-apimessages)
- [12. Contact Directory (`/api/contacts`)](#12-contact-directory-apicontacts)
- [13. Tags (`/api/tags`)](#13-tags-apitags)
- [14. Data Exports (`/api/exports`)](#14-data-exports-apiexports)

---

## Authentication & Headers

### Request Headers
- **JSON Payload:** `Content-Type: application/json`
- **Bearer Token Auth:** `Authorization: Bearer <jwt-token>`
- **Active Organization Selector:** `x-organization-id: <organization-uuid>`

---

## 1. Authentication Module (`/api/auth`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/signup` | Public | Register a new user account and organization |
| `POST` | `/api/auth/login` | Public | Authenticate user credentials and return JWT tokens |
| `POST` | `/api/auth/refresh` | Public | Refresh expired access token using refresh token |
| `GET` | `/api/auth/me` | Bearer | Get current authenticated user profile |
| `GET` | `/api/auth/my-orgs` | Bearer | List all organizations the user belongs to |
| `POST` | `/api/auth/switch-org` | Bearer | Switch active organization context |
| `POST` | `/api/auth/logout` | Bearer | Invalidate session tokens |
| `POST` | `/api/auth/forgot-password` | Public | Request password reset token via email |
| `POST` | `/api/auth/reset-password` | Public | Reset password using token |

---

## 2. Organization Management (`/api/orgs`)

| Method | Endpoint | Auth | Role | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/orgs/:id/members` | Bearer + Org | All | List all members in the organization |
| `PATCH` | `/api/orgs/:id/members/:userId` | Bearer + Org | Owner/Admin | Update member role (`OWNER`, `ADMIN`, `MEMBER`) |
| `DELETE` | `/api/orgs/:id/members/:userId` | Bearer + Org | Owner/Admin | Remove a member from organization |
| `POST` | `/api/orgs/:id/invites` | Bearer + Org | Owner/Admin | Create an invite link/email for a new member |
| `GET` | `/api/orgs/:id/invites` | Bearer + Org | All | List pending invitations |
| `DELETE` | `/api/orgs/:id/invites/:token` | Bearer + Org | Owner/Admin | Revoke a pending invite |
| `POST` | `/api/orgs/:id/invites/:token/resend` | Bearer + Org | Owner/Admin | Resend invitation email |

---

## 3. Organization Invites (`/api/invites`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/invites/:token` | Public | Inspect invitation details by token |
| `POST` | `/api/invites/:token/accept` | Bearer | Accept invite and join organization |

---

## 4. Event Management (`/api/events`)

| Method | Endpoint | Auth | Role | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/events/slug/:slug` | Public | - | Find event details by URL slug |
| `POST` | `/api/events` | Bearer + Org | Owner/Admin | Create a new event draft |
| `GET` | `/api/events` | Bearer + Org | All | List all events for the organization |
| `GET` | `/api/events/:id` | Bearer + Org | All | Get event details by ID |
| `PUT` | `/api/events/:id` | Bearer + Org | Owner/Admin | Update event metadata |
| `PUT` | `/api/events/:id/publish` | Bearer + Org | Owner/Admin | Change status to `ACTIVE` |
| `PATCH` | `/api/events/:id/close` | Bearer + Org | Owner/Admin | Change status to `CLOSED` |
| `POST` | `/api/events/:id/duplicate` | Bearer + Org | Owner/Admin | Duplicate event structure & form |
| `DELETE` | `/api/events/:id` | Bearer + Org | Owner/Admin | Soft delete event |

---

## 5. Dynamic Form Builder (`/api/forms`)

| Method | Endpoint | Auth | Role | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/forms/event/:eventId` | Bearer + Org | Owner/Admin | Create initial form schema for an event |
| `PUT` | `/api/forms/event/:eventId` | Bearer + Org | Owner/Admin | Upsert form schema (steps, fields, settings) |
| `GET` | `/api/forms/event/:eventId` | Bearer + Org | All | Get form schema for an event (admin view) |
| `GET` | `/api/forms/slug/:slug` | Public | - | Fetch public form schema by event slug |
| `GET` | `/api/forms/:formId` | Bearer + Org | All | Get form details by form ID |
| `POST` | `/api/forms/:formId/publish` | Bearer + Org | Owner/Admin | Validate & publish form schema |
| `DELETE` | `/api/forms/:formId` | Bearer + Org | Owner/Admin | Soft delete form |

---

## 6. Form Submissions & Public Renderer (`/api/submissions`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/submissions/:slug` | Public | Fetch public form structure & metadata |
| `POST` | `/api/submissions/:slug/visit` | Public | Track visitor session (`VISITED`) |
| `POST` | `/api/submissions/:slug/start` | Public | Track submission start (`STARTED`) |
| `POST` | `/api/submissions/:slug/submit` | Public | Submit completed form answers (`SUBMITTED`) |
| `POST` | `/api/submissions/:slug/draft` | Public | Auto-save partial submission draft |
| `GET` | `/api/submissions/:slug/draft` | Public | Fetch saved draft by visitor ID |
| `GET` | `/api/submissions/admin/submissions/:id` | Bearer + Org | Admin: Get submission by ID |
| `GET` | `/api/submissions/admin/events/:id/submissions` | Bearer + Org | Admin: List paginated submissions for event |

---

## 7. File Uploads & Storage (`/api/files`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/files/upload` | Public / Multipart | Upload file (multipart/form-data, max 10MB) |
| `GET` | `/api/files/contact/:contactId` | Bearer + Org | List files associated with contact |
| `GET` | `/api/files/event/:eventId` | Bearer + Org | List files uploaded in event form submissions |
| `GET` | `/api/files/:id` | Bearer + Org | Get file metadata & download URL |
| `DELETE` | `/api/files/:id` | Bearer + Org | Delete file asset |

---

## 8. Analytics & Metrics (`/api/analytics`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/analytics/events/:eventId/daily` | Bearer + Org | Daily funnel metrics (Visits, Started, Submitted) |
| `GET` | `/api/analytics/events/:eventId` | Bearer + Org | Total aggregated event conversion stats |
| `GET` | `/api/analytics/global` | Bearer + Org | Global organization-wide submission totals |

---

## 9. Payments & Razorpay (`/api/payments`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/payments/create-order` | Public | Create Razorpay payment order for submission |
| `POST` | `/api/payments/verify` | Public | Verify Razorpay payment signature |
| `POST` | `/api/payments/retry` | Public | Retry failed payment |
| `GET` | `/api/payments/events/:eventId` | Bearer + Org | Admin: Get payments list for an event |
| `GET` | `/api/payments` | Bearer + Org | Admin: List all organization payments |
| `GET` | `/api/payments/:paymentId` | Public | Get payment status by ID |
| `POST` | `/api/payments/:paymentId/cancel` | Public | Cancel pending payment |

---

## 10. Certificates (`/api/certificates`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/certificates/generate` | Bearer + Org | Enqueue batch certificate generation |
| `GET` | `/api/certificates` | Bearer + Org | List issued certificates |
| `GET` | `/api/certificates/event/:eventId` | Bearer + Org | List certificates for event |
| `GET` | `/api/certificates/verify` | Public | Public QR verification endpoint |
| `POST` | `/api/certificates/resolve-params` | Bearer + Org | Test parameter resolution for submission |
| `POST` | `/api/certificates/resolve-params-template` | Bearer + Org | Test resolution for template type |
| `POST` | `/api/certificates/issue-direct` | Bearer + Org | Direct synchronous certificate issue |

---

## 11. Outbound Messaging (`/api/messages`)

| Method | Endpoint | Auth | Role | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/messages` | Bearer + Org | All | List message log history |
| `POST` | `/api/messages/resolve-params` | Bearer + Org | All | Preview template parameter interpolation |
| `POST` | `/api/messages/send` | Bearer + Org | Owner/Admin | Queue single WhatsApp/Email message |
| `POST` | `/api/messages/retry-failed` | Bearer + Org | Owner/Admin | Retry failed messages for event |
| `POST` | `/api/messages/:id/retry` | Bearer + Org | Owner/Admin | Retry single message log |
| `POST` | `/api/messages/admin/events/:eventId/bulk-send` | Bearer + Org | Owner/Admin | Dispatch bulk message to event attendees |

---

## 12. Contact Directory (`/api/contacts`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/contacts` | Bearer + Org | Search & list organization contacts |
| `POST` | `/api/contacts` | Bearer + Org | Manually create a contact |
| `GET` | `/api/contacts/:id` | Bearer + Org | Get contact details |
| `GET` | `/api/contacts/:id/events` | Bearer + Org | List events attended by contact |
| `GET` | `/api/contacts/:id/certificates` | Bearer + Org | List certificates issued to contact |
| `GET` | `/api/contacts/:id/payments` | Bearer + Org | List payment history for contact |
| `GET` | `/api/contacts/:id/messages` | Bearer + Org | List messaging history for contact |
| `GET` | `/api/contacts/:id/tags` | Bearer + Org | List tags assigned to contact |
| `GET` | `/api/contacts/:id/files` | Bearer + Org | List files uploaded by contact |
| `PUT` | `/api/contacts/:id` | Bearer + Org | Update contact profile |
| `DELETE` | `/api/contacts/:id` | Bearer + Org | Soft delete contact |
| `PATCH` | `/api/contacts/:id/restore` | Bearer + Org | Restore soft-deleted contact |

---

## 13. Tags (`/api/tags`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/tags` | Bearer + Org | List tags |
| `POST` | `/api/tags` | Bearer + Org | Create new tag |
| `POST` | `/api/tags/assign` | Bearer + Org | Assign tag to contact |
| `POST` | `/api/tags/assign/bulk` | Bearer + Org | Assign tag to multiple contacts |
| `POST` | `/api/tags/remove` | Bearer + Org | Remove tag from contact |
| `GET` | `/api/tags/:tagId/contacts` | Bearer + Org | List contacts having tag |

---

## 14. Data Exports (`/api/exports`)

| Method | Endpoint | Auth | Role | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/exports/admin/contacts/export` | Bearer + Org | Owner/Admin | Enqueue contacts CSV export job |
| `POST` | `/api/exports/admin/events/:id/export` | Bearer + Org | Owner/Admin | Enqueue event submissions CSV export |
| `GET` | `/api/exports/admin/exports/:exportLogId/status` | Bearer + Org | Owner/Admin | Poll status of export job |
| `GET` | `/api/exports/admin/exports/:exportLogId/download` | Bearer + Org | Owner/Admin | Download compiled CSV file |
| `GET` | `/api/exports/admin/events/:id/export-logs` | Bearer + Org | Owner/Admin | Audit history of exports |

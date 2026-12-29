# Database Schema Documentation — SmartFormFlow

SmartFormFlow utilizes **PostgreSQL** (managed via **Neon Serverless PostgreSQL**) with **Prisma ORM** for data access. The schema supports organization multi-tenancy, dynamic form building, visitor tracking, payments, asynchronous worker queue states, and analytics aggregations.

---

## Table of Contents

- [Overview &amp; Multi-Tenancy](#overview--multi-tenancy)
- [Enums](#enums)
- [Entity Models](#entity-models)
  - [1. Organization &amp; User Management](#1-organization--user-management)
  - [2. Events &amp; Payment Configurations](#2-events--payment-configurations)
  - [3. Dynamic Form Builder](#3-dynamic-form-builder)
  - [4. Visitor Tracking &amp; Funnels](#4-visitor-tracking--funnels)
  - [5. Contacts &amp; Tagging](#5-contacts--tagging)
  - [6. Form Submissions &amp; Answers](#6-form-submissions--answers)
  - [7. Payments](#7-payments)
  - [8. Certificates](#8-certificates)
  - [9. Message Logs &amp; Communications](#9-message-logs--communications)
  - [10. File Assets](#10-file-assets)
  - [11. Analytics &amp; Dropoff Stats](#11-analytics--dropoff-stats)
  - [12. Audit Logs &amp; Exports](#12-audit-logs--exports)
- [Entity Relationship Overview](#entity-relationship-overview)

---

## Overview & Multi-Tenancy

Every core data entity (`Event`, `Contact`, `FormSubmission`, `Payment`, `Certificate`, `MessageLog`, `FileAsset`, `EventAnalytics`, `ExportLog`, `AuditLog`, `Tag`) belongs to an `Organization`.

- Isolation is strictly enforced via `organizationId` foreign key relations and database indexes.
- Members join an Organization via `OrganizationMember` with specific roles (`OWNER`, `ADMIN`, `MEMBER`).

---

## Enums

| Enum Name                   | Values                                                                                                            | Description                            |
| :-------------------------- | :---------------------------------------------------------------------------------------------------------------- | :------------------------------------- |
| `OrgRole`                 | `OWNER`, `ADMIN`, `MEMBER`                                                                                  | Role of a user within an organization  |
| `Role`                    | `ADMIN`, `USER`                                                                                               | Global system platform role            |
| `EventStatus`             | `DRAFT`, `ACTIVE`, `CLOSED`                                                                                 | Lifecycle status of an event           |
| `SubmissionStatus`        | `VISITED`, `STARTED`, `SUBMITTED`                                                                           | Registration funnel state              |
| `PaymentStatus`           | `CREATED`, `PENDING`, `SUCCESS`, `FAILED`, `CANCELLED`, `REFUNDED`                                    | Razorpay payment state                 |
| `MessageType`             | `EMAIL`, `WHATSAPP`, `SMS`                                                                                  | Channel type for outbound messages     |
| `MessageStatus`           | `QUEUED`, `PROCESSING`, `SENT`, `FAILED`                                                                  | Outbound communication dispatch status |
| `FormFieldType`           | `TEXT`, `NUMBER`, `EMAIL`, `DATE`, `TEXTAREA`, `RANGE`, `CHECKBOX`, `RADIO`, `FILE`, `SELECT` | Dynamic field input type               |
| `CertificateStatus`       | `QUEUED`, `PROCESSING`, `GENERATED`, `UPLOADED`, `FAILED`                                               | PDF certificate worker queue state     |
| `CertificateTemplateType` | `ACHIEVEMENT`, `APPOINTMENT`, `COMPLETION`, `INTERNSHIP`, `WORKSHOP`                                    | Certificate layout template            |
| `ContactEventSource`      | `FORM_SUBMISSION`, `PAYMENT`, `MANUAL`, `OTHER`                                                           | How a contact was added to an event    |
| `ExportStatus`            | `PENDING`, `PROCESSING`, `DONE`, `FAILED`                                                                 | Queue-based CSV export status          |

---

## Entity Models

### 1. Organization & User Management

#### `Organization`

Represents an organization account (tenant).

- `id` (`String`, Primary Key, UUID)
- `name` (`String`)
- `slug` (`String`, Unique)
- `isActive` (`Boolean`, Default: `true`)
- `createdAt` / `updatedAt` (`DateTime`)

#### `OrganizationMember`

Junction table mapping users to organizations.

- `id` (`String`, Primary Key, UUID)
- `organizationId` (`String`, FK -> `Organization.id` CASCADE)
- `userId` (`String`, FK -> `User.id` CASCADE)
- `role` (`OrgRole`, Default: `MEMBER`)
- `isActive` (`Boolean`, Default: `true`)
- `joinedAt` (`DateTime`)
- **Constraints & Indexes:** Unique `(organizationId, userId)`, Indexes on `organizationId`, `userId`.

#### `User`

Platform user account.

- `id` (`String`, Primary Key, UUID)
- `name` (`String`)
- `email` (`String`, Unique)
- `passwordHash` (`String`)
- `role` (`Role`, Default: `USER`)
- `isDeleted` (`Boolean`, Default: `false`)

---

### 2. Events & Payment Configurations

#### `Event`

Core event entity managing registrations, payments, certificates, and forms.

- `id` (`String`, Primary Key, UUID)
- `organizationId` (`String`, FK -> `Organization.id` CASCADE)
- `userId` (`String`, FK -> `User.id` CASCADE)
- `title` (`String`)
- `slug` (`String`, Unique)
- `description` (`String?`, Text)
- `status` (`EventStatus`, Default: `DRAFT`)
- `paymentEnabled` (`Boolean`, Default: `false`)
- `templateType` (`CertificateTemplateType`, Default: `COMPLETION`)
- `date` (`DateTime?`)
- `link` (`String?`)
- `bannerUrl` (`String?`)
- `thankYouMessage` (`String?`, Text)
- **Indexes:** `organizationId`, `userId`, `slug`, `status`.

#### `PaymentConfig`

Price and currency configuration associated with a paid event.

- `id` (`String`, Primary Key, UUID)
- `eventId` (`String`, Unique, FK -> `Event.id` CASCADE)
- `amount` (`Int` — stored in smallest currency unit, e.g., paise for INR)
- `currency` (`String`, Default: `"INR"`)
- `description` (`String?`, Text)

---

### 3. Dynamic Form Builder

#### `Form`

Form schema attached to an event.

- `id` (`String`, Primary Key, UUID)
- `eventId` (`String`, Unique, FK -> `Event.id` CASCADE)
- `isMultiStep` (`Boolean`, Default: `false`)
- `settings` (`Json?`)
- `publishedAt` (`DateTime?`)
- `isDeleted` (`Boolean`, Default: `false`)

#### `FormStep`

Step definition for multi-step forms.

- `id` (`String`, Primary Key, UUID)
- `formId` (`String`, FK -> `Form.id` CASCADE)
- `stepNumber` (`Int`)
- `title` (`String`)
- `description` (`String?`, Text)
- **Constraints & Indexes:** Unique `(formId, stepNumber)`, Index on `formId`.

#### `FormField`

Individual question/field inside a form.

- `id` (`String`, Primary Key, UUID)
- `formId` (`String`, FK -> `Form.id` CASCADE)
- `stepId` (`String?`, FK -> `FormStep.id` SET NULL)
- `key` (`String` — programmatic field identifier)
- `type` (`FormFieldType`)
- `label` (`String`)
- `required` (`Boolean`, Default: `false`)
- `order` (`Int`)
- `options` (`Json?` — options for SELECT, RADIO, CHECKBOX)
- `validation` (`Json?` — regex, min/max, custom rules)
- **Constraints & Indexes:** Unique `(formId, key)`, Indexes on `formId`, `stepId`.

---

### 4. Visitor Tracking & Funnels

#### `Visitor`

Anonymous visitor tracked via browser UUID.

- `id` (`String`, Primary Key, UUID)
- `uuid` (`String`, Unique)
- `ipAddress` (`String?`)
- `userAgent` (`String?`, Text)
- `firstSeenAt` / `lastSeenAt` (`DateTime`)

#### `VisitSession`

Tracks a visitor's engagement lifecycle on a specific event form.

- `id` (`String`, Primary Key, UUID)
- `visitorId` (`String`, FK -> `Visitor.id` CASCADE)
- `eventId` (`String`, FK -> `Event.id` CASCADE)
- `status` (`SubmissionStatus`, Default: `VISITED`)
- `startedAt` (`DateTime`)
- `submittedAt` (`DateTime?`)
- **Constraints & Indexes:** Unique `(visitorId, eventId)`, Indexes on `visitorId`, `eventId`, `status`.

#### `PartialSubmission`

Auto-saved draft or incomplete submission state.

- `id` (`String`, Primary Key, ULID)
- `formId` (`String`, FK -> `Form.id` CASCADE)
- `eventId` (`String`, FK -> `Event.id` CASCADE)
- `visitorId` (`String`, FK -> `Visitor.id` CASCADE)
- `contactId` (`String?`, FK -> `Contact.id` CASCADE)
- `lastFieldKey` / `lastFieldOrder` (`String?`, `Int?`)
- `dropoffFieldKey` / `dropoffFieldOrder` (`String?`, `Int?`)
- `partialAnswers` (`Json`)
- `contactSnapshot` (`Json?`)
- `isContactExtracted` (`Boolean`, Default: `false`)

---

### 5. Contacts & Tagging

#### `Contact`

Deduplicated organization contact profile (keyed on email/phone).

- `id` (`String`, Primary Key, UUID)
- `organizationId` (`String`, FK -> `Organization.id` CASCADE)
- `name` (`String?`)
- `email` (`String?`)
- `phone` (`String?`)
- `isDeleted` (`Boolean`, Default: `false`)
- **Constraints & Indexes:** Unique `(organizationId, email)`, Unique `(organizationId, phone)`, Indexes on `organizationId`, `email`, `phone`, `createdAt`.

#### `ContactEvent`

Junction table linking contacts to events they participated in.

- `id` (`String`, Primary Key, UUID)
- `contactId` (`String`, FK -> `Contact.id` CASCADE)
- `eventId` (`String`, FK -> `Event.id` CASCADE)
- `source` (`ContactEventSource?`)
- **Constraints & Indexes:** Unique `(contactId, eventId)`.

#### `Tag` & `ContactTag`

Organizational tagging system for contact categorization.

- `Tag`: `id`, `organizationId`, `name`. Unique `(organizationId, name)`.
- `ContactTag`: Primary Key `(contactId, tagId)` linking `Contact` and `Tag`.

---

### 6. Form Submissions & Answers

#### `FormSubmission`

Completed form submission record.

- `id` (`String`, Primary Key, UUID)
- `organizationId` (`String?`, FK -> `Organization.id` CASCADE)
- `formId` (`String`, FK -> `Form.id` CASCADE)
- `eventId` (`String`, FK -> `Event.id` CASCADE)
- `visitorId` (`String`, FK -> `Visitor.id` CASCADE)
- `contactId` (`String?`, FK -> `Contact.id` SET NULL)
- `status` (`SubmissionStatus`, Default: `SUBMITTED`)
- `submittedAt` (`DateTime`)

#### `SubmissionAnswer`

Individual answer for a form field inside a submission.

- `id` (`String`, Primary Key, UUID)
- `submissionId` (`String`, FK -> `FormSubmission.id` CASCADE)
- `fieldId` (`String`, FK -> `FormField.id` CASCADE)
- `fieldKey` (`String`)
- `valueText` (`String?`, Text)
- `valueNumber` (`Float?`)
- `valueBoolean` (`Boolean?`)
- `valueDate` (`DateTime?`)
- `valueJson` (`Json?`)
- `fileUrl` (`String?`)

---

### 7. Payments

#### `Payment`

Tracks online payment status via Razorpay.

- `id` (`String`, Primary Key, UUID)
- `organizationId` (`String?`, FK -> `Organization.id` CASCADE)
- `eventId` (`String`, FK -> `Event.id` CASCADE)
- `submissionId` (`String`, Unique, FK -> `FormSubmission.id` CASCADE)
- `contactId` (`String?`, FK -> `Contact.id` SET NULL)
- `amount` (`Int`)
- `currency` (`String`, Default: `"INR"`)
- `status` (`PaymentStatus`, Default: `CREATED`)
- `razorpayOrderId` (`String?`, Unique)
- `razorpayPaymentId` (`String?`, Unique)
- `paidAt` (`DateTime?`)
- `webhookConfirmed` (`Boolean`, Default: `false`)

---

### 8. Certificates

#### `Certificate`

Generated PDF certificate record with QR verification.

- `id` (`String`, Primary Key, UUID)
- `organizationId` (`String?`, FK -> `Organization.id`)
- `submissionId` (`String?`, Unique, FK -> `FormSubmission.id` CASCADE)
- `contactId` (`String?`, FK -> `Contact.id` CASCADE)
- `eventId` (`String?`, FK -> `Event.id` CASCADE)
- `fileAssetId` (`String?`, FK -> `FileAsset.id`)
- `status` (`CertificateStatus`, Default: `QUEUED`)
- `templateType` (`CertificateTemplateType`, Default: `COMPLETION`)
- `issuedAt` (`DateTime?`)

---

### 9. Message Logs & Communications

#### `MessageLog`

Outbound WhatsApp/Email communication log.

- `id` (`String`, Primary Key, UUID)
- `organizationId` (`String?`, FK -> `Organization.id`)
- `contactId` (`String`, FK -> `Contact.id` CASCADE)
- `eventId` (`String?`, FK -> `Event.id` SET NULL)
- `type` (`MessageType`: `EMAIL` | `WHATSAPP` | `SMS`)
- `template` (`String`)
- `params` (`Json?`)
- `status` (`MessageStatus`, Default: `QUEUED`)
- `sentAt` (`DateTime?`)
- `attemptCount` (`Int`, Default: `1`)

---

### 10. File Assets

#### `FileAsset`

Uploaded files (form submission attachments, generated certificates, banners).

- `id` (`String`, Primary Key, UUID)
- `organizationId` (`String?`, FK -> `Organization.id`)
- `url` (`String`)
- `storageKey` (`String`)
- `mimeType` (`String`)
- `name` (`String`)
- `size` (`Int`)
- `context` (`String`)
- `contactId` / `eventId` / `visitorId` (`String?`)

---

### 11. Analytics & Dropoff Stats

#### `EventAnalytics` & `EventAnalyticsDaily`

Total and daily aggregated funnel metrics (Visits → Started → Submitted → Conversion Rate).

#### `FieldDropoffStat`

Tracks form field dropoff counters per field and date to identify friction points.

---

### 12. Audit Logs & Exports

#### `AuditLog`

Tracks administrative operations (`created`, `updated`, `published`, `closed`, `deleted`) across entities.

#### `ExportLog`

Audit record for background CSV export jobs (`PENDING`, `PROCESSING`, `DONE`, `FAILED`).

---

## Entity Relationship Overview

```
 ┌────────────────┐         1:N         ┌───────────────┐
 │  Organization  ├────────────────────>│ Organization  │
 └───────┬────────┘                     │    Member     │
         │                              └───────────────┘
         │ 1:N
         ├───> Event ─── (1:1) ───> Form ─── (1:N) ───> FormStep ─── (1:N) ───> FormField
         │       │                   │                                             │
         │       │ 1:N               │ 1:N                                         │ 1:N
         │       ▼                   ▼                                             ▼
         │   VisitSession    FormSubmission ────────────────────────────────> SubmissionAnswer
         │       │                   │
         │       │ N:1               ├─────────────── (1:1) ───────────────┐
         │       ▼                   ▼                                     ▼
         ├───> Visitor            Payment                             Certificate
         │                           │                                     │
         │ N:1                       │ N:1                                 │ N:1
         ▼                           ▼                                     ▼
      Contact <──────────────────────┴─────────────────────────────────────┘
         │
         ├─── (N:M) ───> Tag
         ├─── (1:N) ───> MessageLog
         └─── (1:N) ───> FileAsset
```

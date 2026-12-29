# Business & System Workflows — SmartFormFlow

This document details the end-to-end business logic, data state transitions, and background execution flows within SmartFormFlow.

---

## Table of Contents

- [Workflow 1: Dynamic Form Building &amp; Event Publishing](#workflow-1-dynamic-form-building--event-publishing)
- [Workflow 2: Visitor Funnel &amp; Form Submission Lifecycle](#workflow-2-visitor-funnel--form-submission-lifecycle)
- [Workflow 3: Razorpay Payment Order &amp; Verification Flow](#workflow-3-razorpay-payment-order--verification-flow)
- [Workflow 4: Asynchronous Certificate PDF Generation &amp; Verification](#workflow-4-asynchronous-certificate-pdf-generation--verification)
- [Workflow 5: Templated WhatsApp &amp; Email Message Dispatch](#workflow-5-templated-whatsapp--email-message-dispatch)
- [Workflow 6: Asynchronous Queue-Based CSV Export](#workflow-6-asynchronous-queue-based-csv-export)

---

## Workflow 1: Dynamic Form Building & Event Publishing

```
┌─────────────┐      ┌─────────────┐      ┌─────────────┐      ┌─────────────┐
│  Create     │ ───> │ Define Form │ ───> │ Configure   │ ───> │  Publish    │
│  Draft      │      │ Steps &     │      │ Payment &   │      │  Event      │
│  Event      │      │ Fields      │      │ Certificate │      │  (ACTIVE)   │
└─────────────┘      └─────────────┘      └─────────────┘      └─────────────┘
```

### Steps:

1. **Event Initialization:** An Admin creates an event (`POST /api/events`) in `DRAFT` status with a unique URL slug, title, description, and optional banner image.
2. **Form Schema Definition:** The admin uses the Form Builder interface (`POST /api/forms/event/:eventId` or `PUT /api/forms/event/:eventId`) to define:
   - Form layout mode: Single-step vs Multi-step (`isMultiStep: true`).
   - Dynamic steps (`FormStep` records) with titles and descriptions.
   - Form fields (`FormField` records) specifying type (`TEXT`, `NUMBER`, `EMAIL`, `DATE`, `SELECT`, `RADIO`, `CHECKBOX`, `FILE`), order, label, options, and Zod validation rules (required, regex, min/max).
3. **Optional Modules:**
   - **Paid Event:** Enable payment and configure price/currency (`PaymentConfig`).
   - **Certificate:** Configure default certificate template (`COMPLETION`, `ACHIEVEMENT`, etc.).
4. **Publish Gating:** When publishing (`POST /api/forms/:formId/publish` or `PUT /api/events/:id/publish`), the backend checks that at least 1 form field exists. The event status changes from `DRAFT` to `ACTIVE`, and `publishedAt` timestamp is set.

---

## Workflow 2: Visitor Funnel & Form Submission Lifecycle

```
┌─────────────┐      ┌─────────────┐      ┌─────────────┐      ┌─────────────┐
│ Page Visit  │ ───> │ Start Form  │ ───> │ Save Drafts │ ───> │ Submit      │
│ (VISITED)   │      │ (STARTED)   │      │ (Partial)   │      │ (SUBMITTED) │
└─────────────┘      └─────────────┘      └─────────────┘      └─────────────┘
```

### Steps:

1. **Visitor Identification:** When a user visits `/form/:slug`, the client generates or retrieves a UUID stored in browser storage (`Visitor` table).
2. **Visit Session (VISITED):** A `POST /api/submissions/:slug/visit` request logs a `VisitSession` record with status `VISITED`. Redis increments live visit counters.
3. **Start Form (STARTED):** When the user interacts with the first field, `POST /api/submissions/:slug/start` updates `VisitSession` status to `STARTED`.
4. **Draft Auto-Saving:** As the user fills form fields, client debounce logic calls `POST /api/submissions/:slug/draft`, creating/updating a `PartialSubmission` record with `partialAnswers` JSON and current field order.
5. **Dropoff Tracking:** If the user abandons the form, background daily analytics aggregate field dropoffs based on `dropoffFieldKey`.
6. **Form Submission (SUBMITTED):**
   - The user submits answers (`POST /api/submissions/:slug/submit`).
   - Backend validates field answers against field constraints.
   - Files uploaded via `POST /api/files/upload` are linked via `FileAsset` records.
   - **Contact Deduplication:** The backend extracts email/phone and checks `Contact` table for existing records under the organization. If match exists, updates contact details; otherwise creates a new `Contact`.
   - Creates `FormSubmission` and `SubmissionAnswer` records.
   - Updates `VisitSession` to `SUBMITTED`.

---

## Workflow 3: Razorpay Payment Order & Verification Flow

```
┌─────────────┐      ┌─────────────┐      ┌─────────────┐      ┌─────────────┐
│  Form       │ ───> │ Create      │ ───> │ Razorpay    │ ───> │ Verify      │
│  Submitted  │      │ Order       │      │ Checkout    │      │ Payment     │
└─────────────┘      └─────────────┘      └─────────────┘      └─────────────┘
```

### Steps:

1. **Order Creation:** If the event has `paymentEnabled: true`, form submission returns payment metadata. `POST /api/payments/create-order` creates a Razorpay order via Razorpay SDK and returns `razorpayOrderId`, `amount`, and `keyId`. A `Payment` record is created in `CREATED` status.
2. **Client Checkout:** The Next.js client launches the native Razorpay Modal using script injection.
3. **Payment Verification:** Upon payment completion on client, `POST /api/payments/verify` sends `razorpayOrderId`, `razorpayPaymentId`, and `razorpaySignature` to backend.
4. **HMAC Signature Validation:** Backend computes HMAC-SHA256 of `order_id + "|" + payment_id` using Razorpay Key Secret.
5. **Status Update & Trigger:** Upon signature match, `Payment` status transitions to `SUCCESS`, `paidAt` is set, and downstream tasks (e.g. automatic certificate queueing) trigger.

---

## Workflow 4: Asynchronous Certificate PDF Generation & Verification

```
┌─────────────┐      ┌─────────────┐      ┌─────────────┐      ┌─────────────┐
│ Issue Cert  │ ───> │ Push to     │ ───> │ Worker PDF  │ ───> │ Public QR   │
│ Trigger     │      │ BullMQ      │      │ Generation  │      │ Verification│
└─────────────┘      └─────────────┘      └─────────────┘      └─────────────┘
```

### Steps:

1. **Certificate Trigger:** An admin calls `POST /api/certificates/generate` or `POST /api/certificates/issue-direct` (or triggered upon submission/payment).
2. **Queue Push:** Backend creates a `Certificate` record in `QUEUED` status and pushes a job to `certificateQueue` (BullMQ in Redis).
3. **Worker Processing:**
   - The worker process (`worker.ts` -> `certificateWorker`) picks up the job.
   - Certificate parameters (recipient name, event title, date, certificate ID) are resolved via `certificateService.resolveParams`.
   - Worker generates a QR code URL pointing to `/certificates/verify?certificateId={id}`.
   - Worker renders HTML certificate template and compiles it into a PDF buffer using Puppeteer/PDF rendering service.
   - Stores PDF in storage (`FileAsset`) and links `fileAssetId`.
   - Certificate status updates to `GENERATED` / `UPLOADED`.
4. **Public Verification:** Anyone scanning the QR code accesses `/certificates/verify?certificateId={id}`, executing `GET /api/certificates/verify`, returning recipient name, event details, issue date, and validation badge.

---

## Workflow 5: Templated WhatsApp & Email Message Dispatch

```
┌─────────────┐      ┌─────────────┐      ┌─────────────┐      ┌─────────────┐
│ Trigger     │ ───> │ Create      │ ───> │ Worker Pick │ ───> │ AiSensy /   │
│ Message     │      │ MessageLog  │      │ & Send      │      │ SMTP API    │
└─────────────┘      └─────────────┘      └─────────────┘      └─────────────┘
```

### Steps:

1. **Single/Bulk Dispatch:** Admin calls `POST /api/messages/send` or `POST /api/messages/admin/events/:eventId/bulk-send`.
2. **Message Enqueueing:**
   - Backend queries target contacts for the event.
   - Inserts `MessageLog` records in `QUEUED` status for each recipient.
   - Pushes job payloads to `messageQueue` (BullMQ).
3. **Worker Execution:**
   - `messageWorker` reads jobs from Redis queue.
   - Interpolates parameters (e.g. `{{name}}`, `{{event_title}}`, `{{certificate_url}}`).
   - For `WHATSAPP`: Dispatches via AiSensy WhatsApp Business API.
   - For `EMAIL`: Dispatches via SMTP (Nodemailer).
4. **Result Logging:** Updates `MessageLog` status to `SENT` or `FAILED`, logging provider response payloads or error tracebacks.

---

## Workflow 6: Asynchronous Queue-Based CSV Export

```
┌─────────────┐      ┌─────────────┐      ┌─────────────┐      ┌─────────────┐
│ Request     │ ───> │ Queue       │ ───> │ Stream CSV  │ ───> │ Download    │
│ Export      │      │ Job ID      │      │ to Redis    │      │ File        │
└─────────────┘      └─────────────┘      └─────────────┘      └─────────────┘
```

### Steps:

1. **Enqueue Export:** Admin calls `POST /api/exports/admin/events/:id/export` or `POST /api/exports/admin/contacts/export`.
2. **Log Record:** Creates `ExportLog` with status `PENDING` and returns `exportLogId`.
3. **Worker Processing:**
   - Worker queries submissions/contacts in stream batches to maintain low memory footprint.
   - Formats records into CSV string format.
   - Stores compiled CSV file buffer temporarily in Redis cache with expiration TTL.
   - Updates `ExportLog` status to `DONE` and records total row count.
4. **Client Polling & Download:**
   - Client polls `GET /api/exports/admin/exports/:exportLogId/status`.
   - Once status is `DONE`, client triggers `GET /api/exports/admin/exports/:exportLogId/download`, streaming the CSV download.

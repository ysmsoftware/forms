import { SubmissionsRepository, SubmissionForExport } from "../repositories/submission.repo";
import { FormRepositories } from "../repositories/form.repo";
import { ExportLogRepository } from "../repositories/export-log.repo";
import { ContactRepository, ContactForExport } from "../repositories/contact.repo";
import { ExportJobData } from "../queues/message.queue";
import { redis } from "../config/redis";
import logger from "../config/logger";
import PDFDocument from "pdfkit";

export class ExportWorkerService {
    constructor(
        private submissionRepo: SubmissionsRepository,
        private formRepo: FormRepositories,
        private exportLogRepo: ExportLogRepository,
        private contactRepo: ContactRepository,
    ) { }

    async process(data: ExportJobData): Promise<void> {
        const { exportLogId, type } = data;
        await this.exportLogRepo.markProcessing(exportLogId, `export-${exportLogId}`);

        try {
            if (type === "CONTACTS") {
                await this.processContactsExport(data);
            } else {
                await this.processSubmissionsExport(data);
            }
        } catch (err) {
            await this.exportLogRepo.markFailed(exportLogId, (err as Error).message);
            throw err;
        }
    }

    private async processSubmissionsExport(data: ExportJobData): Promise<void> {
        const { exportLogId, eventId, userName, eventTitle, paymentEnabled } = data;
        if (!eventId || !eventTitle) {
            throw new Error("Missing required event parameters for submissions export");
        }

        // 1. Load form fields (ordered) to define dynamic columns
        const form = await this.formRepo.findByEventId(eventId);
        const formFields = this.extractOrderedFields(form);

        // 2. Load all submitted submissions with their answers
        const submissions = await this.submissionRepo.findSubmissionsWithAnswersByEvent(
            eventId,
            { status: "SUBMITTED", limit: 100_000, offset: 0 }
        );

        // 3. Build CSV
        const csv = this.buildCsv(submissions, formFields, !!paymentEnabled);

        const slug = this.slugify(eventTitle);
        const ts = this.formatTimestamp(new Date());
        const userSlug = this.slugify(userName);
        const fileName = `${slug}-${ts}-${userSlug}.csv`;

        await redis.set(`csv:${exportLogId}`, csv, "EX", 86400);
        await this.exportLogRepo.markDone(exportLogId, submissions.length, fileName);
        logger.info(`Export done: ${fileName} (${submissions.length} rows)`);
    }

    private async processContactsExport(data: ExportJobData): Promise<void> {
        const { exportLogId, organizationId, search, eventId, userName, format } = data;

        const contacts = await this.contactRepo.findContactsForExport({
            organizationId,
            search,
            eventId,
        });

        const slug = eventId ? this.slugify(data.eventTitle ?? "contacts") : "contacts";
        const ts = this.formatTimestamp(new Date());
        const userSlug = this.slugify(userName);

        let fileData: string;
        let fileName: string;

        if (format === "pdf") {
            const title = eventId ? `Contacts Export - ${data.eventTitle}` : "Contacts Export";
            const pdfBuffer = await this.generateContactsPdf(contacts, title);
            fileData = pdfBuffer.toString("base64");
            fileName = `${slug}-${ts}-${userSlug}.pdf`;
        } else {
            fileData = this.buildContactsCsv(contacts);
            fileName = `${slug}-${ts}-${userSlug}.csv`;
        }

        await redis.set(`csv:${exportLogId}`, fileData, "EX", 86400);
        await this.exportLogRepo.markDone(exportLogId, contacts.length, fileName);
        logger.info(`Export done: ${fileName} (${contacts.length} rows)`);
    }

    private generateContactsPdf(contacts: ContactForExport[], title: string): Promise<Buffer> {
        return new Promise((resolve, reject) => {
            const doc = new PDFDocument({ margin: 30, size: "A4" });
            const chunks: Buffer[] = [];
            doc.on("data", (chunk) => chunks.push(chunk));
            doc.on("end", () => resolve(Buffer.concat(chunks)));
            doc.on("error", (err) => reject(err));

            // PDF title
            doc.fontSize(18).fillColor("#0f172a").text(title, { align: "center" });
            doc.moveDown(1);

            // Table headers and columns
            const colWidths = {
                name: 90,
                email: 110,
                phone: 80,
                createdAt: 105,
                events: 80,
                tags: 70,
            };
            const colPositions = {
                name: 30,
                email: 30 + 90,
                phone: 30 + 90 + 110,
                createdAt: 30 + 90 + 110 + 80,
                events: 30 + 90 + 110 + 80 + 105,
                tags: 30 + 90 + 110 + 80 + 105 + 80,
            };

            const drawHeaders = (startY: number) => {
                doc.fillColor("#f1f5f9")
                   .rect(30, startY, 535, 20)
                   .fill();

                doc.fillColor("#0f172a").fontSize(9);
                const headers = [
                    { text: "Name", x: colPositions.name, w: colWidths.name },
                    { text: "Email", x: colPositions.email, w: colWidths.email },
                    { text: "Phone", x: colPositions.phone, w: colWidths.phone },
                    { text: "Created At", x: colPositions.createdAt, w: colWidths.createdAt },
                    { text: "Events", x: colPositions.events, w: colWidths.events },
                    { text: "Tags", x: colPositions.tags, w: colWidths.tags }
                ];

                headers.forEach(h => {
                    doc.text(h.text, h.x + 4, startY + 4, { width: h.w - 8, lineBreak: false });
                });
            };

            drawHeaders(doc.y);
            doc.y += 20;

            // Draw data rows
            contacts.forEach((contact, index) => {
                // If y coordinate is too high, add page and redraw headers
                if (doc.y > 780) {
                    doc.addPage();
                    drawHeaders(30);
                    doc.y = 50; // 30 margin + 20 header height
                }

                // Format fields
                const formattedDate = contact.createdAt.toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                    hour12: true,
                }).replace(/\b(am|pm)\b/gi, (match) => match.toLowerCase());

                const events = contact.contactEvents
                    .map((ce) => ce.event?.title ?? "")
                    .filter(Boolean)
                    .join(", ");
                const tags = contact.tags
                    .map((ct) => ct.tag?.name ?? "")
                    .filter(Boolean)
                    .join(", ");

                const startY = doc.y;

                // Measure content heights to keep cells aligned
                const nameHeight = doc.heightOfString(contact.name || "", { width: colWidths.name - 8 });
                const emailHeight = doc.heightOfString(contact.email || "", { width: colWidths.email - 8 });
                const phoneHeight = doc.heightOfString(contact.phone || "", { width: colWidths.phone - 8 });
                const dateHeight = doc.heightOfString(formattedDate, { width: colWidths.createdAt - 8 });
                const eventsHeight = doc.heightOfString(events, { width: colWidths.events - 8 });
                const tagsHeight = doc.heightOfString(tags, { width: colWidths.tags - 8 });

                const maxRowHeight = Math.max(15, nameHeight, emailHeight, phoneHeight, dateHeight, eventsHeight, tagsHeight) + 8;

                // Alternate row colors
                if (index % 2 === 1) {
                    doc.fillColor("#f8fafc")
                       .rect(30, startY, 535, maxRowHeight)
                       .fill();
                }

                // Draw row border bottom
                doc.strokeColor("#e2e8f0")
                   .lineWidth(0.5)
                   .moveTo(30, startY + maxRowHeight)
                   .lineTo(565, startY + maxRowHeight)
                   .stroke();

                doc.fillColor("#334155").fontSize(8);

                doc.text(contact.name || "", colPositions.name + 4, startY + 4, { width: colWidths.name - 8 });
                doc.text(contact.email || "", colPositions.email + 4, startY + 4, { width: colWidths.email - 8 });
                doc.text(contact.phone || "", colPositions.phone + 4, startY + 4, { width: colWidths.phone - 8 });
                doc.text(formattedDate, colPositions.createdAt + 4, startY + 4, { width: colWidths.createdAt - 8 });
                doc.text(events, colPositions.events + 4, startY + 4, { width: colWidths.events - 8 });
                doc.text(tags, colPositions.tags + 4, startY + 4, { width: colWidths.tags - 8 });

                doc.y = startY + maxRowHeight;
            });

            doc.end();
        });
    }

    private buildContactsCsv(contacts: ContactForExport[]): string {
        const escape = (v: unknown): string => {
            if (v === null || v === undefined) return "";
            const s = String(v);
            return s.includes(",") || s.includes('"') || s.includes("\n")
                ? `"${s.replace(/"/g, '""')}"`
                : s;
        };

        const HEADERS = [
            "Name",
            "Email",
            "Phone",
            "Created At",
            "Associated Events",
            "Assigned Tags"
        ];

        const rows = contacts.map((contact) => {
            const associatedEvents = contact.contactEvents
                .map((ce) => ce.event?.title ?? "")
                .filter(Boolean)
                .join("; ");
            const assignedTags = contact.tags
                .map((ct) => ct.tag.name)
                .join("; ");

            return [
                escape(contact.name ?? ""),
                escape(contact.email ?? ""),
                escape(contact.phone ?? ""),
                escape(
                    contact.createdAt
                        ? new Date(contact.createdAt).toLocaleString("en-IN", {
                              timeZone: "Asia/Kolkata",
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                              second: "2-digit",
                              hour12: true,
                          })
                        : ""
                ),
                escape(associatedEvents),
                escape(assignedTags),
            ].join(",");
        });

        return [HEADERS.map(escape).join(","), ...rows].join("\r\n");
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    /**
     * Flatten steps → fields into a single ordered array.
     * Multi-step forms: sorted by stepNumber then field order.
     * Single-step forms: sorted by field order only.
     */
    private extractOrderedFields(form: any): { key: string; label: string; type: string }[] {
        if (!form) return [];

        const fields: { key: string; label: string; type: string; _order: [number, number] }[] = [];

        if (form.steps && form.steps.length > 0) {
            for (const step of form.steps) {
                for (const field of step.fields ?? []) {
                    fields.push({
                        key: field.key,
                        label: field.label,
                        type: field.type,
                        _order: [step.stepNumber, field.order],
                    });
                }
            }
        }

        // Flat fields (non-multi-step or orphaned fields)
        for (const field of form.fields ?? []) {
            fields.push({
                key: field.key,
                label: field.label,
                type: field.type,
                _order: [0, field.order],
            });
        }

        // Sort: stepNumber ASC, then field.order ASC
        fields.sort((a, b) => {
            if (a._order[0] !== b._order[0]) return a._order[0] - b._order[0];
            return a._order[1] - b._order[1];
        });

        // Deduplicate by key (in case a key appears in both steps[] and fields[])
        const seen = new Set<string>();
        return fields
            .filter((f) => {
                if (seen.has(f.key)) return false;
                seen.add(f.key);
                return true;
            })
            .map(({ key, label, type }) => ({ key, label, type }));
    }

    /**
     * Build the full CSV string.
     *
     * Column layout:
     *   [Meta columns] | [Payment columns — only if paymentEnabled] | [One column per form field]
     *
     * Meta columns (always present):
     *   Submission ID | Submitted At | Status | Contact Name | Contact Email | Contact Phone
     *
     * Payment columns (only when event.paymentEnabled = true):
     *   Payment Status | Payment Amount (INR)
     *
     * Form-field columns:
     *   - Header = field.label
     *   - Value   = resolved answer value (see resolveValue)
     */
    private buildCsv(
        submissions: SubmissionForExport[],
        formFields: { key: string; label: string; type: string }[],
        paymentEnabled: boolean
    ): string {
        const escape = (v: unknown): string => {
            if (v === null || v === undefined) return "";
            const s = String(v);
            return s.includes(",") || s.includes('"') || s.includes("\n")
                ? `"${s.replace(/"/g, '""')}"`
                : s;
        };

        const META_HEADERS = [
            "Submission ID",
            "Submitted At",
            "Status",
            "Contact Name",
            "Contact Email",
            "Contact Phone",
            ...(paymentEnabled ? ["Payment Status", "Payment Amount (INR)"] : []),
        ];

        const FIELD_HEADERS = formFields.map((f) => f.label);
        const HEADERS = [...META_HEADERS, ...FIELD_HEADERS];

        const rows = submissions.map((sub) => {
            // Build a lookup map: fieldKey → answer
            const answerMap = new Map(sub.answers.map((a) => [a.fieldKey, a]));

            const meta = [
                escape(sub.id),
                escape(sub.submittedAt ? new Date(sub.submittedAt).toISOString() : ""),
                escape(sub.status),
                escape(sub.contact?.name ?? ""),
                escape(sub.contact?.email ?? ""),
                escape(sub.contact?.phone ?? ""),
                ...(paymentEnabled
                    ? [
                        escape(sub.payment?.status ?? ""),
                        escape(sub.payment?.amount != null ? sub.payment.amount / 100 : ""),
                    ]
                    : []),
            ];

            const dynamicCols = formFields.map((field) => {
                const answer = answerMap.get(field.key);
                return escape(this.resolveValue(answer, field.type));
            });

            return [...meta, ...dynamicCols].join(",");
        });

        return [HEADERS.map(escape).join(","), ...rows].join("\r\n");
    }

    /**
     * Pick the most meaningful scalar value from a SubmissionAnswer.
     *
     * FILE fields → emit the fileUrl so it's clickable in Excel/Sheets.
     * CHECKBOX / RADIO with valueJson → serialise as comma-separated labels.
     * DATE fields → ISO date string.
     * Everything else → valueText or valueNumber.
     */
    private resolveValue(
        answer: SubmissionForExport["answers"][number] | undefined,
        fieldType: string
    ): string {
        if (!answer) return "";

        if (fieldType === "FILE") {
            return answer.fileUrl ?? "";
        }

        if (answer.valueText !== null && answer.valueText !== undefined) {
            return answer.valueText;
        }

        if (answer.valueNumber !== null && answer.valueNumber !== undefined) {
            return String(answer.valueNumber);
        }

        if (answer.valueBoolean !== null && answer.valueBoolean !== undefined) {
            return answer.valueBoolean ? "Yes" : "No";
        }

        if (answer.valueDate !== null && answer.valueDate !== undefined) {
            return new Date(answer.valueDate).toISOString().slice(0, 10);
        }

        if (answer.valueJson !== null && answer.valueJson !== undefined) {
            // Arrays (multi-select / checkbox): join labels with semicolon
            if (Array.isArray(answer.valueJson)) {
                return answer.valueJson.join("; ");
            }
            return JSON.stringify(answer.valueJson);
        }

        return "";
    }

    private slugify(text: string): string {
        return text
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "");
    }

    private formatTimestamp(date: Date): string {
        return date
            .toISOString()
            .replace(/[-T:]/g, "")
            .slice(0, 14);
    }
}
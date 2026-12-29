import { BadRequestError, ForbiddenError, NotFoundError } from '../errors/http-errors';
import { certificateQueue } from '../queues/certificate.queue';
import { ISubmissionRepository } from '../repositories/submission.repo';
import { ICertificateRepository } from './../repositories/certificate.repo';
import { EventService } from './event.service';
import { IContactRepository } from '../repositories/contact.repo';
import { CertificateTemplateType, CertificateStatus } from '@prisma/client';
import { CertificateWithRelations } from '../repositories/certificate.repo';
import pLimit from 'p-limit';


type IssueResult =
    | { submissionId: string; success: true; data: any }
    | { submissionId: string; success: false; error: Error };

export class CertificateService {
    constructor(
        private certificateRepo: ICertificateRepository,
        private submissionRepo: ISubmissionRepository,
        private eventService: EventService,
        private contactRepo: IContactRepository
    ) { }

    async issueCertificates(
        organizationId: string,
        submissionIds: string[],
        paramOverrides?: Record<string, string>,
        regenerate: boolean = false
    ): Promise<IssueResult[]> {

        const results: IssueResult[] = [];
        const batchSize = 50;
        const limit = pLimit(5);

        for (let i = 0; i < submissionIds.length; i += batchSize) {

            const batch = submissionIds.slice(i, i + batchSize);

            const batchResults = await Promise.all(
                batch.map(submissionId => limit(async () => {
                    try {
                        const data = await this.issueCertificate(organizationId, submissionId, paramOverrides, regenerate);
                        return { submissionId, success: true as const, data };
                    } catch (error) {
                        return { submissionId, success: false as const, error: error as Error };
                    }
                }))
            );

            results.push(...batchResults);
        }

        return results;
    }

    private async issueCertificate(
        organizationId: string,
        submissionId: string,
        paramOverrides?: Record<string, string>,
        regenerate: boolean = false
    ) {
        const submission = await this.submissionRepo.findSubmissionById(submissionId);
        if (!submission) {
            throw new NotFoundError("Submission not found");
        }
        if (submission.organizationId && submission.organizationId !== organizationId) {
            throw new ForbiddenError("Submission does not belong to this organization");
        }

        const existing = await this.certificateRepo.findBySubmissionId(submissionId);
        if (existing && existing.status === 'GENERATED' && !regenerate) {
            return existing;
        }

        const event = await this.eventService.findbyId(submission.eventId, organizationId);
        if (!event) {
            throw new NotFoundError("Event not found");
        }

        const { resolved } = this.buildEventTemplateParams(event, submission.contact?.name);
        const mergedParams = this.mergeNonEmptyParams(resolved, paramOverrides);
        this.assertTemplateParamsComplete(event.templateType, mergedParams, submission.contact?.name);

        if (!existing) {
            const certificate = await this.certificateRepo.create({
                organizationId: submission.organizationId ?? undefined,
                submissionId,
                ...(submission.contactId && { contactId: submission.contactId }),
                eventId: submission.eventId,
                status: 'QUEUED',
                templateType: event.templateType,
            });

            await certificateQueue.add(
                "generate-certificate",
                { certificateId: certificate.id, paramOverrides: mergedParams },
                { jobId: certificate.id },
            );
            return certificate;
        }

        // Existing FAILED / stale / regenerate — reset to QUEUED and enqueue fresh generation
        const updated = await this.certificateRepo.updateStatus(
            existing.id,
            'QUEUED',
            regenerate ? null : undefined,
            event.templateType
        );
        await this.ensureJobExists(existing.id, mergedParams, regenerate);
        return updated;
    }

    private async ensureJobExists(
        certificateId: string,
        paramOverrides?: Record<string, string>,
        regenerate: boolean = false
    ) {
        const job = await certificateQueue.getJob(certificateId);

        if (!job) {
            await certificateQueue.add(
                "generate-certificate",
                { certificateId, paramOverrides },
                { jobId: certificateId }
            );
            return;
        }

        const state = await job.getState();

        if (state === 'failed' || state === 'completed' || (regenerate && state !== 'active')) {
            await job.remove();
            await certificateQueue.add(
                "generate-certificate",
                { certificateId, paramOverrides },
                { jobId: certificateId }
            );
            return;
        }

    }

    async getAll(organizationId: string, filters: {
        eventId?: string;
        status?: CertificateStatus;
        templateType?: CertificateTemplateType;
        contactName?: string;
        search?: string;
        dateFrom?: Date;
        dateTo?: Date;
        page?: number;
        limit?: number;
    }): Promise<{
        items: ReturnType<CertificateService['mapCert']>[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
    }> {
        const page = filters.page ?? 1;
        const limit = filters.limit ?? 25;

        const { items, total } = await this.certificateRepo.findAll({
            organizationId,
            ...filters,
            page,
            limit
        });

        return {
            items: items.map(cert => this.mapCert(cert)),
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        };
    }

    private mapCert = (cert: CertificateWithRelations) => {
        return {
            id: cert.id,
            submissionId: cert.submissionId,
            status: cert.status,
            templateType: cert.templateType,
            issuedAt: cert.issuedAt,
            event: cert.event
                ? { id: cert.event.id, title: cert.event.title }
                : null,
            contact: cert.contact
                ? { id: cert.contact.id, name: cert.contact.name, email: cert.contact.email }
                : null,
            fileUrl: cert.fileAsset?.url ?? null,
            fileName: cert.fileAsset?.name ?? null,
        };
    }

    async getByEventId(organizationId: string, eventId: string, page?: number, limit?: number) {
        const pageNum = page ?? 1;
        const limitNum = limit ?? 20;
        const { items, total } = await this.certificateRepo.findByEventId(organizationId, eventId, pageNum, limitNum);
        return {
            items: items.map(cert => this.mapCert(cert)),
            total,
            page: pageNum,
            limit: limitNum,
            totalPages: Math.ceil(total / limitNum),
        };
    }

    async findById(certificateId: string) {

        const certificate = await this.certificateRepo.findById(certificateId);

        if (!certificate) {
            throw new NotFoundError("Certificate not found");
        }

        const data = {
            valid: certificate.status === "GENERATED",
            status: certificate.status,
            issuedTo: certificate.contact?.name ?? null,
            email: certificate.contact?.email ?? null,
            event: certificate.event?.title ?? "Unknown Event",
            issuedAt: certificate.issuedAt,
        }

        return data;
    }

    private formatEventDate(event: { date?: Date | null; createdAt?: Date | null }): string {
        const rawDate = event.date ?? event.createdAt ?? new Date();
        return new Date(rawDate).toLocaleDateString("en-US", {
            year: "numeric",
            month: "long",
            day: "numeric",
        });
    }

    private buildEventTemplateParams(
        event: { title?: string | null; description?: string | null; date?: Date | null; createdAt?: Date | null; templateType: CertificateTemplateType },
        contactName?: string | null
    ): {
        resolved: Record<string, string>;
        missing: string[];
        templateType: CertificateTemplateType;
    } {
        const templateType = event.templateType;
        const requiredFields = this.TEMPLATE_REQUIRED_FIELDS[templateType] ?? [];
        const optionalFields = this.TEMPLATE_OPTIONAL_FIELDS[templateType] ?? [];

        const baseValues: Record<string, string> = {
            date: this.formatEventDate(event),
            eventTitle: event.title?.trim() ?? "",
            workshopTitle: event.title?.trim() ?? "",
            description: event.description?.trim() ?? "",
        };
        if (contactName !== undefined) {
            baseValues.name = contactName?.trim() ?? "";
        }

        const resolved: Record<string, string> = {};
        const missing: string[] = [];

        if (contactName !== undefined) {
            resolved.name = baseValues.name ?? "";
            if (!resolved.name) missing.push("name");
        }

        resolved.date = baseValues.date ?? "";
        if (!resolved.date) missing.push("date");

        for (const field of requiredFields) {
            const val = baseValues[field] ?? "";
            resolved[field] = val;
            if (!val.trim() && !missing.includes(field)) {
                missing.push(field);
            }
        }

        for (const field of optionalFields) {
            if (resolved[field] === undefined) {
                resolved[field] = baseValues[field] ?? "";
            }
        }

        return { resolved, missing, templateType };
    }

    private mergeNonEmptyParams(
        base: Record<string, string>,
        overrides?: Record<string, string>
    ): Record<string, string> {
        const merged: Record<string, string> = { ...base };
        if (!overrides) return merged;
        for (const [k, v] of Object.entries(overrides)) {
            if (typeof v === "string" && v.trim() !== "") {
                merged[k] = v.trim();
            } else if (v !== undefined && v !== null && String(v).trim() !== "") {
                merged[k] = String(v).trim();
            }
        }
        return merged;
    }

    private assertTemplateParamsComplete(
        templateType: CertificateTemplateType,
        params: Record<string, string>,
        fallbackContactName?: string | null
    ): void {
        const requiredFields = this.TEMPLATE_REQUIRED_FIELDS[templateType] ?? [];
        const missing: string[] = [];

        const nameVal = params.name?.trim() || fallbackContactName?.trim() || "";
        if (!nameVal) missing.push("name");

        if (!params.date?.trim()) missing.push("date");

        for (const field of requiredFields) {
            if (!params[field]?.trim()) {
                missing.push(field);
            }
        }

        if (missing.length > 0) {
            throw new BadRequestError(
                `Missing required certificate parameter(s) for ${templateType}: ${missing.join(", ")}`
            );
        }
    }

    async resolveCertificateParams(organizationId: string, submissionId: string): Promise<{
        resolved: Record<string, string>;
        missing: string[];
        templateType: CertificateTemplateType;
    }> {
        const submission = await this.submissionRepo.findSubmissionById(submissionId);
        if (!submission) {
            throw new NotFoundError("Submission not found");
        }

        if (submission.organizationId !== organizationId) {
            throw new ForbiddenError("Unauthorized");
        }

        const event = await this.eventService.findbyId(submission.eventId, organizationId);
        if (!event) {
            throw new NotFoundError("Event not found");
        }

        return this.buildEventTemplateParams(event, submission.contact?.name ?? "");
    }

    async resolveParamsForEvent(organizationId: string, eventId: string): Promise<{
        resolved: Record<string, string>;
        missing: string[];
        templateType: CertificateTemplateType;
    }> {
        const event = await this.eventService.findbyId(eventId, organizationId);
        if (!event) {
            throw new NotFoundError("Event not found");
        }

        return this.buildEventTemplateParams(event, undefined);
    }

    private readonly TEMPLATE_REQUIRED_FIELDS: Record<string, string[]> = {
        ACHIEVEMENT: ["achievementTitle"],
        APPOINTMENT: ["position", "startDate", "probation", "location"],
        COMPLETION: ["eventTitle"],
        INTERNSHIP: ["domain", "startDate", "endDate"],
        WORKSHOP: ["workshopTitle"],
    };

    private readonly TEMPLATE_OPTIONAL_FIELDS: Record<string, string[]> = {
        ACHIEVEMENT: ["description", "signatoryName"],
        APPOINTMENT: ["companyName", "salary"],
        COMPLETION: [],
        INTERNSHIP: ["companyName", "signatoryName", "signatoryTitle"],
        WORKSHOP: [],
    };

    async resolveParamsForTemplate(
        organizationId: string,
        contactId: string,
        templateType: string
    ): Promise<{ resolved: Record<string, string>; missing: string[] }> {
        const contact = await this.contactRepo.findById(organizationId, contactId);
        if (!contact) throw new NotFoundError("Contact not found");

        const today = new Date().toLocaleDateString("en-US", {
            year: "numeric", month: "long", day: "numeric",
        });

        // Auto-resolved from contact/system
        const resolved: Record<string, string> = {
            name: contact.name ?? "",
            date: today,
        };

        // Required fields the user must fill
        const requiredFields = this.TEMPLATE_REQUIRED_FIELDS[templateType] ?? [];
        const optionalFields = this.TEMPLATE_OPTIONAL_FIELDS[templateType] ?? [];

        // Add optional fields to resolved as empty (user can fill or leave blank)
        for (const field of optionalFields) {
            resolved[field] = "";
        }

        // Required fields go in resolved (empty) AND missing
        const missing: string[] = [];
        for (const field of requiredFields) {
            resolved[field] = "";
            missing.push(field);
        }

        return { resolved, missing };
    }

    async issueDirectCertificate(
        organizationId: string,
        contactId: string,
        templateType: CertificateTemplateType,
        paramOverrides: Record<string, string>
    ): Promise<{ id: string; status: string }> {
        const contact = await this.contactRepo.findById(organizationId, contactId);
        if (!contact) throw new NotFoundError("Contact not found");

        const today = new Date().toLocaleDateString("en-US", {
            year: "numeric", month: "long", day: "numeric",
        });
        const mergedParams = this.mergeNonEmptyParams(
            {
                name: contact.name?.trim() ?? "",
                date: today,
            },
            paramOverrides
        );
        this.assertTemplateParamsComplete(templateType, mergedParams, contact.name);

        const certificate = await this.certificateRepo.createDirect({
            organizationId,
            contactId,
            templateType,
            status: "QUEUED",
        });

        // Pass ALL params (resolved + user overrides merged by the caller)
        // Worker will use paramOverrides since there's no event to resolve from
        await certificateQueue.add(
            "generate-certificate",
            { certificateId: certificate.id, paramOverrides: mergedParams },
            { jobId: certificate.id }
        );

        return { id: certificate.id, status: "QUEUED" };
    }

}
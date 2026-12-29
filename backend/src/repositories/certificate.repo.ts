import { Certificate, CertificateStatus, CertificateTemplateType, Prisma } from "@prisma/client";
import { prisma } from "../config/db";
import { buildContactSearchWhere } from "../lib/contactSearch";

export type CertificateWithRelations = Certificate & {
    contact: {
        id: string;
        name: string | null;
        email: string | null;
        phone: string | null;
    } | null;
    event: {
        id: string;
        title: string;
        description: string | null;
        slug: string;
        date: Date | null;
        createdAt: Date;
    } | null;
    fileAsset: {
        id: string;
        url: string;
        name: string;
    } | null;
}


export interface ICertificateRepository {

    create(data: {
        organizationId?: string;
        submissionId: string;
        contactId?: string;
        eventId?: string;
        status: CertificateStatus;
        fileAssetId?: string;
        templateType: CertificateTemplateType;
    }): Promise<Certificate>;

    createDirect(data: {
        organizationId: string;
        contactId: string;
        templateType: CertificateTemplateType;
        status: CertificateStatus;
    }): Promise<Certificate>;


    findAll(filters: {
        organizationId: string;
        eventId?: string;
        status?: CertificateStatus;
        templateType?: CertificateTemplateType;
        contactName?: string;
        search?: string;
        dateFrom?: Date;
        dateTo?: Date;
        page?: number;
        limit?: number;
    }): Promise<{ items: CertificateWithRelations[]; total: number }>;

    findById(id: string): Promise<CertificateWithRelations | null>;

    findBySubmissionId(submissionId: string): Promise<Certificate | null>;

    findByEventId(organizationId: string, eventId: string, page?: number, limit?: number): Promise<{ items: CertificateWithRelations[], total: number }>;

    findByContactId(contactId: string, limit: number, cursor?: string): Promise<{ items: CertificateWithRelations[], total: number, nextCursor: string | null }>;

    updateStatus(
        id: string,
        status: CertificateStatus,
        fileAssetId?: string | null,
        templateType?: CertificateTemplateType
    ): Promise<Certificate>;
}

export class CertificateRepository implements ICertificateRepository {

    async create(data: { 
        organizationId?: string;
        submissionId: string; 
        contactId?: string; 
        eventId?: string; 
        status: CertificateStatus;
        fileAssetId?: string;
        templateType: CertificateTemplateType;
    }): Promise<Certificate> {
        return await prisma.certificate.create({ 
            data: {
                ...(data.organizationId && { organizationId: data.organizationId }),
                submissionId: data.submissionId,
                ...(data.contactId && { contactId: data.contactId }),
                ...(data.eventId && { eventId: data.eventId }),
                status: data.status,
                ...(data.fileAssetId && { fileAssetId: data.fileAssetId }),
                templateType: data.templateType,
            }
        });
    }

    async createDirect(data: {
        organizationId: string;
        contactId: string;
        templateType: CertificateTemplateType;
        status: CertificateStatus;
    }): Promise<Certificate> {
        return await prisma.certificate.create({ 
            data: {
                organizationId: data.organizationId,
                contactId: data.contactId,
                templateType: data.templateType,
                status: data.status,
            }
        });
    }


    async findAll(filters: {
        organizationId: string;
        eventId?: string;
        status?: CertificateStatus;
        templateType?: CertificateTemplateType;
        contactName?: string;
        search?: string;
        dateFrom?: Date;
        dateTo?: Date;
        page?: number;
        limit?: number;
    }): Promise<{ items: CertificateWithRelations[]; total: number }> {
        const page  = filters.page  ?? 1;
        const limit = filters.limit ?? 25;
        const skip  = (page - 1) * limit;
        const contactSearchWhere = buildContactSearchWhere(filters.search ?? filters.contactName);

        const where: Prisma.CertificateWhereInput = {
            organizationId: filters.organizationId,
            isDeleted: false,
            ...(filters.eventId      && { eventId:      filters.eventId }),
            ...(filters.status       && { status:       filters.status }),
            ...(filters.templateType && { templateType: filters.templateType }),
            ...(contactSearchWhere   && { contact:      contactSearchWhere }),
            ...((filters.dateFrom || filters.dateTo) && {
                issuedAt: {
                    ...(filters.dateFrom && { gte: filters.dateFrom }),
                    ...(filters.dateTo   && { lte: filters.dateTo }),
                },
            }),
        };

        const [items, total] = await Promise.all([
            prisma.certificate.findMany({
                where,
                include: this.certInclude,
                orderBy: { issuedAt: "desc" },
                skip,
                take: limit,
            }),
            prisma.certificate.count({ where }),
        ]);

        return { items, total };
    }

    private readonly certInclude = {
        contact: {
            select: { id: true, name: true, email: true, phone: true },
        },
        event: {
            select: { id: true, title: true, description: true, slug: true, date: true, createdAt: true },
        },
        fileAsset: {
            select: { id: true, url: true, name: true },
        },
    } as const;

    async findById(id: string): Promise<CertificateWithRelations | null> {
        return await prisma.certificate.findUnique({
            where: { id },
            include: this.certInclude,
        });
    }

    async findByEventId(organizationId: string,eventId: string, page?: number, limit?: number): Promise<{ items: CertificateWithRelations[], total: number }> {
        const pageNum = page ?? 1;
        const limitNum = limit ?? 20;
        const skip = (pageNum - 1) * limitNum;

        const [items, total] = await Promise.all([
            prisma.certificate.findMany({
                where: { 
                    eventId, organizationId, isDeleted: false 
                },
                include: this.certInclude,
                orderBy: { issuedAt: 'desc' },
                skip,
                take: limitNum,
            }),
            prisma.certificate.count({ where: { eventId, organizationId, isDeleted: false } }),
        ]);

        return { items, total };
    }

    async findBySubmissionId(submissionId: string): Promise<Certificate | null> {
        return await prisma.certificate.findUnique({
            where: { submissionId }
        });
    }   

    async updateStatus(
        id: string,
        status: CertificateStatus,
        fileAssetId?: string | null,
        templateType?: CertificateTemplateType
    ): Promise<Certificate> {
        return await prisma.certificate.update({
            where: { id },
           data: {
            status,
            ...(fileAssetId !== undefined && { fileAssetId }),
            ...(templateType && { templateType }),
            ...(status === "GENERATED" && { issuedAt: new Date() })
           }
        })
    }
    
    async findByContactId(contactId: string, limit: number, cursor?: string): Promise<{ items: CertificateWithRelations[], total: number, nextCursor: string | null }> {
        const items = await prisma.certificate.findMany({
            where: { contactId, isDeleted: false },
            include: this.certInclude,
            orderBy: { issuedAt: 'desc' },
            take: limit + 1,
            ...(cursor && { cursor: { id: cursor }, skip: 1 })
        });

        const total = await prisma.certificate.count({
            where: { contactId, isDeleted: false }
        });

        let nextCursor: string | null = null;
        if (items.length > limit) {
            const nextItem = items.pop();
            nextCursor = nextItem!.id;
        }

        return { items, total, nextCursor };

    }
}
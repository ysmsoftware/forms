import {
    FormSubmission,
    SubmissionAnswer,
    Visitor,
    VisitSession,
    Contact,
    SubmissionStatus,
    Payment,
} from "@prisma/client";
import { prisma } from "../config/db";
import { ContactEventSource } from "@prisma/client";

export type SubmissionWithAnswers = FormSubmission & {
    answers: Array<SubmissionAnswer & {
        field?: {
            order: number;
            step?: {
                stepNumber: number;
                title: string;
            } | null;
        } | null;
    }>;
    contact: Contact | null;
    payment?: {
        id: string;
        status: string;
        amount: number;
        currency: string;
        razorpayPaymentId: string | null;
        paidAt: Date | null;
        webhookConfirmed: boolean;
        attempts: number;
    } | null;
};

export type SubmissionListItem = FormSubmission & {
    contact: Pick<Contact, "id" | "name" | "email" | "phone"> | null;
    payment: {
        id: string;
        status: string;
        amount: number;
    } | null;
};

/** Lightweight type used only by the CSV export worker. */
export type SubmissionForExport = {
    id: string;
    submittedAt: Date;
    status: string;
    contact: Pick<Contact, "name" | "email" | "phone"> | null;
    payment: { status: string; amount: number } | null;
    answers: {
        fieldKey: string;
        fieldLabel: string;
        fieldType: string;
        valueText: string | null;
        valueNumber: number | null;
        valueBoolean: boolean | null;
        valueDate: Date | null;
        valueJson: any | null;
        fileUrl: string | null;
    }[];
};


export interface ISubmissionRepository {

    // visitor & session
    upsertVisitor(data: {
        uuid: string;
        ipAddress?: string;
        userAgent?: string;
    }): Promise<Visitor>;

    createVisitSession(data: {
        visitorId: string;
        eventId: string;
        status: SubmissionStatus;
    }): Promise<VisitSession>;

    updateSessionStatus(
        id: string,
        status: SubmissionStatus
    ): Promise<VisitSession>;

    createFullSubmission(data: {
        organizationId: string;
        formId: string;
        eventId: string;
        visitorId: string;
        contactId?: string;
        status: SubmissionStatus;
        answers: {
            fieldId: string;
            fieldKey: string;
            valueText?: string;
            valueNumber?: number;
            valueBoolean?: boolean;
            valueDate?: Date;
            valueJson?: any;
            fileUrl?: string;
        }[];
    }): Promise<SubmissionWithAnswers>;

    // Admin Reads

    findSubmissionById(id: string): Promise<SubmissionWithAnswers | null>;
    findSubmissionsByEvent(
        eventId: string,
        options?: {
            status?: SubmissionStatus;
            limit?: number;
            offset?: number;
            fromDate?: Date;
            toDate?: Date;
            search?: string;
            paymentStatus?: string;
            sortOrder?: "asc" | "desc";
            sortBy?: string;
        }
    ): Promise<{ items: SubmissionListItem[], totalCount: number }>;

    findSubmissionsWithAnswersByEvent(
        eventId: string,
        options?: { status?: SubmissionStatus; limit?: number; offset?: number }
    ): Promise<SubmissionForExport[]>;

    attachFilesToContact(params: {
        fileIds: string[];
        contactId: string;
    }): Promise<void>;

    /**
     * Finds an active (non-deleted) submission for a contact+event pair,
     * including its associated payment record.
     */
    findActiveSubmissionByContact(
        contactId: string,
        eventId: string
    ): Promise<(FormSubmission & { payment: Payment | null }) | null>;

    /**
     * Transactionally replaces all answers on an existing submission and
     * resets submittedAt. Used when overriding a stale or abandoned submission.
     */
    replaceSubmissionAnswers(
        submissionId: string,
        answers: {
            fieldId: string;
            fieldKey: string;
            valueText?: string;
            valueNumber?: number;
            valueBoolean?: boolean;
            valueDate?: Date;
            valueJson?: any;
            fileUrl?: string;
        }[]
    ): Promise<FormSubmission>;

}

export class SubmissionsRepository implements ISubmissionRepository {

    // visitor & session
    async upsertVisitor(data: { uuid: string; ipAddress?: string; userAgent?: string; }): Promise<Visitor> {

        return prisma.visitor.upsert({
            where: { uuid: data.uuid },
            create: {
                uuid: data.uuid,
                ipAddress: data.ipAddress ?? null,
                userAgent: data.userAgent ?? null
            },
            update: {
                ipAddress: data.ipAddress ?? null,
                userAgent: data.userAgent ?? null,
                lastSeenAt: new Date()
            }
        });
    }

    async createVisitSession(data: { visitorId: string; eventId: string; status: SubmissionStatus }): Promise<VisitSession> {
        const order: Record<SubmissionStatus, number> = {
            VISITED: 1,
            STARTED: 2,
            SUBMITTED: 3,
        };

        // Atomic upsert — avoids race condition on duplicate rapid calls
        const session = await prisma.visitSession.upsert({
            where: {
                visitorId_eventId: {
                    visitorId: data.visitorId,
                    eventId: data.eventId,
                },
            },
            create: data,
            update: {},  // will be conditionally upgraded below
        });

        // Upgrade status only if the new status is higher
        if (order[data.status] > order[session.status]) {
            return prisma.visitSession.update({
                where: { id: session.id },
                data: { status: data.status },
            });
        }

        return session;
    }



    async updateSessionStatus(id: string, status: SubmissionStatus): Promise<VisitSession> {
        return prisma.visitSession.update({
            where: { id: id },
            data: {
                status: status
            }
        });
    }

    async createFullSubmission(data: { organizationId: string; formId: string; eventId: string; visitorId: string; contactId?: string; status: SubmissionStatus; answers: { fieldId: string; fieldKey: string; valueText?: string; valueNumber?: number; valueBoolean?: boolean; valueDate?: Date; valueJson?: any; fileUrl?: string; }[]; }): Promise<SubmissionWithAnswers> {

        return prisma.$transaction(async (tx) => {

            const submission = await tx.formSubmission.create({
                data: {
                    organizationId: data.organizationId,
                    formId: data.formId,
                    eventId: data.eventId,
                    visitorId: data.visitorId,
                    contactId: data.contactId ?? null,
                    status: data.status,
                },
            });

            await tx.submissionAnswer.createMany({
                data: data.answers.map((a) => ({
                    submissionId: submission.id,
                    fieldId: a.fieldId,
                    fieldKey: a.fieldKey,
                    valueText: a.valueText ?? null,
                    valueNumber: a.valueNumber ?? null,
                    valueBoolean: a.valueBoolean ?? null,
                    valueDate: a.valueDate ?? null,
                    valueJson: a.valueJson ?? null,
                    fileUrl: a.fileUrl ?? null,
                })),
            });

            // Upsert the Contact ↔ Event mapping so the Contacts tab
            // can later resolve which events a contact belongs to.
            if (data.contactId) {
                await tx.contactEvent.upsert({
                    where: {
                        contactId_eventId: {
                            contactId: data.contactId,
                            eventId: data.eventId,
                        },
                    },
                    create: {
                        contactId: data.contactId,
                        eventId: data.eventId,
                        source: ContactEventSource.FORM_SUBMISSION,
                    },
                    update: {}, // already mapped — nothing to change
                });
            }

            await tx.visitSession.updateMany({
                where: {
                    visitorId: data.visitorId,
                    eventId: data.eventId,
                },
                data: { status: "SUBMITTED" }
            })

            const fullSubmission = await tx.formSubmission.findUnique({
                where: { id: submission.id },
                include: { answers: true },
            });

            return fullSubmission as SubmissionWithAnswers;

        })
    }


    // admin reads

    async findSubmissionById(id: string): Promise<SubmissionWithAnswers | null> {
        return prisma.formSubmission.findFirst({
            where: { id: id },
            include: {
                answers: {
                    orderBy: [
                        { field: { step: { stepNumber: "asc" as const } } },
                        { field: { order: "asc" as const } },
                    ],
                    include: {
                        field: {
                            select: {
                                order: true,
                                step: {
                                    select: {
                                        stepNumber: true,
                                        title: true,
                                    }
                                }
                            }
                        }
                    }
                },
                contact: true,
                payment: {
                    select: {
                        id: true,
                        status: true,
                        amount: true,
                        currency: true,
                        razorpayPaymentId: true,
                        paidAt: true,
                        webhookConfirmed: true,
                        attempts: true,
                    }
                },
            }
        }) as Promise<SubmissionWithAnswers | null>
    };

    async findSubmissionsByEvent(
        eventId: string,
        options?: {
            status?: SubmissionStatus;
            limit?: number;
            offset?: number;
            fromDate?: Date;
            toDate?: Date;
            search?: string;
            paymentStatus?: string;
            sortOrder?: "asc" | "desc";
            sortBy?: string;
        }
    ): Promise<{ items: SubmissionListItem[], totalCount: number }> {
        const where: any = {
            eventId,
            isDeleted: false,
            ...(options?.status && { status: options.status }),
            ...(options?.fromDate || options?.toDate
                ? {
                    submittedAt: {
                        ...(options.fromDate && { gte: options.fromDate }),
                        ...(options.toDate && { lte: options.toDate }),
                    }
                } : {}
            ),
            // Search across contact name / email / phone
            ...(options?.search && {
                contact: {
                    OR: [
                        { name: { contains: options.search, mode: "insensitive" } },
                        { email: { contains: options.search, mode: "insensitive" } },
                        { phone: { contains: options.search, mode: "insensitive" } },
                    ],
                },
            }),
            // Filter by payment status
            ...(options?.paymentStatus && {
                payment: { status: options.paymentStatus },
            }),
        };

        let orderBy: any = { submittedAt: options?.sortOrder ?? "desc" };
        if (options?.sortBy) {
            const order = options.sortOrder ?? "desc";
            if (options.sortBy === "name") {
                orderBy = { contact: { name: order } };
            } else if (options.sortBy === "email") {
                orderBy = { contact: { email: order } };
            } else if (options.sortBy === "phone") {
                orderBy = { contact: { phone: order } };
            } else if (options.sortBy === "status") {
                orderBy = { status: order };
            } else if (options.sortBy === "paymentStatus") {
                orderBy = { payment: { status: order } };
            } else if (options.sortBy === "submittedAt") {
                orderBy = { submittedAt: order };
            }
        }

        const [items, totalCount] = await Promise.all([
            prisma.formSubmission.findMany({
                where,
                orderBy,
                ...(options?.limit !== undefined && { take: options.limit }),
                ...(options?.offset !== undefined && { skip: options.offset }),
                select: {
                    id: true,
                    eventId: true,
                    formId: true,
                    visitorId: true,
                    contactId: true,
                    status: true,
                    submittedAt: true,
                    isDeleted: true,

                    contact: {
                        select: {
                            id: true,
                            name: true,
                            email: true,
                            phone: true,
                        }
                    },
                    payment: {
                        select: {
                            id: true,
                            status: true,
                            amount: true,
                        }
                    },
                }
            }),
            prisma.formSubmission.count({ where })
        ]);

        return { items: items as SubmissionListItem[], totalCount };
    }

    async findActiveSubmissionByContact(
        contactId: string,
        eventId: string
    ): Promise<(FormSubmission & { payment: Payment | null }) | null> {
        return prisma.formSubmission.findFirst({
            where: {
                contactId,
                eventId,
                isDeleted: false,
            },
            include: { payment: true },
            orderBy: { submittedAt: "desc" },
        }) as Promise<(FormSubmission & { payment: Payment | null }) | null>;
    }

    async replaceSubmissionAnswers(
        submissionId: string,
        answers: {
            fieldId: string;
            fieldKey: string;
            valueText?: string;
            valueNumber?: number;
            valueBoolean?: boolean;
            valueDate?: Date;
            valueJson?: any;
            fileUrl?: string;
        }[]
    ): Promise<FormSubmission> {
        return prisma.$transaction(async (tx) => {
            // Remove old answers
            await tx.submissionAnswer.deleteMany({
                where: { submissionId },
            });

            // Insert fresh answers
            await tx.submissionAnswer.createMany({
                data: answers.map((a) => ({
                    submissionId,
                    fieldId: a.fieldId,
                    fieldKey: a.fieldKey,
                    valueText: a.valueText ?? null,
                    valueNumber: a.valueNumber ?? null,
                    valueBoolean: a.valueBoolean ?? null,
                    valueDate: a.valueDate ?? null,
                    valueJson: a.valueJson ?? null,
                    fileUrl: a.fileUrl ?? null,
                })),
            });

            // Reset submittedAt and ensure status is SUBMITTED
            return tx.formSubmission.update({
                where: { id: submissionId },
                data: {
                    status: "SUBMITTED",
                    submittedAt: new Date(),
                },
            });
        });
    }

    async findSubmissionsWithAnswersByEvent(
        eventId: string,
        options?: { status?: SubmissionStatus; limit?: number; offset?: number }
    ): Promise<SubmissionForExport[]> {
        const where = {
            eventId,
            isDeleted: false,
            ...(options?.status && { status: options.status }),
        };

        const rows = await prisma.formSubmission.findMany({
            where,
            orderBy: { submittedAt: "asc" },
            ...(options?.limit && { take: options.limit }),
            ...(options?.offset && { skip: options.offset }),
            select: {
                id: true,
                submittedAt: true,
                status: true,
                contact: {
                    select: { name: true, email: true, phone: true },
                },
                payment: {
                    select: { status: true, amount: true },
                },
                answers: {
                    orderBy: [
                        { field: { step: { stepNumber: "asc" as const } } },
                        { field: { order: "asc" as const } },
                    ],
                    select: {
                        fieldKey: true,
                        valueText: true,
                        valueNumber: true,
                        valueBoolean: true,
                        valueDate: true,
                        valueJson: true,
                        fileUrl: true,
                        field: {
                            select: {
                                label: true,
                                type: true,
                            },
                        },
                    },
                },
            },
        });

        return rows.map((row) => ({
            id: row.id,
            submittedAt: row.submittedAt,
            status: row.status,
            contact: row.contact,
            payment: row.payment,
            answers: row.answers.map((a) => ({
                fieldKey: a.fieldKey,
                fieldLabel: a.field?.label ?? a.fieldKey,
                fieldType: a.field?.type ?? "TEXT",
                valueText: a.valueText,
                valueNumber: a.valueNumber,
                valueBoolean: a.valueBoolean,
                valueDate: a.valueDate,
                valueJson: a.valueJson,
                fileUrl: a.fileUrl,
            })),
        })) as SubmissionForExport[];
    }

    async attachFilesToContact(params: {
        fileIds: string[];
        contactId: string;
    }) {
        await prisma.fileAsset.updateMany({
            where: {
                id: { in: params.fileIds },
                contactId: null,
            },
            data: { contactId: params.contactId },
        });
    }

}
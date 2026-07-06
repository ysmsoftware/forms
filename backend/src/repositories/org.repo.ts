import { OrgRole } from "@prisma/client";
import { prisma } from "../config/db";

export interface OrgMemberRow {
    id: string;
    userId: string;
    role: OrgRole;
    joinedAt: Date;
    user: {
        id: string;
        name: string;
        email: string;
    };
}

export interface IOrgRepository {
    getOrgById(orgId: string): Promise<{ id: string; name: string; slug: string } | null>;
    getMembers(orgId: string): Promise<OrgMemberRow[]>;
    getMemberRole(orgId: string, userId: string): Promise<OrgRole | null>;
    removeMember(orgId: string, userId: string): Promise<void>;
    updateMemberRole(orgId: string, userId: string, role: OrgRole): Promise<OrgMemberRow>;
    findMemberByEmail(orgId: string, email: string): Promise<OrgMemberRow | null>;
    findUserByEmail(email: string): Promise<{ id: string; email: string; name: string } | null>;
    createMembership(orgId: string, userId: string, role: OrgRole): Promise<OrgMemberRow>;
}

export class OrgRepository implements IOrgRepository {

    async getOrgById(orgId: string) {
        return prisma.organization.findUnique({
            where: { id: orgId },
            select: { id: true, name: true, slug: true },
        });
    }

    async getMembers(orgId: string): Promise<OrgMemberRow[]> {
        const members = await prisma.organizationMember.findMany({
            where: { organizationId: orgId, isActive: true },
            include: {
                user: {
                    select: { id: true, name: true, email: true },
                },
            },
            orderBy: { joinedAt: "asc" },
        });

        return members.map((m) => ({
            id: m.id,
            userId: m.userId,
            role: m.role,
            joinedAt: m.joinedAt,
            user: m.user,
        }));
    }

    async getMemberRole(orgId: string, userId: string): Promise<OrgRole | null> {
        const member = await prisma.organizationMember.findFirst({
            where: { organizationId: orgId, userId, isActive: true },
            select: { role: true },
        });
        return member?.role ?? null;
    }

    async removeMember(orgId: string, userId: string): Promise<void> {
        await prisma.organizationMember.updateMany({
            where: { organizationId: orgId, userId },
            data: { isActive: false },
        });
    }

    async updateMemberRole(orgId: string, userId: string, role: OrgRole): Promise<OrgMemberRow> {
        const updated = await prisma.organizationMember.update({
            where: {
                organizationId_userId: { organizationId: orgId, userId },
            },
            data: { role },
            include: {
                user: { select: { id: true, name: true, email: true } },
            },
        });

        return {
            id: updated.id,
            userId: updated.userId,
            role: updated.role,
            joinedAt: updated.joinedAt,
            user: updated.user,
        };
    }

    async findMemberByEmail(orgId: string, email: string): Promise<OrgMemberRow | null> {
        const member = await prisma.organizationMember.findFirst({
            where: {
                organizationId: orgId,
                isActive: true,
                user: { email },
            },
            include: {
                user: { select: { id: true, name: true, email: true } },
            },
        });

        if (!member) return null;

        return {
            id: member.id,
            userId: member.userId,
            role: member.role,
            joinedAt: member.joinedAt,
            user: member.user,
        };
    }

    async findUserByEmail(email: string) {
        return prisma.user.findUnique({
            where: { email },
            select: { id: true, email: true, name: true },
        });
    }

    async createMembership(orgId: string, userId: string, role: OrgRole): Promise<OrgMemberRow> {
        // Upsert in case a soft-deleted record exists
        const member = await prisma.organizationMember.upsert({
            where: {
                organizationId_userId: { organizationId: orgId, userId },
            },
            update: { isActive: true, role },
            create: { organizationId: orgId, userId, role },
            include: {
                user: { select: { id: true, name: true, email: true } },
            },
        });

        return {
            id: member.id,
            userId: member.userId,
            role: member.role,
            joinedAt: member.joinedAt,
            user: member.user,
        };
    }
}

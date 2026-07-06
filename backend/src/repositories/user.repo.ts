import { User, Role, OrgRole } from "@prisma/client";
import { prisma, } from "../config/db";
import logger from "../config/logger";

export interface IUserRepository {

    createUserWithOrg(data: {
        name: string;
        email: string;
        passwordHash: string;
    }): Promise<{ user: User; organizationId: string }>;


    createUser(data: {
        organizationId: string,
        name: string,
        email: string;
        passwordHash: string;
        role?: Role
    }): Promise<User>;


    createUserWithInvite(data: {
        name: string;
        email: string;
        passwordHash: string;
        orgId: string;
        role: "ADMIN" | "MEMBER";
    }): Promise<User>;

    /** Pass organizationId to check membership in a specific org; omit to get the earliest-joined active membership. */
    findOrgMembership(userId: string, organizationId?: string): Promise<{ organizationId: string } | null>;
    findOrgMemberships(userId: string): Promise<Array<{
        organizationId: string;
        role: OrgRole;
        organization: { id: string; name: string; slug: string };
    }>>;
    findByEmail(email: string): Promise<User | null>;
    findById(id: string): Promise<User | null>;

    updatePassword(userId: string,passwordHash:string): Promise<void>;
}

export class UserRepository implements IUserRepository {

    async createUserWithInvite(data: {
        name: string;
        email: string;
        passwordHash: string;
        orgId: string;
        role: "ADMIN" | "MEMBER";
    }): Promise<User> {
        return prisma.$transaction(async (tx) => {
            const user = await tx.user.create({
                data: {
                    name: data.name,
                    email: data.email,
                    passwordHash: data.passwordHash
                },
            });

            await tx.organizationMember.upsert({
                where: {
                    organizationId_userId: { organizationId: data.orgId, userId: user.id },
                },
                update: { isActive: true, role: data.role },
                create: { organizationId: data.orgId, userId: user.id, role: data.role },
            });

            return user;
        });
    }

    async createUserWithOrg(data: {
        name: string;
        email: string;
        passwordHash: string;
    }): Promise<{ user: User; organizationId: string }> {

        return prisma.$transaction(async (tx) => {

            const user = await tx.user.create({
                data: {
                    name: data.name,
                    email: data.email,
                    passwordHash: data.passwordHash
                },
            });

            const baseSlug = data.name
                .toLowerCase()
                .trim()
                .replace(/[^a-z0-9-]+/g, '-')
                .replace(/^-|-$/g, '');

            const slug = `${baseSlug}-${Math.random().toString(36).slice(2, 7)}`;

            const org = await tx.organization.create({
                data: {
                    name: `${data.name}'s Organization`,
                    slug,
                },
            });

            await tx.organizationMember.create({
                data: {
                    userId: user.id,
                    organizationId: org.id,
                    role: 'OWNER',
                },
            });


            return { user, organizationId: org.id }

        })
    }

    async createUser(data: {
        organizationId: string, name: string; email: string; passwordHash: string; role?: Role;
    }): Promise<User> {

        return prisma.user.create({ data, })
    }

    async findOrgMembership(userId: string, organizationId?: string): Promise<{ organizationId: string } | null> {
        const member = await prisma.organizationMember.findFirst({
            where: { userId, isActive: true, ...(organizationId ? { organizationId } : {}) },
            orderBy: { joinedAt: "asc" },
            select: { organizationId: true }
        })
        return member ?? null;
    }

    async findOrgMemberships(userId: string) {
        return prisma.organizationMember.findMany({
            where: { userId, isActive: true },
            select: {
                organizationId: true,
                role: true,
                organization: { select: { id: true, name: true, slug: true } },
            },
            orderBy: { joinedAt: "asc" },
        });
    }


    async findByEmail(email: string): Promise<User | null> {
        logger.info(`[Repo] Signup request received for email: ${email}`);
        return prisma.user.findUnique({
            where: { email },
        });
    }

    async findById(id: string): Promise<User | null> {
        return prisma.user.findUnique({
            where: { id },
        });
    }

    async updatePassword(userId: string, passwordHash: string): Promise<void> {
        await prisma.user.update({
            where: { id: userId },
            data: { passwordHash }
        })
    }
}

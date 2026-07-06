import { Request, Response, NextFunction } from "express";
import { OrgRole } from "@prisma/client";
import { prisma } from "../config/db";
import { ForbiddenError } from "../errors/http-errors";

/**
 * Must run after authenticatedOrgMiddleware. Re-checks the caller's role
 * against the database on every request (rather than trusting the JWT,
 * which never carries a role) so a demotion/removal takes effect immediately.
 */
export const requireOrgRole = (...allowedRoles: OrgRole[]) => {
    return async (req: Request, res: Response, next: NextFunction) => {
        try {
            const { id: userId, organizationId } = req.user!;
            const member = await prisma.organizationMember.findFirst({
                where: { organizationId, userId, isActive: true },
                select: { role: true },
            });

            if (!member || !allowedRoles.includes(member.role)) {
                throw new ForbiddenError("You don't have permission to perform this action");
            }

            next();
        } catch (error) {
            next(error);
        }
    };
};

import crypto from "crypto";
import { OrgRole } from "@prisma/client";
import { redis } from "../config/redis";
import { OrgRepository } from "../repositories/org.repo";
import { IUserRepository } from "../repositories/user.repo";
import { AuthService } from "./auth.service";
import {
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
} from "../errors/http-errors";
import { sendInviteEmail } from "../providers/email.provider";
import logger from "../config/logger";

// ── Invite data stored in Redis ───────────────────────────────────────────────
export interface InvitePayload {
    orgId: string;
    orgName: string;
    email: string;
    role: "ADMIN" | "MEMBER";
    invitedById: string;
    invitedByName: string;
    expiresAt: string; // ISO
}

const INVITE_TTL_SECONDS = 48 * 60 * 60; // 48 hours

const inviteKey    = (token: string)  => `invite:${token}`;
const orgInviteSet = (orgId: string)  => `org:invites:${orgId}`;

/** Readable role for emails */
function roleLabel(role: "ADMIN" | "MEMBER") {
    return role === "ADMIN" ? "Admin" : "Member";
}

/** Permission check helpers */
function canManageMembers(callerRole: OrgRole): boolean {
    return callerRole === "OWNER" || callerRole === "ADMIN";
}

function canRemoveMember(callerRole: OrgRole, targetRole: OrgRole): boolean {
    if (callerRole === "OWNER") return true;
    if (callerRole === "ADMIN" && targetRole === "MEMBER") return true;
    return false;
}

function canChangeRole(callerRole: OrgRole, targetRole: OrgRole): boolean {
    if (callerRole === "OWNER") return targetRole !== "OWNER"; // OWNER can change anyone except transferring ownership
    return false; // ADMIN cannot change roles
}

export class OrgService {
    constructor(
        private orgRepo: OrgRepository,
        private userRepo: IUserRepository,
        private authService: AuthService
    ) {}

    // ── Members ───────────────────────────────────────────────────────────────

    async getMembers(orgId: string, requestorId: string) {
        const callerRole = await this.orgRepo.getMemberRole(orgId, requestorId);
        if (!callerRole) throw new ForbiddenError("You are not a member of this organization");

        const members = await this.orgRepo.getMembers(orgId);
        return members.map((m) => ({
            id: m.id,
            userId: m.userId,
            name: m.user.name,
            email: m.user.email,
            role: m.role,
            joinedAt: m.joinedAt.toISOString(),
        }));
    }

    async removeMember(orgId: string, requestorId: string, targetUserId: string) {
        if (requestorId === targetUserId) {
            throw new BadRequestError("You cannot remove yourself");
        }

        const callerRole = await this.orgRepo.getMemberRole(orgId, requestorId);
        if (!callerRole) throw new ForbiddenError("You are not a member of this organization");

        const targetRole = await this.orgRepo.getMemberRole(orgId, targetUserId);
        if (!targetRole) throw new NotFoundError("Member not found");

        if (!canRemoveMember(callerRole, targetRole)) {
            throw new ForbiddenError("Insufficient permissions to remove this member");
        }

        await this.orgRepo.removeMember(orgId, targetUserId);
        logger.info(`[org] Member ${targetUserId} removed from org ${orgId} by ${requestorId}`);
    }

    async updateMemberRole(
        orgId: string,
        requestorId: string,
        targetUserId: string,
        role: "ADMIN" | "MEMBER"
    ) {
        if (requestorId === targetUserId) {
            throw new BadRequestError("You cannot change your own role");
        }

        const callerRole = await this.orgRepo.getMemberRole(orgId, requestorId);
        if (!callerRole) throw new ForbiddenError("You are not a member of this organization");

        const targetRole = await this.orgRepo.getMemberRole(orgId, targetUserId);
        if (!targetRole) throw new NotFoundError("Member not found");

        if (!canChangeRole(callerRole, targetRole)) {
            throw new ForbiddenError("Only owners can change member roles");
        }

        const updated = await this.orgRepo.updateMemberRole(orgId, targetUserId, role);
        return {
            id: updated.id,
            userId: updated.userId,
            name: updated.user.name,
            email: updated.user.email,
            role: updated.role,
            joinedAt: updated.joinedAt.toISOString(),
        };
    }

    // ── Invites ───────────────────────────────────────────────────────────────

    async createInvite(
        orgId: string,
        requestorId: string,
        email: string,
        role: "ADMIN" | "MEMBER"
    ) {
        const callerRole = await this.orgRepo.getMemberRole(orgId, requestorId);
        if (!callerRole) throw new ForbiddenError("You are not a member of this organization");
        if (!canManageMembers(callerRole)) throw new ForbiddenError("Only owners and admins can invite members");

        const org = await this.orgRepo.getOrgById(orgId);
        if (!org) throw new NotFoundError("Organization not found");

        // Check if already a member
        const existingMember = await this.orgRepo.findMemberByEmail(orgId, email);
        if (existingMember) throw new ConflictError("This person is already a member of your organization");

        // Check if there's already a pending invite for this email in this org
        const existingTokens = await redis.smembers(orgInviteSet(orgId));
        for (const tok of existingTokens) {
            const raw = await redis.get(inviteKey(tok));
            if (!raw) {
                // Stale token in set, clean up
                await redis.srem(orgInviteSet(orgId), tok);
                continue;
            }
            const payload: InvitePayload = JSON.parse(raw);
            if (payload.email.toLowerCase() === email.toLowerCase()) {
                throw new ConflictError("A pending invite already exists for this email");
            }
        }

        return this.issueInvite(orgId, org.name, email, role, requestorId);
    }

    async listInvites(orgId: string, requestorId: string) {
        const callerRole = await this.orgRepo.getMemberRole(orgId, requestorId);
        if (!callerRole) throw new ForbiddenError("You are not a member of this organization");
        if (!canManageMembers(callerRole)) throw new ForbiddenError("Only owners and admins can view invites");

        const tokens = await redis.smembers(orgInviteSet(orgId));
        const invites: Array<{
            token: string;
            email: string;
            role: string;
            expiresAt: string;
            invitedByName: string;
        }> = [];

        for (const token of tokens) {
            const raw = await redis.get(inviteKey(token));
            if (!raw) {
                // Token expired — remove from set
                await redis.srem(orgInviteSet(orgId), token);
                continue;
            }
            const payload: InvitePayload = JSON.parse(raw);
            invites.push({
                token,
                email: payload.email,
                role: payload.role,
                expiresAt: payload.expiresAt,
                invitedByName: payload.invitedByName,
            });
        }

        return invites;
    }

    async getInviteByToken(token: string) {
        const raw = await redis.get(inviteKey(token));
        if (!raw) throw new NotFoundError("Invite not found or has expired");

        const payload: InvitePayload = JSON.parse(raw);
        const existingUser = await this.userRepo.findByEmail(payload.email);

        return {
            orgId: payload.orgId,
            orgName: payload.orgName,
            role: payload.role,
            email: payload.email,
            invitedByName: payload.invitedByName,
            expiresAt: payload.expiresAt,
            userExists: !!existingUser,
        };
    }

    async acceptInvite(token: string, userId: string) {
        const raw = await redis.get(inviteKey(token));
        if (!raw) throw new NotFoundError("Invite not found or has expired");

        const payload: InvitePayload = JSON.parse(raw);

        const user = await this.userRepo.findById(userId);
        if (!user) throw new NotFoundError("User not found");
        if (user.email.toLowerCase() !== payload.email.toLowerCase()) {
            throw new ForbiddenError(
                "This invitation was sent to a different email address. Please log in with that account to accept it."
            );
        }

        // Check if user is already a member
        const existingRole = await this.orgRepo.getMemberRole(payload.orgId, userId);
        if (!existingRole) {
            await this.orgRepo.createMembership(payload.orgId, userId, payload.role as OrgRole);
            logger.info(`[org] User ${userId} accepted invite to org ${payload.orgId} as ${payload.role}`);
        }
        await this.consumeInvite(token, payload.orgId);

        // Switch the caller's active session to the newly joined org — otherwise
        // their existing access token keeps pointing at their previous org and
        // the dashboard silently shows that org's (possibly empty) data instead.
        const { accessToken, refreshToken } = await this.authService.issueSessionTokens(userId, payload.orgId);

        return { orgId: payload.orgId, orgName: payload.orgName, accessToken, refreshToken };
    }

    async revokeInvite(orgId: string, requestorId: string, token: string) {
        const callerRole = await this.orgRepo.getMemberRole(orgId, requestorId);
        if (!callerRole) throw new ForbiddenError("You are not a member of this organization");
        if (!canManageMembers(callerRole)) throw new ForbiddenError("Only owners and admins can revoke invites");

        // Verify the invite belongs to this org
        const raw = await redis.get(inviteKey(token));
        if (raw) {
            const payload: InvitePayload = JSON.parse(raw);
            if (payload.orgId !== orgId) throw new ForbiddenError("Invite does not belong to this organization");
        }

        await this.consumeInvite(token, orgId);
        logger.info(`[org] Invite ${token} revoked for org ${orgId} by ${requestorId}`);
    }

    async resendInvite(orgId: string, requestorId: string, token: string) {
        const callerRole = await this.orgRepo.getMemberRole(orgId, requestorId);
        if (!callerRole) throw new ForbiddenError("You are not a member of this organization");
        if (!canManageMembers(callerRole)) throw new ForbiddenError("Only owners and admins can resend invites");

        const raw = await redis.get(inviteKey(token));
        if (!raw) throw new NotFoundError("Invite not found or has already expired");

        const old: InvitePayload = JSON.parse(raw);
        if (old.orgId !== orgId) throw new ForbiddenError("Invite does not belong to this organization");

        // Issue the replacement BEFORE touching the old token — if sending
        // the email fails for any reason, the original invite is left
        // intact and still usable instead of being silently destroyed.
        const fresh = await this.issueInvite(orgId, old.orgName, old.email, old.role as "ADMIN" | "MEMBER", requestorId);
        await this.consumeInvite(token, orgId);

        return fresh;
    }

    // ── Internal helpers ──────────────────────────────────────────────────────

    /**
     * Sends the invite email BEFORE persisting anything to Redis, so a
     * delivery failure never leaves an orphaned token that the org can't
     * see or use. Shared by createInvite and resendInvite.
     */
    private async issueInvite(
        orgId: string,
        orgName: string,
        email: string,
        role: "ADMIN" | "MEMBER",
        requestorId: string
    ) {
        const members = await this.orgRepo.getMembers(orgId);
        const inviter = members.find((m) => m.userId === requestorId);
        const inviterName = inviter?.user.name ?? "A team member";

        const token = crypto.randomBytes(32).toString("hex");
        const expiresAt = new Date(Date.now() + INVITE_TTL_SECONDS * 1000).toISOString();
        const inviteLink = `${process.env.FRONTEND_URL}/invite/${token}`;

        try {
            await sendInviteEmail(email, inviterName, orgName, roleLabel(role), inviteLink);
        } catch (err) {
            logger.error(`[org] Failed to send invite email to ${email} for org ${orgId}: ${(err as Error).message}`);
            throw new BadRequestError(
                `Could not send the invitation email to ${email}. Please check the address and try again.`
            );
        }

        const payload: InvitePayload = {
            orgId,
            orgName,
            email,
            role,
            invitedById: requestorId,
            invitedByName: inviterName,
            expiresAt,
        };

        await redis.set(inviteKey(token), JSON.stringify(payload), "EX", INVITE_TTL_SECONDS);
        await redis.sadd(orgInviteSet(orgId), token);
        // Also set TTL on the set itself to auto-clean (48h + buffer)
        await redis.expire(orgInviteSet(orgId), INVITE_TTL_SECONDS + 3600);

        logger.info(`[org] Invite sent to ${email} for org ${orgId} with role ${role}`);

        return { token, email, role, expiresAt, invitedByName: inviterName };
    }

    private async consumeInvite(token: string, orgId: string) {
        await redis.del(inviteKey(token));
        await redis.srem(orgInviteSet(orgId), token);
    }
}

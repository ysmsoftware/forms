import { IUserRepository } from "../repositories/user.repo";
import { hashPassword, comparePassword } from "../utils/password";
import { createAccessToken, createRefreshToken, verifyRefreshToken } from "../utils/jwt";
import { SignupInput, LoginInput } from "../validators/auth.schema";
import { SignupResponseDTO } from "../dtos/auth/signup.dto";
import { LoginResponseDTO } from "../dtos/auth/login.dto";
import { toUserResponseDTO } from "../mappers/user.mapper";
import { ConflictError, UnauthorizedError, NotFoundError, BadRequestError, ForbiddenError } from "../errors/http-errors";
import { UserResponseDTO } from "../dtos/user/user-response.dto";
import { redis } from "../config/redis";
import { sign, verify } from "jsonwebtoken";
import { sendResetPasswordEmail } from "../providers/email.provider";
import logger from "../config/logger";


// Must match the expiresIn value in jwt.ts (7d in seconds)
const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60;

const refreshKey = (userId: string) => `auth:refresh:${userId}`;
// Persists indefinitely — remembers which org a user was last active in, across logins.
const lastOrgKey = (userId: string) => `auth:lastOrg:${userId}`;

export class AuthService {

    constructor(private userRepository: IUserRepository) {}

    /** Issues a fresh access/refresh token pair scoped to the given org, stores the refresh token as the user's active session, and remembers this org as their last-active one for future logins. */
    async issueSessionTokens(userId: string, organizationId: string): Promise<{ accessToken: string; refreshToken: string }> {
        const accessToken = createAccessToken({ userId, organizationId });
        const refreshToken = createRefreshToken({ userId, organizationId });

        await redis.set(refreshKey(userId), refreshToken, "EX", REFRESH_TTL_SECONDS);
        await redis.set(lastOrgKey(userId), organizationId);

        return { accessToken, refreshToken };
    }

    async signup(data: SignupInput & { inviteToken?: string }): Promise<SignupResponseDTO> {
        const existing = await this.userRepository.findByEmail(data.email);
        if (existing) throw new ConflictError("User already exists");

        const passwordHash = await hashPassword(data.password);

        if (data.inviteToken) {
            // Registering via invite link!
            const inviteKeyStr = `invite:${data.inviteToken}`;
            const raw = await redis.get(inviteKeyStr);
            if (!raw) throw new NotFoundError("Invite not found or has expired");

            const payload = JSON.parse(raw);
            if (payload.email.toLowerCase() !== data.email.toLowerCase()) {
                throw new BadRequestError("Email address does not match invitation");
            }

            const user = await this.userRepository.createUserWithInvite({
                name: data.name,
                email: data.email,
                passwordHash,
                orgId: payload.orgId,
                role: payload.role,
            });

            // Consume invite
            const orgInviteSet = `org:invites:${payload.orgId}`;
            await redis.srem(orgInviteSet, data.inviteToken);
            await redis.del(inviteKeyStr);

            const { accessToken, refreshToken } = await this.issueSessionTokens(user.id, payload.orgId);

            return { user: toUserResponseDTO(user, payload.orgId), accessToken, refreshToken };
        } else {
            const { user, organizationId } = await this.userRepository.createUserWithOrg({
                name: data.name,
                email: data.email,
                passwordHash,
            });

            const { accessToken, refreshToken } = await this.issueSessionTokens(user.id, organizationId);

            return { user: toUserResponseDTO(user, organizationId), accessToken, refreshToken };
        }
    }

    async login(data: LoginInput): Promise<LoginResponseDTO> {
        const user = await this.userRepository.findByEmail(data.email);
        if (!user) throw new UnauthorizedError("Invalid credentials");

        const isMatch = await comparePassword(data.password, user.passwordHash);
        if (!isMatch) throw new UnauthorizedError("Invalid credentials");

        // Prefer the org the user was last active in (e.g. after switching or
        // accepting an invite) over an arbitrary membership, so a multi-org
        // user consistently lands back where they left off.
        const lastOrgId = await redis.get(lastOrgKey(user.id));
        const membership =
            (lastOrgId && (await this.userRepository.findOrgMembership(user.id, lastOrgId))) ||
            (await this.userRepository.findOrgMembership(user.id));
        if(!membership) throw new UnauthorizedError("User has no active organization")

        const { organizationId } = membership;

        const { accessToken, refreshToken } = await this.issueSessionTokens(user.id, organizationId);

        return { user: toUserResponseDTO(user, organizationId), accessToken, refreshToken };
    }

    // organizationId comes straight from the caller's JWT — it's the org their
    // current session is actually scoped to. Re-deriving it from the DB here
    // could silently disagree with the session for a multi-org user.
    async getMe(userId: string, organizationId?: string): Promise<UserResponseDTO> {
        const user = await this.userRepository.findById(userId);
        if (!user) throw new NotFoundError("User not found");
        return toUserResponseDTO(user, organizationId);
    }

    /** Lists every org the user belongs to, flagging which one their current session is active in. */
    async listMyOrgs(userId: string, currentOrgId: string) {
        const memberships = await this.userRepository.findOrgMemberships(userId);
        return memberships.map((m) => ({
            organizationId: m.organizationId,
            orgName: m.organization.name,
            role: m.role,
            isCurrent: m.organizationId === currentOrgId,
        }));
    }

    /** Switches the caller's active session to a different org they're already a member of. */
    async switchOrg(userId: string, organizationId: string): Promise<{ accessToken: string; refreshToken: string }> {
        const membership = await this.userRepository.findOrgMembership(userId, organizationId);
        if (!membership) throw new ForbiddenError("You are not a member of that organization");

        return this.issueSessionTokens(userId, organizationId);
    }

    /**
     * Deletes the stored refresh token so it can never be used again.
     * The short-lived access token (30 min) will expire on its own —
     * acceptable for an internal tool. Add an access-token denylist here
     * if you need immediate access revocation in the future.
     */
    async logout(userId: string): Promise<{ message: string }> {
        await redis.del(refreshKey(userId));
        return { message: "Logged out successfully" };
    }

    async refreshTokens(incomingToken: string): Promise<{ accessToken: string; refreshToken: string }> {
        let payload: { userId: string, organizationId: string };
        try {
            payload = verifyRefreshToken(incomingToken);
        } catch {
            throw new UnauthorizedError("Invalid or expired refresh token");
        }

        const stored = await redis.get(refreshKey(payload.userId));
        if (!stored || stored !== incomingToken) {
            throw new UnauthorizedError("Refresh token has been revoked");
        }

        const accessToken  = createAccessToken({ userId: payload.userId, organizationId: payload.organizationId });
        const refreshToken = createRefreshToken({ userId: payload.userId, organizationId: payload.organizationId });

        // Rotate: old token is replaced, cannot be reused
        await redis.set(refreshKey(payload.userId), refreshToken, "EX", REFRESH_TTL_SECONDS);

        return { accessToken, refreshToken };
    }

    async forgotPassword(email: string): Promise<void> {
        const user = await this.userRepository.findByEmail(email);

        // Silently return if user not found — prevents email enumeration attacks
        // The frontend always shows the same "check your email" message regardless
        if (!user) {
            logger.warn(`[auth] Password reset requested for unknown email: ${email}`);
            return;
        }

        const resetToken = sign(
            { userId: user.id, purpose: "password-reset" },
            process.env.JWT_RESET_SECRET!,
            { expiresIn: "15m" }
        )

        await redis.set(`reset:${resetToken}`, user.id, "EX", 15*60 );

        const resetLink = `${process.env.FRONTEND_URL}/reset-password?token=${resetToken}`;

        await sendResetPasswordEmail(user.email, user.name, resetLink);
    }

    async resetPassword(token: string, newPassword: string): Promise<void> {

        const userId = await redis.get(`reset:${token}`);
        if(!userId) throw new UnauthorizedError("Reset link is invalid  or has expired");

        let payload: any;
        try {
            payload = verify(token, process.env.JWT_RESET_SECRET!);
        } catch  {
            throw new UnauthorizedError("Reset link is invalid or has expired");
        }

        if(payload.purpose !== "password-reset" || payload.userId !== userId) {
            throw new UnauthorizedError("Reset link in invalid");
        }

        const passwordHash = await hashPassword(newPassword);
        await this.userRepository.updatePassword(userId, passwordHash)

        // Single use
        await redis.del(`reset:${token}`);

        // invalidate any active session
        await redis.del(refreshKey(userId));
    }

}

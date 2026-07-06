import { Request, Response, NextFunction } from "express";
import { OrgService } from "../services/org.service";
import { setAuthCookies } from "../utils/cookies";

export class OrgController {
    constructor(private orgService: OrgService) {}

    // GET /api/orgs/:id/members
    getMembers = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const members = await this.orgService.getMembers(req.params.id as string, req.user!.id);
            res.status(200).json({ success: true, data: members });
        } catch (error) {
            next(error);
        }
    };

    // POST /api/orgs/:id/invites
    createInvite = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const { email, role } = req.body;
            if (!email || !role) {
                return res.status(400).json({ success: false, message: "email and role are required" });
            }
            if (!["ADMIN", "MEMBER"].includes(role)) {
                return res.status(400).json({ success: false, message: "role must be ADMIN or MEMBER" });
            }

            const invite = await this.orgService.createInvite(req.params.id as string, req.user!.id, email, role);
            res.status(201).json({ success: true, data: invite });
        } catch (error) {
            next(error);
        }
    };

    // GET /api/orgs/:id/invites
    listInvites = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const invites = await this.orgService.listInvites(req.params.id as string, req.user!.id);
            res.status(200).json({ success: true, data: invites });
        } catch (error) {
            next(error);
        }
    };

    // DELETE /api/orgs/:id/invites/:token
    revokeInvite = async (req: Request, res: Response, next: NextFunction) => {
        try {
            await this.orgService.revokeInvite(req.params.id as string, req.user!.id, req.params.token as string);
            res.status(200).json({ success: true, message: "Invite revoked" });
        } catch (error) {
            next(error);
        }
    };

    // POST /api/orgs/:id/invites/:token/resend
    resendInvite = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const invite = await this.orgService.resendInvite(req.params.id as string, req.user!.id, req.params.token as string);
            res.status(200).json({ success: true, data: invite });
        } catch (error) {
            next(error);
        }
    };

    // DELETE /api/orgs/:id/members/:userId
    removeMember = async (req: Request, res: Response, next: NextFunction) => {
        try {
            await this.orgService.removeMember(req.params.id as string, req.user!.id, req.params.userId as string);
            res.status(200).json({ success: true, message: "Member removed" });
        } catch (error) {
            next(error);
        }
    };

    // PATCH /api/orgs/:id/members/:userId
    updateMemberRole = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const { role } = req.body;
            if (!role || !["ADMIN", "MEMBER"].includes(role)) {
                return res.status(400).json({ success: false, message: "role must be ADMIN or MEMBER" });
            }

            const updated = await this.orgService.updateMemberRole(
                req.params.id as string,
                req.user!.id,
                req.params.userId as string,
                role
            );
            res.status(200).json({ success: true, data: updated });
        } catch (error) {
            next(error);
        }
    };

    // GET /api/invites/:token  (public)
    getInviteByToken = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const invite = await this.orgService.getInviteByToken(req.params.token as string);
            res.status(200).json({ success: true, data: invite });
        } catch (error) {
            next(error);
        }
    };

    // POST /api/invites/:token/accept  (requires auth)
    acceptInvite = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const result = await this.orgService.acceptInvite(req.params.token as string, req.user!.id);
            setAuthCookies(res, result.accessToken, result.refreshToken);
            res.status(200).json({
                success: true,
                data: { orgId: result.orgId, orgName: result.orgName },
            });
        } catch (error) {
            next(error);
        }
    };
}

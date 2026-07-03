import { Router } from "express";
import { authenticatedOrgMiddleware } from "../middlewares/authenticated-org.middleware";
import { authMiddleware } from "../middlewares/auth.middleware";
import { orgController } from "../container";

const router = Router();

// ── Member management (require auth + active org) ─────────────────────────────
router.get(    "/:id/members",                    authenticatedOrgMiddleware, orgController.getMembers);
router.delete( "/:id/members/:userId",            authenticatedOrgMiddleware, orgController.removeMember);
router.patch(  "/:id/members/:userId",            authenticatedOrgMiddleware, orgController.updateMemberRole);

// ── Invite management (require auth + active org) ─────────────────────────────
router.post(   "/:id/invites",                    authenticatedOrgMiddleware, orgController.createInvite);
router.get(    "/:id/invites",                    authenticatedOrgMiddleware, orgController.listInvites);
router.delete( "/:id/invites/:token",             authenticatedOrgMiddleware, orgController.revokeInvite);
router.post(   "/:id/invites/:token/resend",      authenticatedOrgMiddleware, orgController.resendInvite);

export default router;

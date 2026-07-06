import { Router } from "express";
import { authMiddleware } from "../middlewares/auth.middleware";
import { orgController } from "../container";

const router = Router();

// Public: view invite details (no auth required — works in incognito)
router.get(  "/:token",         orgController.getInviteByToken);

// Protected: accept invite (user must be logged in)
router.post( "/:token/accept",  authMiddleware, orgController.acceptInvite);

export default router;

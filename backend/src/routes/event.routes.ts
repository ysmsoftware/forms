import { Router } from "express";
import { authenticatedOrgMiddleware } from "../middlewares/authenticated-org.middleware";
import { requireOrgRole } from "../middlewares/require-role.middleware";
import { validate } from "../middlewares/validate.middleware";
import { createEventSchema, updateEventSchema } from "../validators/event.schema";
import { eventController } from "../container";
import { OrgRole } from "@prisma/client";

const router = Router();

const canManage = requireOrgRole(OrgRole.OWNER, OrgRole.ADMIN);

router.get("/slug/:slug", eventController.findBySlug);
router.post("/", authenticatedOrgMiddleware, canManage, validate(createEventSchema), eventController.createEvent);
router.get("/", authenticatedOrgMiddleware, eventController.findByOrganization);
router.put("/:id", authenticatedOrgMiddleware, canManage, validate(updateEventSchema), eventController.updateEvent);
router.get("/:id", authenticatedOrgMiddleware, eventController.findById);
router.put('/:id/publish', authenticatedOrgMiddleware, canManage, eventController.publishEvent);
router.patch('/:id/close', authenticatedOrgMiddleware, canManage, eventController.closeEvent);
router.post('/:id/duplicate', authenticatedOrgMiddleware, canManage, eventController.duplicateEvent);
router.delete('/:id', authenticatedOrgMiddleware, canManage, eventController.deleteEvent);

export default router;

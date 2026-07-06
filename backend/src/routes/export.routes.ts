import { Router } from "express";
import { exportController } from "../container";
import { authenticatedOrgMiddleware } from "../middlewares/authenticated-org.middleware";
import { requireOrgRole } from "../middlewares/require-role.middleware";
import { OrgRole } from "@prisma/client";

const router = Router();

const canExport = requireOrgRole(OrgRole.OWNER, OrgRole.ADMIN);

// POST /admin/contacts/export          → enqueueContactsExport (returns exportLogId)
router.post(
    "/admin/contacts/export",
    authenticatedOrgMiddleware,
    canExport,
    exportController.enqueueContactsExport
);

// POST /admin/events/:id/export          → enqueueExport (returns exportLogId)
router.post(
    "/admin/events/:id/export",
    authenticatedOrgMiddleware,
    canExport,
    exportController.enqueueExport
);
// GET  /admin/exports/:exportLogId/status → getExportStatus (polling)
router.get(
    "/admin/exports/:exportLogId/status",
    authenticatedOrgMiddleware,
    canExport,
    exportController.getExportStatus
);
// GET  /admin/exports/:exportLogId/download → download CSV from Redis
router.get(
    "/admin/exports/:exportLogId/download",
    authenticatedOrgMiddleware,
    canExport,
    exportController.downloadExport
);
// GET  /admin/events/:id/export-logs      → getExportLogs (audit history)
router.get(
    "/admin/events/:id/export-logs",
    authenticatedOrgMiddleware,
    canExport,
    exportController.getExportLogs
);

export default router;


import { Router } from 'express';
import { authenticatedOrgMiddleware } from '../middlewares/authenticated-org.middleware';
import { requireOrgRole } from '../middlewares/require-role.middleware';
import { messageController } from '../container';
import { OrgRole } from '@prisma/client';


const router = Router();

const canSend = requireOrgRole(OrgRole.OWNER, OrgRole.ADMIN);

router.get('/', authenticatedOrgMiddleware, messageController.getMessages);
router.post('/resolve-params', authenticatedOrgMiddleware, messageController.resolveParams);
router.post('/send', authenticatedOrgMiddleware, canSend, messageController.send);
router.post('/retry-failed', authenticatedOrgMiddleware, canSend, messageController.retryFailedMessages);
router.post('/:id/retry', authenticatedOrgMiddleware, canSend, messageController.retrySingleMessage);

// Bulk send — the backend resolves all submitted contacts for the event.
// No contactIds are sent from the client.
router.post('/admin/events/:eventId/bulk-send', authenticatedOrgMiddleware, canSend, messageController.bulkSend);


export default router;

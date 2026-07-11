import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  sendMessage,
  listMessages,
  listConversations,
  markRead,
  listUsers,
} from '../controllers/messageController.js';

const router = Router();

router.use(requireAuth);

router.get   ('/users',                          listUsers);
router.get   ('/conversations',                  listConversations);
router.post  ('/messages',                       sendMessage);
router.get   ('/conversations/:userId/messages', listMessages);
router.post  ('/conversations/:userId/read',     markRead);

export default router;

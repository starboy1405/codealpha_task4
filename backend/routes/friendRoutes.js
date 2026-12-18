const express = require('express');
const router = express.Router();
const friendController = require('../controllers/friendController');
const { authenticate } = require('../middleware/auth');

router.get('/', authenticate, friendController.getFriends);
router.get('/requests', authenticate, friendController.getRequests);
router.post('/request', authenticate, friendController.sendRequest);
router.post('/requests/:id/respond', authenticate, friendController.respondToRequest);
router.delete('/:friendId', authenticate, friendController.removeFriend);

module.exports = router;

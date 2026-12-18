const express = require('express');
const router = express.Router();
const whiteboardController = require('../controllers/whiteboardController');
const { authenticate } = require('../middleware/auth');

router.get('/', authenticate, whiteboardController.getSessions);
router.post('/', authenticate, whiteboardController.createSession);
router.get('/:code', authenticate, whiteboardController.getSessionByCode);
router.put('/:code', authenticate, whiteboardController.saveSession);

module.exports = router;

const express = require('express');
const router = express.Router();
const meetingController = require('../controllers/meetingController');
const { authenticate } = require('../middleware/auth');

router.get('/', authenticate, meetingController.getMeetings);
router.post('/', authenticate, meetingController.createMeeting);
router.get('/:code', authenticate, meetingController.getMeetingByCode);
router.post('/:code/join', authenticate, meetingController.joinMeeting);
router.post('/:code/leave', authenticate, meetingController.leaveMeeting);
router.post('/:code/end', authenticate, meetingController.endMeeting);

module.exports = router;

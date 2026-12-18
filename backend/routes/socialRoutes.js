const express = require('express');
const router = express.Router();
const socialController = require('../controllers/socialController');
const { authenticate } = require('../middleware/auth');
const { upload } = require('../middleware/upload');

router.get('/feed', authenticate, socialController.getFeed);
router.post('/posts', authenticate, upload.single('image'), socialController.createPost);
router.delete('/posts/:id', authenticate, socialController.deletePost);
router.post('/posts/:id/like', authenticate, socialController.toggleLike);
router.get('/posts/:id/comments', authenticate, socialController.getComments);
router.post('/posts/:id/comments', authenticate, socialController.addComment);
router.post('/posts/:id/share', authenticate, socialController.sharePost);

module.exports = router;

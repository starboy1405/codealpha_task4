const express = require('express');
const router = express.Router();
const fileController = require('../controllers/fileController');
const { authenticate } = require('../middleware/auth');
const { upload } = require('../middleware/upload');

router.get('/', authenticate, fileController.getFiles);
router.post('/upload', authenticate, upload.single('file'), fileController.uploadFile);
router.get('/:id/download', authenticate, fileController.downloadFile);
router.patch('/:id/permissions', authenticate, fileController.updatePermissions);
router.delete('/:id', authenticate, fileController.deleteFile);

module.exports = router;

const path = require('path');
const fs = require('fs');
const { pool } = require('../config/db');
const { uploadDir } = require('../middleware/upload');

exports.getFiles = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const [files] = await pool.query(
      `SELECT DISTINCT a.id, a.uploader_id, a.original_name, a.mime_type, a.file_size,
              a.file_url, a.visibility, a.shared_with_conversation_id, a.created_at,
              u.username AS uploader_username, p.full_name AS uploader_name, p.avatar_url AS uploader_avatar
       FROM attachments a
       JOIN users u ON u.id = a.uploader_id
       LEFT JOIN profiles p ON p.user_id = u.id
       LEFT JOIN friendships f ON f.user_id = ? AND f.friend_id = a.uploader_id
       LEFT JOIN conversation_members cm ON cm.conversation_id = a.shared_with_conversation_id AND cm.user_id = ?
       WHERE a.uploader_id = ?
          OR a.visibility = 'public'
          OR (a.visibility = 'friends' AND f.id IS NOT NULL)
          OR (a.visibility = 'conversation' AND cm.id IS NOT NULL)
       ORDER BY a.created_at DESC`,
      [userId, userId, userId]
    );
    res.json({ files });
  } catch (err) {
    next(err);
  }
};

exports.uploadFile = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a file to upload.' });
    }

    const visibility = ['private', 'friends', 'public', 'conversation'].includes(req.body.visibility)
      ? req.body.visibility
      : 'friends';
    const sharedConvId = req.body.shared_with_conversation_id ? Number(req.body.shared_with_conversation_id) : null;
    const fileUrl = `/uploads/${req.file.filename}`;

    const [result] = await pool.query(
      `INSERT INTO attachments (uploader_id, original_name, stored_name, mime_type, file_size, file_url, visibility, shared_with_conversation_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.id,
        req.file.originalname,
        req.file.filename,
        req.file.mimetype,
        req.file.size,
        fileUrl,
        visibility,
        sharedConvId
      ]
    );

    const [rows] = await pool.query(
      `SELECT a.*, u.username AS uploader_username, p.full_name AS uploader_name
       FROM attachments a
       JOIN users u ON u.id = a.uploader_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE a.id = ? LIMIT 1`,
      [result.insertId]
    );

    res.status(201).json({ file: rows[0] });
  } catch (err) {
    next(err);
  }
};

exports.downloadFile = async (req, res, next) => {
  try {
    const fileId = Number(req.params.id);
    const userId = req.user.id;

    const [rows] = await pool.query(
      `SELECT a.*
       FROM attachments a
       LEFT JOIN friendships f ON f.user_id = ? AND f.friend_id = a.uploader_id
       LEFT JOIN conversation_members cm ON cm.conversation_id = a.shared_with_conversation_id AND cm.user_id = ?
       WHERE a.id = ?
         AND (a.uploader_id = ?
              OR a.visibility = 'public'
              OR (a.visibility = 'friends' AND f.id IS NOT NULL)
              OR (a.visibility = 'conversation' AND cm.id IS NOT NULL))
       LIMIT 1`,
      [userId, userId, fileId, userId]
    );

    if (!rows.length) {
      return res.status(404).json({ error: 'File not found or access denied.' });
    }

    const file = rows[0];
    const filePath = path.join(uploadDir, file.stored_name);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File data missing from storage.' });
    }

    res.download(filePath, file.original_name);
  } catch (err) {
    next(err);
  }
};

exports.updatePermissions = async (req, res, next) => {
  try {
    const fileId = Number(req.params.id);
    const { visibility } = req.body;
    if (!['private', 'friends', 'public'].includes(visibility)) {
      return res.status(400).json({ error: 'Invalid visibility option.' });
    }

    const [rows] = await pool.query('SELECT id, uploader_id FROM attachments WHERE id = ? LIMIT 1', [fileId]);
    if (!rows.length) {
      return res.status(404).json({ error: 'File not found.' });
    }
    if (rows[0].uploader_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the file owner can change permissions.' });
    }

    await pool.query('UPDATE attachments SET visibility = ? WHERE id = ?', [visibility, fileId]);
    res.json({ id: fileId, visibility });
  } catch (err) {
    next(err);
  }
};

exports.deleteFile = async (req, res, next) => {
  try {
    const fileId = Number(req.params.id);
    const [rows] = await pool.query('SELECT * FROM attachments WHERE id = ? LIMIT 1', [fileId]);
    if (!rows.length) {
      return res.status(404).json({ error: 'File not found.' });
    }
    if (rows[0].uploader_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the file owner can delete this file.' });
    }

    const filePath = path.join(uploadDir, rows[0].stored_name);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    await pool.query('DELETE FROM attachments WHERE id = ?', [fileId]);
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
};

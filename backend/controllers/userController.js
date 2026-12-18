const { pool } = require('../config/db');
const { sanitizeUser } = require('../utils/helpers');

exports.searchUsers = async (req, res, next) => {
  try {
    const q = (req.query.q || '').trim();
    const limit = Math.min(Number(req.query.limit) || 20, 50);

    let sql = `
      SELECT u.id, u.username, u.status, u.last_seen,
             p.full_name, p.display_name, p.job_title, p.department, p.avatar_url, p.bio,
             EXISTS(SELECT 1 FROM friendships f WHERE f.user_id = ? AND f.friend_id = u.id) AS is_friend,
             (SELECT status FROM friend_requests fr WHERE fr.sender_id = ? AND fr.receiver_id = u.id LIMIT 1) AS outgoing_request_status,
             (SELECT status FROM friend_requests fr WHERE fr.sender_id = u.id AND fr.receiver_id = ? LIMIT 1) AS incoming_request_status
      FROM users u
      LEFT JOIN profiles p ON p.user_id = u.id
      WHERE u.id != ?
    `;
    const params = [req.user.id, req.user.id, req.user.id, req.user.id];

    if (q) {
      sql += ` AND (u.username LIKE ? OR p.full_name LIKE ? OR p.display_name LIKE ? OR p.job_title LIKE ?)`;
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }

    sql += ` ORDER BY u.status = 'online' DESC, p.full_name ASC LIMIT ?`;
    params.push(limit);

    const [rows] = await pool.query(sql, params);
    res.json({ users: rows });
  } catch (err) {
    next(err);
  }
};

exports.getUserProfile = async (req, res, next) => {
  try {
    const targetId = Number(req.params.id);
    if (!targetId) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }

    const [rows] = await pool.query(
      `SELECT u.id, u.username, u.email, u.status, u.last_seen, u.created_at,
              p.full_name, p.display_name, p.bio, p.job_title, p.department,
              p.location, p.phone, p.avatar_url, p.cover_color,
              (SELECT COUNT(*) FROM friendships f WHERE f.user_id = u.id) AS friends_count,
              (SELECT COUNT(*) FROM posts po WHERE po.user_id = u.id) AS posts_count,
              EXISTS(SELECT 1 FROM friendships f WHERE f.user_id = ? AND f.friend_id = u.id) AS is_friend
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id = ? LIMIT 1`,
      [req.user.id, targetId]
    );

    if (!rows.length) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const user = rows[0];
    if (targetId !== req.user.id) {
      delete user.email;
      delete user.phone;
    }

    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
};

exports.updateProfile = async (req, res, next) => {
  try {
    const { full_name, display_name, bio, job_title, department, location, phone, cover_color } = req.body;

    if (full_name !== undefined && !full_name.trim()) {
      return res.status(400).json({ error: 'Full name cannot be empty.' });
    }

    await pool.query(
      `UPDATE profiles
       SET full_name = COALESCE(?, full_name),
           display_name = ?,
           bio = ?,
           job_title = ?,
           department = ?,
           location = ?,
           phone = ?,
           cover_color = COALESCE(?, cover_color)
       WHERE user_id = ?`,
      [
        full_name ? full_name.trim() : null,
        display_name !== undefined ? display_name.trim() || null : null,
        bio !== undefined ? bio.trim() || null : null,
        job_title !== undefined ? job_title.trim() || null : null,
        department !== undefined ? department.trim() || null : null,
        location !== undefined ? location.trim() || null : null,
        phone !== undefined ? phone.trim() || null : null,
        cover_color || null,
        req.user.id
      ]
    );

    const [rows] = await pool.query(
      `SELECT u.id, u.username, u.email, u.status, u.theme_preference,
              u.notifications_enabled, u.sound_enabled, u.last_seen, u.created_at,
              p.full_name, p.display_name, p.bio, p.job_title, p.department,
              p.location, p.phone, p.avatar_url, p.cover_color
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id = ? LIMIT 1`,
      [req.user.id]
    );

    res.json({ user: sanitizeUser(rows[0]) });
  } catch (err) {
    next(err);
  }
};

exports.uploadAvatar = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please select an image file.' });
    }
    if (!req.file.mimetype.startsWith('image/')) {
      return res.status(400).json({ error: 'Avatar must be an image file.' });
    }

    const avatarUrl = `/uploads/${req.file.filename}`;
    await pool.query('UPDATE profiles SET avatar_url = ? WHERE user_id = ?', [avatarUrl, req.user.id]);

    res.json({ avatar_url: avatarUrl });
  } catch (err) {
    next(err);
  }
};

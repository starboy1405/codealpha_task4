const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { pool } = require('../config/db');
const { signToken } = require('../middleware/auth');
const { sanitizeUser, isValidEmail, isValidUsername } = require('../utils/helpers');

async function getFullUserById(userId) {
  const [rows] = await pool.query(
    `SELECT u.id, u.username, u.email, u.status, u.theme_preference,
            u.notifications_enabled, u.sound_enabled, u.last_seen, u.created_at,
            p.full_name, p.display_name, p.bio, p.job_title, p.department,
            p.location, p.phone, p.avatar_url, p.cover_color
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE u.id = ? LIMIT 1`,
    [userId]
  );
  return rows[0] || null;
}

exports.register = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const { username, email, password, full_name, job_title } = req.body;

    if (!username || !email || !password || !full_name) {
      return res.status(400).json({ error: 'Username, email, full name, and password are required.' });
    }
    if (!isValidUsername(username)) {
      return res.status(400).json({
        error: 'Username must be 3-30 characters and contain only letters, numbers, underscores, dots, or hyphens.'
      });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedUsername = username.trim().toLowerCase();

    const [existing] = await conn.query(
      'SELECT id, email, username FROM users WHERE email = ? OR username = ? LIMIT 1',
      [normalizedEmail, normalizedUsername]
    );
    if (existing.length) {
      const conflict = existing[0].email === normalizedEmail ? 'Email' : 'Username';
      return res.status(409).json({ error: `${conflict} is already registered.` });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    await conn.beginTransaction();
    const [userRes] = await conn.query(
      `INSERT INTO users (username, email, password_hash, status) VALUES (?, ?, ?, 'online')`,
      [normalizedUsername, normalizedEmail, passwordHash]
    );
    const userId = userRes.insertId;

    await conn.query(
      `INSERT INTO profiles (user_id, full_name, display_name, job_title) VALUES (?, ?, ?, ?)`,
      [userId, full_name.trim(), full_name.trim(), job_title ? job_title.trim() : null]
    );

    await conn.query(
      `INSERT INTO notifications (user_id, type, title, body, link)
       VALUES (?, 'system', 'Welcome to Nexora', 'Your workspace is ready. Connect with colleagues, start a meeting, or explore the feed.', '/dashboard')`,
      [userId]
    );

    await conn.commit();

    const user = await getFullUserById(userId);
    const token = signToken(user);

    res.status(201).json({ token, user: sanitizeUser(user) });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
};

exports.login = async (req, res, next) => {
  try {
    const { identifier, email, password } = req.body;
    const loginId = (identifier || email || '').trim().toLowerCase();

    if (!loginId || !password) {
      return res.status(400).json({ error: 'Email/username and password are required.' });
    }

    const [rows] = await pool.query(
      `SELECT id, username, email, password_hash FROM users WHERE email = ? OR username = ? LIMIT 1`,
      [loginId, loginId]
    );

    if (!rows.length) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    const userRow = rows[0];
    const valid = await bcrypt.compare(password, userRow.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    await pool.query(`UPDATE users SET status = 'online', last_seen = NOW() WHERE id = ?`, [userRow.id]);

    const user = await getFullUserById(userRow.id);
    const token = signToken(user);

    res.json({ token, user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
};

exports.logout = async (req, res, next) => {
  try {
    await pool.query(`UPDATE users SET status = 'offline', last_seen = NOW() WHERE id = ?`, [req.user.id]);
    res.json({ message: 'Logged out successfully.' });
  } catch (err) {
    next(err);
  }
};

exports.me = async (req, res) => {
  res.json({ user: sanitizeUser(req.user) });
};

exports.forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email || !isValidEmail(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const [rows] = await pool.query('SELECT id FROM users WHERE email = ? LIMIT 1', [normalizedEmail]);

    if (!rows.length) {
      return res.json({
        message: 'If an account with that email exists, a password reset token has been generated.'
      });
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');

    await pool.query(
      `UPDATE users SET reset_token = ?, reset_token_expires = DATE_ADD(NOW(), INTERVAL 1 HOUR) WHERE id = ?`,
      [hashedToken, rows[0].id]
    );

    const payload = {
      message: 'Password reset token generated. Use it within 1 hour to set a new password.'
    };
    if (process.env.NODE_ENV !== 'production') {
      payload.resetToken = rawToken;
    }
    res.json(payload);
  } catch (err) {
    next(err);
  }
};

exports.resetPassword = async (req, res, next) => {
  try {
    const { token, newPassword } = req.body;
    if (!token || !newPassword) {
      return res.status(400).json({ error: 'Reset token and new password are required.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
    }

    const hashedToken = crypto.createHash('sha256').update(token.trim()).digest('hex');
    const [rows] = await pool.query(
      `SELECT id FROM users WHERE reset_token = ? AND reset_token_expires > NOW() LIMIT 1`,
      [hashedToken]
    );

    if (!rows.length) {
      return res.status(400).json({ error: 'Invalid or expired password reset token.' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await pool.query(
      `UPDATE users SET password_hash = ?, reset_token = NULL, reset_token_expires = NULL WHERE id = ?`,
      [passwordHash, rows[0].id]
    );

    res.json({ message: 'Password updated successfully. You may now log in.' });
  } catch (err) {
    next(err);
  }
};

exports.updateSettings = async (req, res, next) => {
  try {
    const { theme_preference, notifications_enabled, sound_enabled, status, currentPassword, newPassword } = req.body;
    const updates = [];
    const params = [];

    if (theme_preference && ['light', 'dark'].includes(theme_preference)) {
      updates.push('theme_preference = ?');
      params.push(theme_preference);
    }
    if (typeof notifications_enabled === 'boolean') {
      updates.push('notifications_enabled = ?');
      params.push(notifications_enabled ? 1 : 0);
    }
    if (typeof sound_enabled === 'boolean') {
      updates.push('sound_enabled = ?');
      params.push(sound_enabled ? 1 : 0);
    }
    if (status && ['online', 'away', 'busy', 'offline'].includes(status)) {
      updates.push('status = ?');
      params.push(status);
    }

    if (newPassword) {
      if (!currentPassword) {
        return res.status(400).json({ error: 'Current password is required to change password.' });
      }
      if (newPassword.length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      }
      const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
      const valid = await bcrypt.compare(currentPassword, rows[0].password_hash);
      if (!valid) {
        return res.status(400).json({ error: 'Current password is incorrect.' });
      }
      const newHash = await bcrypt.hash(newPassword, 12);
      updates.push('password_hash = ?');
      params.push(newHash);
    }

    if (updates.length) {
      params.push(req.user.id);
      await pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
    }

    const updatedUser = await getFullUserById(req.user.id);
    res.json({ user: sanitizeUser(updatedUser) });
  } catch (err) {
    next(err);
  }
};

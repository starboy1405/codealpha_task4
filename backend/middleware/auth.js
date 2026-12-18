const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');

function getJwtSecret() {
  return process.env.JWT_SECRET || 'circlenet_dev_secret_key_change_me';
}

function signToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, email: user.email },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }

    const decoded = jwt.verify(token, getJwtSecret());
    const [rows] = await pool.query(
      `SELECT u.id, u.username, u.email, u.status, u.theme_preference,
              u.notifications_enabled, u.sound_enabled, u.last_seen,
              p.full_name, p.display_name, p.avatar_url, p.bio, p.job_title, p.department, p.location, p.phone, p.cover_color
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id = ? LIMIT 1`,
      [decoded.id]
    );

    if (!rows.length) {
      return res.status(401).json({ error: 'User account no longer exists.' });
    }

    req.user = rows[0];
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }
    return res.status(401).json({ error: 'Invalid authentication token.' });
  }
}

async function authenticateSocket(socket, next) {
  try {
    const token =
      socket.handshake.auth?.token ||
      (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');

    if (!token) {
      return next(new Error('Authentication required'));
    }

    const decoded = jwt.verify(token, getJwtSecret());
    const [rows] = await pool.query(
      `SELECT u.id, u.username, u.email, u.status,
              p.full_name, p.display_name, p.avatar_url
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id = ? LIMIT 1`,
      [decoded.id]
    );

    if (!rows.length) {
      return next(new Error('User not found'));
    }

    socket.user = rows[0];
    next();
  } catch (err) {
    next(new Error('Invalid token'));
  }
}

module.exports = {
  signToken,
  authenticate,
  authenticateSocket
};

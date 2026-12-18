const { pool } = require('../config/db');
const { generateCode } = require('../utils/helpers');

exports.getSessions = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT w.id, w.session_code, w.title, w.owner_id, w.is_active, w.created_at, w.updated_at,
              p.full_name AS owner_name
       FROM whiteboard_sessions w
       LEFT JOIN profiles p ON p.user_id = w.owner_id
       WHERE w.is_active = 1
       ORDER BY w.updated_at DESC
       LIMIT 20`
    );
    res.json({ sessions: rows });
  } catch (err) {
    next(err);
  }
};

exports.createSession = async (req, res, next) => {
  try {
    const title = (req.body.title || 'Collaborative Whiteboard').trim();
    const sessionCode = `WB-${generateCode(6)}`;

    const [result] = await pool.query(
      `INSERT INTO whiteboard_sessions (session_code, title, owner_id, canvas_data) VALUES (?, ?, ?, ?)`,
      [sessionCode, title, req.user.id, JSON.stringify([])]
    );

    const [rows] = await pool.query(
      `SELECT w.*, p.full_name AS owner_name FROM whiteboard_sessions w LEFT JOIN profiles p ON p.user_id = w.owner_id WHERE w.id = ?`,
      [result.insertId]
    );

    res.status(201).json({ session: rows[0] });
  } catch (err) {
    next(err);
  }
};

exports.getSessionByCode = async (req, res, next) => {
  try {
    const code = (req.params.code || '').trim().toUpperCase();
    const [rows] = await pool.query(
      `SELECT w.*, p.full_name AS owner_name
       FROM whiteboard_sessions w
       LEFT JOIN profiles p ON p.user_id = w.owner_id
       WHERE w.session_code = ? LIMIT 1`,
      [code]
    );

    if (!rows.length) {
      return res.status(404).json({ error: 'Whiteboard session not found.' });
    }

    res.json({ session: rows[0] });
  } catch (err) {
    next(err);
  }
};

exports.saveSession = async (req, res, next) => {
  try {
    const code = (req.params.code || '').trim().toUpperCase();
    const { canvas_data, title } = req.body;

    const [rows] = await pool.query('SELECT id FROM whiteboard_sessions WHERE session_code = ? LIMIT 1', [code]);
    if (!rows.length) {
      return res.status(404).json({ error: 'Whiteboard session not found.' });
    }

    const serialized = typeof canvas_data === 'string' ? canvas_data : JSON.stringify(canvas_data || []);
    await pool.query(
      `UPDATE whiteboard_sessions SET canvas_data = ?, title = COALESCE(?, title) WHERE id = ?`,
      [serialized, title ? title.trim() : null, rows[0].id]
    );

    res.json({ saved: true });
  } catch (err) {
    next(err);
  }
};

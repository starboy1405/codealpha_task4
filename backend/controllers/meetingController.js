const { pool } = require('../config/db');
const { formatMeetingCode } = require('../utils/helpers');

exports.getMeetings = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT m.*, p.full_name AS host_name, p.avatar_url AS host_avatar,
              (SELECT COUNT(DISTINCT mp2.user_id) FROM meeting_participants mp2 WHERE mp2.meeting_id = m.id AND mp2.left_at IS NULL) AS active_participants
       FROM meetings m
       LEFT JOIN profiles p ON p.user_id = m.host_id
       LEFT JOIN meeting_participants mp ON mp.meeting_id = m.id AND mp.user_id = ?
       WHERE m.host_id = ? OR mp.user_id = ? OR m.status = 'active'
       GROUP BY m.id
       ORDER BY m.status = 'active' DESC, COALESCE(m.scheduled_at, m.created_at) DESC
       LIMIT 30`,
      [req.user.id, req.user.id, req.user.id]
    );
    res.json({ meetings: rows });
  } catch (err) {
    next(err);
  }
};

exports.createMeeting = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const { title, description, meeting_type = 'video', scheduled_at = null, passcode = null } = req.body;
    if (!title || !title.trim()) {
      return res.status(400).json({ error: 'Meeting title is required.' });
    }

    const meetingCode = formatMeetingCode();
    const status = scheduled_at ? 'scheduled' : 'active';

    await conn.beginTransaction();
    const [result] = await conn.query(
      `INSERT INTO meetings (meeting_code, title, description, host_id, meeting_type, status, passcode, scheduled_at, started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        meetingCode,
        title.trim(),
        description ? description.trim() : null,
        req.user.id,
        ['video', 'audio', 'screenshare'].includes(meeting_type) ? meeting_type : 'video',
        status,
        passcode ? passcode.trim() : null,
        scheduled_at || null,
        status === 'active' ? new Date() : null
      ]
    );

    const meetingId = result.insertId;
    await conn.query(
      `INSERT INTO meeting_participants (meeting_id, user_id, role) VALUES (?, ?, 'host')`,
      [meetingId, req.user.id]
    );

    await conn.commit();

    const [rows] = await pool.query(
      `SELECT m.*, p.full_name AS host_name FROM meetings m LEFT JOIN profiles p ON p.user_id = m.host_id WHERE m.id = ?`,
      [meetingId]
    );

    res.status(201).json({ meeting: rows[0] });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
};

exports.getMeetingByCode = async (req, res, next) => {
  try {
    const code = (req.params.code || '').trim().toUpperCase();
    const [rows] = await pool.query(
      `SELECT m.*, p.full_name AS host_name, p.avatar_url AS host_avatar
       FROM meetings m
       LEFT JOIN profiles p ON p.user_id = m.host_id
       WHERE m.meeting_code = ? LIMIT 1`,
      [code]
    );

    if (!rows.length) {
      return res.status(404).json({ error: 'Meeting not found. Check the meeting ID and try again.' });
    }

    const meeting = rows[0];
    const requiresPasscode = Boolean(meeting.passcode && meeting.host_id !== req.user.id);
    const { passcode, ...safeMeeting } = meeting;

    const [participants] = await pool.query(
      `SELECT mp.id, mp.user_id, mp.role, mp.is_muted, mp.is_camera_off, mp.is_screen_sharing, mp.joined_at,
              u.username, p.full_name, p.avatar_url
       FROM meeting_participants mp
       JOIN users u ON u.id = mp.user_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE mp.meeting_id = ? AND mp.left_at IS NULL`,
      [meeting.id]
    );

    res.json({ meeting: { ...safeMeeting, requiresPasscode }, participants });
  } catch (err) {
    next(err);
  }
};

exports.joinMeeting = async (req, res, next) => {
  try {
    const code = (req.params.code || '').trim().toUpperCase();
    const { passcode } = req.body || {};

    const [rows] = await pool.query('SELECT * FROM meetings WHERE meeting_code = ? LIMIT 1', [code]);
    if (!rows.length) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }

    const meeting = rows[0];
    if (meeting.status === 'ended') {
      return res.status(400).json({ error: 'This meeting has already ended.' });
    }
    if (meeting.is_locked && meeting.host_id !== req.user.id) {
      return res.status(403).json({ error: 'This meeting is locked by the host.' });
    }
    if (meeting.passcode && meeting.host_id !== req.user.id && meeting.passcode !== passcode) {
      return res.status(403).json({ error: 'Invalid meeting passcode.' });
    }

    if (meeting.status === 'scheduled') {
      await pool.query(`UPDATE meetings SET status = 'active', started_at = NOW() WHERE id = ?`, [meeting.id]);
    }

    const [existing] = await pool.query(
      `SELECT id FROM meeting_participants WHERE meeting_id = ? AND user_id = ? AND left_at IS NULL LIMIT 1`,
      [meeting.id, req.user.id]
    );

    if (!existing.length) {
      await pool.query(
        `INSERT INTO meeting_participants (meeting_id, user_id, role) VALUES (?, ?, ?)`,
        [meeting.id, req.user.id, meeting.host_id === req.user.id ? 'host' : 'participant']
      );
    }

    res.json({ joined: true, meetingCode: meeting.meeting_code, meetingId: meeting.id });
  } catch (err) {
    next(err);
  }
};

exports.leaveMeeting = async (req, res, next) => {
  try {
    const code = (req.params.code || '').trim().toUpperCase();
    const [rows] = await pool.query('SELECT id FROM meetings WHERE meeting_code = ? LIMIT 1', [code]);
    if (rows.length) {
      await pool.query(
        `UPDATE meeting_participants SET left_at = NOW(), is_screen_sharing = 0
         WHERE meeting_id = ? AND user_id = ? AND left_at IS NULL`,
        [rows[0].id, req.user.id]
      );
    }
    res.json({ left: true });
  } catch (err) {
    next(err);
  }
};

exports.endMeeting = async (req, res, next) => {
  try {
    const code = (req.params.code || '').trim().toUpperCase();
    const [rows] = await pool.query('SELECT * FROM meetings WHERE meeting_code = ? LIMIT 1', [code]);
    if (!rows.length) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }
    if (rows[0].host_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the meeting host can end the meeting.' });
    }

    await pool.query(`UPDATE meetings SET status = 'ended', ended_at = NOW() WHERE id = ?`, [rows[0].id]);
    await pool.query(`UPDATE meeting_participants SET left_at = NOW() WHERE meeting_id = ? AND left_at IS NULL`, [
      rows[0].id
    ]);

    const io = req.app.get('io');
    if (io) {
      io.to(`meeting:${code}`).emit('meeting_ended', { meetingCode: code });
    }

    res.json({ ended: true });
  } catch (err) {
    next(err);
  }
};

const { pool } = require('../config/db');

exports.getFriends = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT u.id, u.username, u.status, u.last_seen,
              p.full_name, p.display_name, p.job_title, p.department, p.avatar_url, p.bio,
              f.created_at AS friends_since
       FROM friendships f
       JOIN users u ON u.id = f.friend_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE f.user_id = ?
       ORDER BY u.status = 'online' DESC, p.full_name ASC`,
      [req.user.id]
    );
    res.json({ friends: rows });
  } catch (err) {
    next(err);
  }
};

exports.getRequests = async (req, res, next) => {
  try {
    const [incoming] = await pool.query(
      `SELECT fr.id, fr.sender_id, fr.message, fr.status, fr.created_at,
              u.username, u.status AS user_status,
              p.full_name, p.display_name, p.job_title, p.avatar_url
       FROM friend_requests fr
       JOIN users u ON u.id = fr.sender_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE fr.receiver_id = ? AND fr.status = 'pending'
       ORDER BY fr.created_at DESC`,
      [req.user.id]
    );

    const [outgoing] = await pool.query(
      `SELECT fr.id, fr.receiver_id, fr.message, fr.status, fr.created_at,
              u.username, u.status AS user_status,
              p.full_name, p.display_name, p.job_title, p.avatar_url
       FROM friend_requests fr
       JOIN users u ON u.id = fr.receiver_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE fr.sender_id = ? AND fr.status = 'pending'
       ORDER BY fr.created_at DESC`,
      [req.user.id]
    );

    res.json({ incoming, outgoing });
  } catch (err) {
    next(err);
  }
};

exports.sendRequest = async (req, res, next) => {
  try {
    const { receiverId, message } = req.body;
    const targetId = Number(receiverId);

    if (!targetId || targetId === req.user.id) {
      return res.status(400).json({ error: 'Invalid recipient user.' });
    }

    const [alreadyFriends] = await pool.query(
      'SELECT id FROM friendships WHERE user_id = ? AND friend_id = ? LIMIT 1',
      [req.user.id, targetId]
    );
    if (alreadyFriends.length) {
      return res.status(409).json({ error: 'You are already connected with this user.' });
    }

    const [existing] = await pool.query(
      `SELECT id, status FROM friend_requests
       WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?) LIMIT 1`,
      [req.user.id, targetId, targetId, req.user.id]
    );

    if (existing.length && existing[0].status === 'pending') {
      return res.status(409).json({ error: 'A pending friend request already exists.' });
    }

    let requestId;
    if (existing.length) {
      await pool.query(
        `UPDATE friend_requests SET sender_id = ?, receiver_id = ?, status = 'pending', message = ? WHERE id = ?`,
        [req.user.id, targetId, message || null, existing[0].id]
      );
      requestId = existing[0].id;
    } else {
      const [result] = await pool.query(
        `INSERT INTO friend_requests (sender_id, receiver_id, message) VALUES (?, ?, ?)`,
        [req.user.id, targetId, message || null]
      );
      requestId = result.insertId;
    }

    const actorName = req.user.full_name || req.user.username;
    await pool.query(
      `INSERT INTO notifications (user_id, actor_id, type, title, body, link)
       VALUES (?, ?, 'friend_request', 'New Friend Request', ?, '/friends')`,
      [targetId, req.user.id, `${actorName} sent you a friend request.`]
    );

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${targetId}`).emit('notification', {
        type: 'friend_request',
        title: 'New Friend Request',
        body: `${actorName} sent you a friend request.`
      });
    }

    res.status(201).json({ id: requestId, message: 'Friend request sent.' });
  } catch (err) {
    next(err);
  }
};

exports.respondToRequest = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const requestId = Number(req.params.id);
    const { action } = req.body;

    if (!['accept', 'decline'].includes(action)) {
      return res.status(400).json({ error: 'Action must be accept or decline.' });
    }

    const [rows] = await conn.query(
      `SELECT * FROM friend_requests WHERE id = ? AND receiver_id = ? AND status = 'pending' LIMIT 1`,
      [requestId, req.user.id]
    );
    if (!rows.length) {
      return res.status(404).json({ error: 'Friend request not found or already processed.' });
    }

    const request = rows[0];
    await conn.beginTransaction();

    if (action === 'accept') {
      await conn.query(`UPDATE friend_requests SET status = 'accepted' WHERE id = ?`, [requestId]);
      await conn.query(
        `INSERT IGNORE INTO friendships (user_id, friend_id) VALUES (?, ?), (?, ?)`,
        [request.sender_id, request.receiver_id, request.receiver_id, request.sender_id]
      );

      const actorName = req.user.full_name || req.user.username;
      await conn.query(
        `INSERT INTO notifications (user_id, actor_id, type, title, body, link)
         VALUES (?, ?, 'friend_accepted', 'Friend Request Accepted', ?, '/friends')`,
        [request.sender_id, req.user.id, `${actorName} accepted your friend request.`]
      );

      const io = req.app.get('io');
      if (io) {
        io.to(`user:${request.sender_id}`).emit('notification', {
          type: 'friend_accepted',
          title: 'Friend Request Accepted',
          body: `${actorName} accepted your friend request.`
        });
      }
    } else {
      await conn.query(`UPDATE friend_requests SET status = 'declined' WHERE id = ?`, [requestId]);
    }

    await conn.commit();
    res.json({ message: `Friend request ${action}ed.` });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
};

exports.removeFriend = async (req, res, next) => {
  try {
    const friendId = Number(req.params.friendId);
    await pool.query(
      `DELETE FROM friendships WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)`,
      [req.user.id, friendId, friendId, req.user.id]
    );
    res.json({ message: 'Removed from friends.' });
  } catch (err) {
    next(err);
  }
};

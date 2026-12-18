const { pool } = require('../config/db');

exports.getDashboard = async (req, res, next) => {
  try {
    const userId = req.user.id;

    const [onlineFriends] = await pool.query(
      `SELECT u.id, u.username, u.status, p.full_name, p.display_name, p.job_title, p.avatar_url
       FROM friendships f
       JOIN users u ON u.id = f.friend_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE f.user_id = ? AND u.status IN ('online', 'busy', 'away')
       ORDER BY u.status = 'online' DESC, p.full_name ASC
       LIMIT 12`,
      [userId]
    );

    const [recentConversations] = await pool.query(
      `SELECT c.id, c.type, c.name, c.last_message_at,
              (SELECT m.content FROM messages m WHERE m.conversation_id = c.id AND m.is_deleted = 0 ORDER BY m.created_at DESC LIMIT 1) AS last_message,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id != ? AND m.created_at > cm.last_read_at AND m.is_deleted = 0) AS unread_count
       FROM conversations c
       JOIN conversation_members cm ON cm.conversation_id = c.id
       WHERE cm.user_id = ?
       ORDER BY c.last_message_at DESC
       LIMIT 6`,
      [userId, userId]
    );

    // Enrich direct conversations with peer info
    for (const conv of recentConversations) {
      if (conv.type === 'direct') {
        const [peers] = await pool.query(
          `SELECT u.id, u.username, u.status, p.full_name, p.avatar_url
           FROM conversation_members cm
           JOIN users u ON u.id = cm.user_id
           LEFT JOIN profiles p ON p.user_id = u.id
           WHERE cm.conversation_id = ? AND cm.user_id != ? LIMIT 1`,
          [conv.id, userId]
        );
        conv.peer = peers[0] || null;
      }
    }

    const [recentMeetings] = await pool.query(
      `SELECT m.id, m.meeting_code, m.title, m.meeting_type, m.status, m.started_at, m.ended_at, m.scheduled_at,
              p.full_name AS host_name
       FROM meetings m
       LEFT JOIN profiles p ON p.user_id = m.host_id
       LEFT JOIN meeting_participants mp ON mp.meeting_id = m.id AND mp.user_id = ?
       WHERE (m.host_id = ? OR mp.user_id = ?) AND m.status IN ('active', 'ended')
       GROUP BY m.id
       ORDER BY COALESCE(m.started_at, m.created_at) DESC
       LIMIT 5`,
      [userId, userId, userId]
    );

    const [upcomingMeetings] = await pool.query(
      `SELECT m.id, m.meeting_code, m.title, m.meeting_type, m.status, m.scheduled_at,
              p.full_name AS host_name
       FROM meetings m
       LEFT JOIN profiles p ON p.user_id = m.host_id
       WHERE m.status = 'scheduled' AND (m.host_id = ? OR m.scheduled_at >= NOW())
       ORDER BY m.scheduled_at ASC
       LIMIT 5`,
      [userId]
    );

    const [notifications] = await pool.query(
      `SELECT id, type, title, body, link, is_read, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 6`,
      [userId]
    );

    const [[unreadRow]] = await pool.query(
      `SELECT COUNT(*) AS unread_notifications FROM notifications WHERE user_id = ? AND is_read = 0`,
      [userId]
    );

    const [[counts]] = await pool.query(
      `SELECT
        (SELECT COUNT(*) FROM friendships WHERE user_id = ?) AS friends_count,
        (SELECT COUNT(*) FROM conversation_members WHERE user_id = ?) AS conversations_count,
        (SELECT COUNT(*) FROM attachments WHERE uploader_id = ?) AS files_count,
        (SELECT COUNT(*) FROM meetings WHERE status = 'active') AS active_meetings_count`,
      [userId, userId, userId]
    );

    res.json({
      onlineFriends,
      recentConversations,
      recentMeetings,
      upcomingMeetings,
      notifications,
      unreadNotifications: unreadRow.unread_notifications,
      stats: counts
    });
  } catch (err) {
    next(err);
  }
};

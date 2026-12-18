const { pool } = require('../config/db');

async function isMember(conversationId, userId) {
  const [rows] = await pool.query(
    'SELECT id, role FROM conversation_members WHERE conversation_id = ? AND user_id = ? LIMIT 1',
    [conversationId, userId]
  );
  return rows[0] || null;
}

exports.getConversations = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const [convs] = await pool.query(
      `SELECT c.id, c.type, c.name, c.description, c.avatar_url, c.created_by, c.last_message_at, c.created_at,
              cm.last_read_at,
              (SELECT COUNT(*) FROM messages m
               WHERE m.conversation_id = c.id AND m.sender_id != ? AND m.created_at > cm.last_read_at AND m.is_deleted = 0) AS unread_count
       FROM conversations c
       JOIN conversation_members cm ON cm.conversation_id = c.id
       WHERE cm.user_id = ?
       ORDER BY c.last_message_at DESC`,
      [userId, userId]
    );

    for (const conv of convs) {
      const [members] = await pool.query(
        `SELECT u.id, u.username, u.status, u.last_seen, p.full_name, p.display_name, p.avatar_url, cm.role
         FROM conversation_members cm
         JOIN users u ON u.id = cm.user_id
         LEFT JOIN profiles p ON p.user_id = u.id
         WHERE cm.conversation_id = ?`,
        [conv.id]
      );
      conv.members = members;
      conv.peer = conv.type === 'direct' ? members.find((m) => m.id !== userId) || null : null;

      const [lastMsgs] = await pool.query(
        `SELECT m.id, m.sender_id, m.content, m.message_type, m.created_at, m.is_deleted, p.full_name AS sender_name
         FROM messages m
         LEFT JOIN profiles p ON p.user_id = m.sender_id
         WHERE m.conversation_id = ?
         ORDER BY m.created_at DESC LIMIT 1`,
        [conv.id]
      );
      conv.last_message = lastMsgs[0] || null;
    }

    res.json({ conversations: convs });
  } catch (err) {
    next(err);
  }
};

exports.createConversation = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const userId = req.user.id;
    const { type = 'direct', name, description, memberIds = [] } = req.body;

    const uniqueMembers = [...new Set(memberIds.map(Number).filter((id) => id && id !== userId))];
    if (!uniqueMembers.length) {
      return res.status(400).json({ error: 'Select at least one participant.' });
    }

    if (type === 'direct' && uniqueMembers.length === 1) {
      const targetId = uniqueMembers[0];
      const [existing] = await conn.query(
        `SELECT c.id FROM conversations c
         JOIN conversation_members cm1 ON cm1.conversation_id = c.id AND cm1.user_id = ?
         JOIN conversation_members cm2 ON cm2.conversation_id = c.id AND cm2.user_id = ?
         WHERE c.type = 'direct' LIMIT 1`,
        [userId, targetId]
      );
      if (existing.length) {
        return res.json({ conversationId: existing[0].id, existing: true });
      }
    }

    if (type === 'group' && (!name || !name.trim())) {
      return res.status(400).json({ error: 'Group conversation name is required.' });
    }

    await conn.beginTransaction();
    const [convRes] = await conn.query(
      `INSERT INTO conversations (type, name, description, created_by) VALUES (?, ?, ?, ?)`,
      [type === 'group' ? 'group' : 'direct', type === 'group' ? name.trim() : null, description || null, userId]
    );
    const conversationId = convRes.insertId;

    await conn.query(
      `INSERT INTO conversation_members (conversation_id, user_id, role) VALUES (?, ?, 'admin')`,
      [conversationId, userId]
    );

    for (const memberId of uniqueMembers) {
      await conn.query(
        `INSERT INTO conversation_members (conversation_id, user_id, role) VALUES (?, ?, 'member')`,
        [conversationId, memberId]
      );
    }

    await conn.commit();

    const io = req.app.get('io');
    if (io) {
      for (const memberId of [userId, ...uniqueMembers]) {
        io.to(`user:${memberId}`).emit('conversation_created', { conversationId });
      }
    }

    res.status(201).json({ conversationId, existing: false });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
};

exports.getMessages = async (req, res, next) => {
  try {
    const conversationId = Number(req.params.id);
    const membership = await isMember(conversationId, req.user.id);
    if (!membership) {
      return res.status(403).json({ error: 'You are not a member of this conversation.' });
    }

    const limit = Math.min(Number(req.query.limit) || 60, 100);
    const [rows] = await pool.query(
      `SELECT m.id, m.conversation_id, m.sender_id, m.reply_to_id, m.content, m.message_type,
              m.is_edited, m.is_deleted, m.created_at, m.updated_at,
              u.username AS sender_username, p.full_name AS sender_name, p.avatar_url AS sender_avatar,
              rm.content AS reply_content, rp.full_name AS reply_sender_name
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       LEFT JOIN profiles p ON p.user_id = u.id
       LEFT JOIN messages rm ON rm.id = m.reply_to_id
       LEFT JOIN profiles rp ON rp.user_id = rm.sender_id
       WHERE m.conversation_id = ?
       ORDER BY m.created_at ASC
       LIMIT ?`,
      [conversationId, limit]
    );

    const messageIds = rows.map((r) => r.id);
    let attachmentsMap = {};
    if (messageIds.length) {
      const [atts] = await pool.query(
        `SELECT id, message_id, original_name, mime_type, file_size, file_url
         FROM attachments WHERE message_id IN (?)`,
        [messageIds]
      );
      for (const att of atts) {
        if (!attachmentsMap[att.message_id]) attachmentsMap[att.message_id] = [];
        attachmentsMap[att.message_id].push(att);
      }
    }

    const messages = rows.map((m) => ({
      ...m,
      content: m.is_deleted ? 'This message was deleted.' : m.content,
      attachments: m.is_deleted ? [] : (attachmentsMap[m.id] || [])
    }));

    await pool.query(
      `UPDATE conversation_members SET last_read_at = NOW() WHERE conversation_id = ? AND user_id = ?`,
      [conversationId, req.user.id]
    );

    const [membersRead] = await pool.query(
      `SELECT user_id, last_read_at FROM conversation_members WHERE conversation_id = ?`,
      [conversationId]
    );

    const io = req.app.get('io');
    if (io) {
      io.to(`conv:${conversationId}`).emit('messages_read', {
        conversationId,
        userId: req.user.id,
        readAt: new Date().toISOString()
      });
    }

    res.json({ messages, membersRead });
  } catch (err) {
    next(err);
  }
};

exports.sendMessage = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const conversationId = Number(req.params.id);
    const membership = await isMember(conversationId, req.user.id);
    if (!membership) {
      return res.status(403).json({ error: 'You are not a member of this conversation.' });
    }

    const { content = '', replyToId = null } = req.body;
    const file = req.file;

    if (!content.trim() && !file) {
      return res.status(400).json({ error: 'Message content or attachment is required.' });
    }

    let messageType = 'text';
    if (file) {
      messageType = file.mimetype.startsWith('image/') ? 'image' : 'file';
    }

    await conn.beginTransaction();
    const [msgRes] = await conn.query(
      `INSERT INTO messages (conversation_id, sender_id, reply_to_id, content, message_type)
       VALUES (?, ?, ?, ?, ?)`,
      [conversationId, req.user.id, replyToId ? Number(replyToId) : null, content.trim(), messageType]
    );
    const messageId = msgRes.insertId;

    const attachments = [];
    if (file) {
      const fileUrl = `/uploads/${file.filename}`;
      const [attRes] = await conn.query(
        `INSERT INTO attachments (message_id, uploader_id, original_name, stored_name, mime_type, file_size, file_url, visibility, shared_with_conversation_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'conversation', ?)`,
        [messageId, req.user.id, file.originalname, file.filename, file.mimetype, file.size, fileUrl, conversationId]
      );
      attachments.push({
        id: attRes.insertId,
        message_id: messageId,
        original_name: file.originalname,
        mime_type: file.mimetype,
        file_size: file.size,
        file_url: fileUrl
      });
    }

    await conn.query(`UPDATE conversations SET last_message_at = NOW() WHERE id = ?`, [conversationId]);
    await conn.query(
      `UPDATE conversation_members SET last_read_at = NOW() WHERE conversation_id = ? AND user_id = ?`,
      [conversationId, req.user.id]
    );

    const [rows] = await conn.query(
      `SELECT m.id, m.conversation_id, m.sender_id, m.reply_to_id, m.content, m.message_type,
              m.is_edited, m.is_deleted, m.created_at, m.updated_at,
              u.username AS sender_username, p.full_name AS sender_name, p.avatar_url AS sender_avatar,
              rm.content AS reply_content, rp.full_name AS reply_sender_name
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       LEFT JOIN profiles p ON p.user_id = u.id
       LEFT JOIN messages rm ON rm.id = m.reply_to_id
       LEFT JOIN profiles rp ON rp.user_id = rm.sender_id
       WHERE m.id = ? LIMIT 1`,
      [messageId]
    );

    await conn.commit();

    const fullMessage = { ...rows[0], attachments };
    const io = req.app.get('io');
    if (io) {
      io.to(`conv:${conversationId}`).emit('new_message', fullMessage);
      const [otherMembers] = await pool.query(
        'SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id != ?',
        [conversationId, req.user.id]
      );
      for (const om of otherMembers) {
        io.to(`user:${om.user_id}`).emit('conversation_updated', {
          conversationId,
          lastMessage: fullMessage
        });
      }
    }

    res.status(201).json({ message: fullMessage });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
};

exports.editMessage = async (req, res, next) => {
  try {
    const messageId = Number(req.params.messageId);
    const { content } = req.body;
    if (!content || !content.trim()) {
      return res.status(400).json({ error: 'Message content cannot be empty.' });
    }

    const [rows] = await pool.query('SELECT * FROM messages WHERE id = ? LIMIT 1', [messageId]);
    if (!rows.length) {
      return res.status(404).json({ error: 'Message not found.' });
    }
    if (rows[0].sender_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only edit your own messages.' });
    }
    if (rows[0].is_deleted) {
      return res.status(400).json({ error: 'Cannot edit a deleted message.' });
    }

    await pool.query('UPDATE messages SET content = ?, is_edited = 1 WHERE id = ?', [content.trim(), messageId]);

    const io = req.app.get('io');
    if (io) {
      io.to(`conv:${rows[0].conversation_id}`).emit('message_updated', {
        id: messageId,
        conversation_id: rows[0].conversation_id,
        content: content.trim(),
        is_edited: 1
      });
    }

    res.json({ id: messageId, content: content.trim(), is_edited: 1 });
  } catch (err) {
    next(err);
  }
};

exports.deleteMessage = async (req, res, next) => {
  try {
    const messageId = Number(req.params.messageId);
    const [rows] = await pool.query('SELECT * FROM messages WHERE id = ? LIMIT 1', [messageId]);
    if (!rows.length) {
      return res.status(404).json({ error: 'Message not found.' });
    }
    if (rows[0].sender_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only delete your own messages.' });
    }

    await pool.query('UPDATE messages SET is_deleted = 1, content = "" WHERE id = ?', [messageId]);

    const io = req.app.get('io');
    if (io) {
      io.to(`conv:${rows[0].conversation_id}`).emit('message_deleted', {
        id: messageId,
        conversation_id: rows[0].conversation_id
      });
    }

    res.json({ id: messageId, is_deleted: 1 });
  } catch (err) {
    next(err);
  }
};

exports.searchChat = async (req, res, next) => {
  try {
    const q = (req.query.q || '').trim();
    if (!q) return res.json({ messages: [] });

    const like = `%${q}%`;
    const [rows] = await pool.query(
      `SELECT m.id, m.conversation_id, m.content, m.created_at,
              c.name AS conversation_name, c.type AS conversation_type,
              p.full_name AS sender_name
       FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
       JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = ?
       LEFT JOIN profiles p ON p.user_id = m.sender_id
       WHERE m.is_deleted = 0 AND m.content LIKE ?
       ORDER BY m.created_at DESC
       LIMIT 25`,
      [req.user.id, like]
    );
    res.json({ messages: rows });
  } catch (err) {
    next(err);
  }
};

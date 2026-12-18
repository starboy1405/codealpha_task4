const { pool } = require('../config/db');

exports.getFeed = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const [posts] = await pool.query(
      `SELECT DISTINCT po.*,
              u.username AS author_username, u.status AS author_status,
              p.full_name AS author_name, p.job_title AS author_job_title, p.avatar_url AS author_avatar,
              (SELECT COUNT(*) FROM likes l WHERE l.post_id = po.id) AS likes_count,
              (SELECT COUNT(*) FROM comments c WHERE c.post_id = po.id) AS comments_count,
              EXISTS(SELECT 1 FROM likes l WHERE l.post_id = po.id AND l.user_id = ?) AS liked_by_me,
              sp.content AS shared_content, sp.image_url AS shared_image_url, sp.created_at AS shared_created_at,
              sp_prof.full_name AS shared_author_name, sp_user.username AS shared_author_username
       FROM posts po
       JOIN users u ON u.id = po.user_id
       LEFT JOIN profiles p ON p.user_id = u.id
       LEFT JOIN friendships f ON f.user_id = ? AND f.friend_id = po.user_id
       LEFT JOIN posts sp ON sp.id = po.shared_post_id
       LEFT JOIN users sp_user ON sp_user.id = sp.user_id
       LEFT JOIN profiles sp_prof ON sp_prof.user_id = sp.user_id
       WHERE po.visibility = 'public' OR po.user_id = ? OR f.id IS NOT NULL
       ORDER BY po.created_at DESC
       LIMIT 40`,
      [userId, userId, userId]
    );

    res.json({ posts });
  } catch (err) {
    next(err);
  }
};

exports.createPost = async (req, res, next) => {
  try {
    const { content, visibility = 'public' } = req.body;
    const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;

    if ((!content || !content.trim()) && !imageUrl) {
      return res.status(400).json({ error: 'Post content or an image is required.' });
    }

    const [result] = await pool.query(
      `INSERT INTO posts (user_id, content, image_url, visibility) VALUES (?, ?, ?, ?)`,
      [req.user.id, (content || '').trim(), imageUrl, visibility === 'friends' ? 'friends' : 'public']
    );

    const [rows] = await pool.query(
      `SELECT po.*, u.username AS author_username, u.status AS author_status,
              p.full_name AS author_name, p.job_title AS author_job_title, p.avatar_url AS author_avatar,
              0 AS likes_count, 0 AS comments_count, 0 AS liked_by_me
       FROM posts po
       JOIN users u ON u.id = po.user_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE po.id = ? LIMIT 1`,
      [result.insertId]
    );

    res.status(201).json({ post: rows[0] });
  } catch (err) {
    next(err);
  }
};

exports.deletePost = async (req, res, next) => {
  try {
    const postId = Number(req.params.id);
    const [rows] = await pool.query('SELECT id, user_id FROM posts WHERE id = ? LIMIT 1', [postId]);
    if (!rows.length) {
      return res.status(404).json({ error: 'Post not found.' });
    }
    if (rows[0].user_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only delete your own posts.' });
    }

    await pool.query('DELETE FROM posts WHERE id = ?', [postId]);
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
};

exports.toggleLike = async (req, res, next) => {
  try {
    const postId = Number(req.params.id);
    const [postRows] = await pool.query('SELECT id, user_id FROM posts WHERE id = ? LIMIT 1', [postId]);
    if (!postRows.length) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const [existing] = await pool.query(
      'SELECT id FROM likes WHERE post_id = ? AND user_id = ? LIMIT 1',
      [postId, req.user.id]
    );

    let liked;
    if (existing.length) {
      await pool.query('DELETE FROM likes WHERE id = ?', [existing[0].id]);
      liked = false;
    } else {
      await pool.query('INSERT INTO likes (post_id, user_id) VALUES (?, ?)', [postId, req.user.id]);
      liked = true;

      if (postRows[0].user_id !== req.user.id) {
        const actorName = req.user.full_name || req.user.username;
        await pool.query(
          `INSERT INTO notifications (user_id, actor_id, type, title, body, link)
           VALUES (?, ?, 'like', 'Post Liked', ?, '/feed')`,
          [postRows[0].user_id, req.user.id, `${actorName} liked your post.`]
        );
        const io = req.app.get('io');
        if (io) {
          io.to(`user:${postRows[0].user_id}`).emit('notification', {
            type: 'like',
            title: 'Post Liked',
            body: `${actorName} liked your post.`
          });
        }
      }
    }

    const [[countRow]] = await pool.query('SELECT COUNT(*) AS likes_count FROM likes WHERE post_id = ?', [postId]);
    res.json({ liked, likes_count: countRow.likes_count });
  } catch (err) {
    next(err);
  }
};

exports.getComments = async (req, res, next) => {
  try {
    const postId = Number(req.params.id);
    const [comments] = await pool.query(
      `SELECT c.*, u.username AS author_username, p.full_name AS author_name, p.avatar_url AS author_avatar
       FROM comments c
       JOIN users u ON u.id = c.user_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE c.post_id = ?
       ORDER BY c.created_at ASC`,
      [postId]
    );
    res.json({ comments });
  } catch (err) {
    next(err);
  }
};

exports.addComment = async (req, res, next) => {
  try {
    const postId = Number(req.params.id);
    const { content } = req.body;
    if (!content || !content.trim()) {
      return res.status(400).json({ error: 'Comment cannot be empty.' });
    }

    const [postRows] = await pool.query('SELECT id, user_id FROM posts WHERE id = ? LIMIT 1', [postId]);
    if (!postRows.length) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const [result] = await pool.query(
      'INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)',
      [postId, req.user.id, content.trim()]
    );

    if (postRows[0].user_id !== req.user.id) {
      const actorName = req.user.full_name || req.user.username;
      await pool.query(
        `INSERT INTO notifications (user_id, actor_id, type, title, body, link)
         VALUES (?, ?, 'comment', 'New Comment', ?, '/feed')`,
        [postRows[0].user_id, req.user.id, `${actorName} commented on your post.`]
      );
      const io = req.app.get('io');
      if (io) {
        io.to(`user:${postRows[0].user_id}`).emit('notification', {
          type: 'comment',
          title: 'New Comment',
          body: `${actorName} commented on your post.`
        });
      }
    }

    const [rows] = await pool.query(
      `SELECT c.*, u.username AS author_username, p.full_name AS author_name, p.avatar_url AS author_avatar
       FROM comments c
       JOIN users u ON u.id = c.user_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE c.id = ? LIMIT 1`,
      [result.insertId]
    );

    res.status(201).json({ comment: rows[0] });
  } catch (err) {
    next(err);
  }
};

exports.sharePost = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const postId = Number(req.params.id);
    const { content = '' } = req.body;

    const [postRows] = await conn.query('SELECT id, user_id FROM posts WHERE id = ? LIMIT 1', [postId]);
    if (!postRows.length) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    await conn.beginTransaction();
    await conn.query('UPDATE posts SET shares_count = shares_count + 1 WHERE id = ?', [postId]);
    const [result] = await conn.query(
      `INSERT INTO posts (user_id, content, shared_post_id, visibility) VALUES (?, ?, ?, 'public')`,
      [req.user.id, content.trim() || 'Shared a post', postId]
    );

    if (postRows[0].user_id !== req.user.id) {
      const actorName = req.user.full_name || req.user.username;
      await conn.query(
        `INSERT INTO notifications (user_id, actor_id, type, title, body, link)
         VALUES (?, ?, 'share', 'Post Shared', ?, '/feed')`,
        [postRows[0].user_id, req.user.id, `${actorName} shared your post.`]
      );
    }

    await conn.commit();
    res.status(201).json({ id: result.insertId, message: 'Post shared to your feed.' });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
};

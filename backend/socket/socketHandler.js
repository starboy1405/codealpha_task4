const { pool } = require('../config/db');
const { authenticateSocket } = require('../middleware/auth');

// Map<userId, Set<socketId>>
const onlineUsers = new Map();
// Map<meetingCode, Map<socketId, { userId, username, fullName, avatarUrl, isMuted, isCameraOff, isScreenSharing }>>
const meetingRooms = new Map();

function initSocketServer(io) {
  io.use(authenticateSocket);

  io.on('connection', async (socket) => {
    const user = socket.user;
    const userId = user.id;

    // Join personal notification room
    socket.join(`user:${userId}`);

    // Track online status
    if (!onlineUsers.has(userId)) {
      onlineUsers.set(userId, new Set());
      try {
        await pool.query(`UPDATE users SET status = 'online', last_seen = NOW() WHERE id = ?`, [userId]);
        io.emit('user_status_changed', { userId, status: 'online' });
      } catch (err) {
        console.error('Socket status update error:', err.message);
      }
    }
    onlineUsers.get(userId).add(socket.id);

    // Auto-join user's conversations
    try {
      const [convs] = await pool.query(
        'SELECT conversation_id FROM conversation_members WHERE user_id = ?',
        [userId]
      );
      for (const row of convs) {
        socket.join(`conv:${row.conversation_id}`);
      }
    } catch (err) {
      console.error('Socket join conversations error:', err.message);
    }

    // --- Chat events ---
    socket.on('join_conversation', ({ conversationId }) => {
      if (conversationId) {
        socket.join(`conv:${conversationId}`);
      }
    });

    socket.on('typing_start', ({ conversationId }) => {
      if (conversationId) {
        socket.to(`conv:${conversationId}`).emit('user_typing', {
          conversationId,
          userId,
          fullName: user.full_name || user.username
        });
      }
    });

    socket.on('typing_stop', ({ conversationId }) => {
      if (conversationId) {
        socket.to(`conv:${conversationId}`).emit('user_stop_typing', {
          conversationId,
          userId
        });
      }
    });

    // --- Direct 1-to-1 Call Signaling ---
    socket.on('call_user', ({ targetUserId, callType = 'video', meetingCode }) => {
      io.to(`user:${targetUserId}`).emit('incoming_call', {
        caller: {
          id: userId,
          username: user.username,
          fullName: user.full_name || user.username,
          avatarUrl: user.avatar_url
        },
        callType,
        meetingCode
      });
    });

    socket.on('call_response', ({ targetUserId, accepted, meetingCode }) => {
      io.to(`user:${targetUserId}`).emit('call_response', {
        responderId: userId,
        accepted,
        meetingCode
      });
    });

    // --- WebRTC Meeting & Screen Sharing Signaling ---
    socket.on('join_meeting', ({ meetingCode, isMuted = false, isCameraOff = false }) => {
      if (!meetingCode) return;
      const code = meetingCode.toUpperCase();
      socket.join(`meeting:${code}`);

      if (!meetingRooms.has(code)) {
        meetingRooms.set(code, new Map());
      }
      const room = meetingRooms.get(code);

      const existingPeers = [];
      for (const [peerSocketId, peerInfo] of room.entries()) {
        if (peerSocketId !== socket.id) {
          existingPeers.push({ socketId: peerSocketId, ...peerInfo });
        }
      }

      const selfInfo = {
        userId,
        username: user.username,
        fullName: user.full_name || user.username,
        avatarUrl: user.avatar_url,
        isMuted,
        isCameraOff,
        isScreenSharing: false
      };
      room.set(socket.id, selfInfo);

      // Send existing peers to the newly joined client
      socket.emit('meeting_peers', { peers: existingPeers });

      // Notify existing peers
      socket.to(`meeting:${code}`).emit('peer_joined', {
        socketId: socket.id,
        ...selfInfo
      });
    });

    socket.on('webrtc_offer', ({ targetSocketId, offer, meetingCode }) => {
      io.to(targetSocketId).emit('webrtc_offer', {
        fromSocketId: socket.id,
        offer,
        meetingCode,
        peerInfo: meetingRooms.get(meetingCode?.toUpperCase())?.get(socket.id) || null
      });
    });

    socket.on('webrtc_answer', ({ targetSocketId, answer, meetingCode }) => {
      io.to(targetSocketId).emit('webrtc_answer', {
        fromSocketId: socket.id,
        answer,
        meetingCode
      });
    });

    socket.on('webrtc_ice_candidate', ({ targetSocketId, candidate, meetingCode }) => {
      io.to(targetSocketId).emit('webrtc_ice_candidate', {
        fromSocketId: socket.id,
        candidate,
        meetingCode
      });
    });

    socket.on('meeting_media_state', async ({ meetingCode, isMuted, isCameraOff, isScreenSharing }) => {
      if (!meetingCode) return;
      const code = meetingCode.toUpperCase();
      const room = meetingRooms.get(code);
      if (room && room.has(socket.id)) {
        const current = room.get(socket.id);
        room.set(socket.id, {
          ...current,
          isMuted: isMuted ?? current.isMuted,
          isCameraOff: isCameraOff ?? current.isCameraOff,
          isScreenSharing: isScreenSharing ?? current.isScreenSharing
        });
      }
      socket.to(`meeting:${code}`).emit('peer_media_state', {
        socketId: socket.id,
        userId,
        isMuted,
        isCameraOff,
        isScreenSharing
      });
    });

    socket.on('meeting_chat_message', ({ meetingCode, text }) => {
      if (!meetingCode || !text || !text.trim()) return;
      const code = meetingCode.toUpperCase();
      io.to(`meeting:${code}`).emit('meeting_chat_message', {
        id: `${Date.now()}-${socket.id}`,
        senderId: userId,
        senderName: user.full_name || user.username,
        text: text.trim(),
        createdAt: new Date().toISOString()
      });
    });

    const handleLeaveMeeting = (code) => {
      const upper = code.toUpperCase();
      socket.leave(`meeting:${upper}`);
      const room = meetingRooms.get(upper);
      if (room && room.has(socket.id)) {
        room.delete(socket.id);
        socket.to(`meeting:${upper}`).emit('peer_left', {
          socketId: socket.id,
          userId
        });
        if (room.size === 0) {
          meetingRooms.delete(upper);
        }
      }
    };

    socket.on('leave_meeting', ({ meetingCode }) => {
      if (meetingCode) handleLeaveMeeting(meetingCode);
    });

    // --- Collaborative Whiteboard ---
    socket.on('join_whiteboard', ({ sessionCode }) => {
      if (sessionCode) {
        socket.join(`wb:${sessionCode.toUpperCase()}`);
      }
    });

    socket.on('leave_whiteboard', ({ sessionCode }) => {
      if (sessionCode) {
        socket.leave(`wb:${sessionCode.toUpperCase()}`);
      }
    });

    socket.on('wb_draw', ({ sessionCode, element }) => {
      if (sessionCode && element) {
        socket.to(`wb:${sessionCode.toUpperCase()}`).emit('wb_draw', { element });
      }
    });

    socket.on('wb_clear', async ({ sessionCode }) => {
      if (!sessionCode) return;
      const code = sessionCode.toUpperCase();
      socket.to(`wb:${code}`).emit('wb_clear');
      try {
        await pool.query('UPDATE whiteboard_sessions SET canvas_data = ? WHERE session_code = ?', [
          JSON.stringify([]),
          code
        ]);
      } catch (err) {
        console.error('Whiteboard clear DB error:', err.message);
      }
    });

    socket.on('wb_cursor', ({ sessionCode, x, y }) => {
      if (sessionCode) {
        socket.to(`wb:${sessionCode.toUpperCase()}`).emit('wb_cursor', {
          userId,
          fullName: user.full_name || user.username,
          x,
          y
        });
      }
    });

    // --- Disconnect cleanup ---
    socket.on('disconnect', async () => {
      for (const [code, room] of meetingRooms.entries()) {
        if (room.has(socket.id)) {
          handleLeaveMeeting(code);
        }
      }

      const userSockets = onlineUsers.get(userId);
      if (userSockets) {
        userSockets.delete(socket.id);
        if (userSockets.size === 0) {
          onlineUsers.delete(userId);
          try {
            await pool.query(`UPDATE users SET status = 'offline', last_seen = NOW() WHERE id = ?`, [userId]);
            io.emit('user_status_changed', { userId, status: 'offline' });
          } catch (err) {
            console.error('Socket disconnect status error:', err.message);
          }
        }
      }
    });
  });
}

module.exports = { initSocketServer };

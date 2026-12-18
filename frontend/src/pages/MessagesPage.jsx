import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  Send,
  Paperclip,
  Smile,
  Phone,
  Video,
  Plus,
  Reply,
  Pencil,
  Trash2,
  X,
  Check,
  CheckCheck,
  Download,
  Users,
  MessageSquare
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest, formatFileSize } from '../services/api';
import { getSocket } from '../services/socket';
import Avatar from '../components/Avatar';

const EMOJIS = ['👍', '❤️', '😂', '🎉', '🔥', '👏', '✅', '👀', '🚀', '💯', '😊', '🙏'];

export default function MessagesPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(() => {
    const param = Number(searchParams.get('conv'));
    return param || null;
  });
  const [messages, setMessages] = useState([]);
  const [membersRead, setMembersRead] = useState([]);
  const [typingUsers, setTypingUsers] = useState({});
  const [searchQuery, setSearchQuery] = useState('');
  const [text, setText] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const [editingMsg, setEditingMsg] = useState(null);
  const [editContent, setEditContent] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);

  // New conversation modal
  const [showNewModal, setShowNewModal] = useState(false);
  const [chatType, setChatType] = useState('direct');
  const [groupName, setGroupName] = useState('');
  const [availableUsers, setAvailableUsers] = useState([]);
  const [selectedUserIds, setSelectedUserIds] = useState([]);

  const bottomRef = useRef(null);
  const fileInputRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  const loadConversations = async () => {
    try {
      const data = await apiRequest('/chat/conversations');
      setConversations(data.conversations || []);
      if (!activeConvId && data.conversations?.length) {
        setActiveConvId(data.conversations[0].id);
      }
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  useEffect(() => {
    loadConversations();
  }, []);

  useEffect(() => {
    if (!activeConvId) return;
    apiRequest(`/chat/conversations/${activeConvId}/messages`)
      .then((data) => {
        setMessages(data.messages || []);
        setMembersRead(data.membersRead || []);
        setConversations((prev) =>
          prev.map((c) => (c.id === activeConvId ? { ...c, unread_count: 0 } : c))
        );
      })
      .catch((err) => addToast(err.message, 'error'));

    const socket = getSocket();
    if (socket) {
      socket.emit('join_conversation', { conversationId: activeConvId });
    }
  }, [activeConvId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeConvId]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const onNewMessage = (msg) => {
      if (msg.conversation_id === activeConvId) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
      loadConversations();
    };

    const onUpdated = ({ id, conversation_id, content, is_edited }) => {
      if (conversation_id === activeConvId) {
        setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, content, is_edited } : m)));
      }
    };

    const onDeleted = ({ id, conversation_id }) => {
      if (conversation_id === activeConvId) {
        setMessages((prev) =>
          prev.map((m) => (m.id === id ? { ...m, is_deleted: 1, content: 'This message was deleted.', attachments: [] } : m))
        );
      }
    };

    const onTyping = ({ conversationId, userId, fullName }) => {
      if (conversationId === activeConvId && userId !== user?.id) {
        setTypingUsers((prev) => ({ ...prev, [userId]: fullName }));
      }
    };

    const onStopTyping = ({ conversationId, userId }) => {
      if (conversationId === activeConvId) {
        setTypingUsers((prev) => {
          const next = { ...prev };
          delete next[userId];
          return next;
        });
      }
    };

    const onConvCreated = () => loadConversations();

    const onRead = ({ conversationId, userId, readAt }) => {
      if (conversationId === activeConvId) {
        setMembersRead((prev) =>
          prev.map((mr) => (mr.user_id === userId ? { ...mr, last_read_at: readAt } : mr))
        );
      }
    };

    socket.on('new_message', onNewMessage);
    socket.on('message_updated', onUpdated);
    socket.on('message_deleted', onDeleted);
    socket.on('user_typing', onTyping);
    socket.on('user_stop_typing', onStopTyping);
    socket.on('conversation_created', onConvCreated);
    socket.on('messages_read', onRead);

    return () => {
      socket.off('new_message', onNewMessage);
      socket.off('message_updated', onUpdated);
      socket.off('message_deleted', onDeleted);
      socket.off('user_typing', onTyping);
      socket.off('user_stop_typing', onStopTyping);
      socket.off('conversation_created', onConvCreated);
      socket.off('messages_read', onRead);
    };
  }, [activeConvId, user?.id]);

  const activeConv = conversations.find((c) => c.id === activeConvId) || null;
  const activeTitle = activeConv
    ? activeConv.type === 'group'
      ? activeConv.name
      : activeConv.peer?.full_name || activeConv.peer?.username || 'Direct Message'
    : '';

  const handleTyping = (val) => {
    setText(val);
    const socket = getSocket();
    if (!socket || !activeConvId) return;

    socket.emit('typing_start', { conversationId: activeConvId });
    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit('typing_stop', { conversationId: activeConvId });
    }, 1500);
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!activeConvId) return;
    if (!text.trim() && !selectedFile) return;

    try {
      const formData = new FormData();
      formData.append('content', text.trim());
      if (replyTo) formData.append('replyToId', replyTo.id);
      if (selectedFile) formData.append('file', selectedFile);

      await apiRequest(`/chat/conversations/${activeConvId}/messages`, {
        method: 'POST',
        body: formData
      });

      const socket = getSocket();
      if (socket) socket.emit('typing_stop', { conversationId: activeConvId });

      setText('');
      setSelectedFile(null);
      setReplyTo(null);
      setShowEmoji(false);
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleSaveEdit = async (msgId) => {
    if (!editContent.trim()) return;
    try {
      await apiRequest(`/chat/messages/${msgId}`, {
        method: 'PUT',
        body: JSON.stringify({ content: editContent })
      });
      setEditingMsg(null);
      setEditContent('');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleDeleteMsg = async (msgId) => {
    try {
      await apiRequest(`/chat/messages/${msgId}`, { method: 'DELETE' });
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const openNewChatModal = async () => {
    setShowNewModal(true);
    try {
      const data = await apiRequest('/users/search?limit=30');
      setAvailableUsers(data.users || []);
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const createConversation = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/chat/conversations', {
        method: 'POST',
        body: JSON.stringify({
          type: chatType,
          name: chatType === 'group' ? groupName : null,
          memberIds: selectedUserIds
        })
      });
      setShowNewModal(false);
      setSelectedUserIds([]);
      setGroupName('');
      await loadConversations();
      setActiveConvId(res.conversationId);
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const startCall = async (callType) => {
    if (!activeConv) return;
    try {
      const res = await apiRequest('/meetings', {
        method: 'POST',
        body: JSON.stringify({
          title: `${activeTitle} Call`,
          meeting_type: callType
        })
      });
      const socket = getSocket();
      if (socket && activeConv.peer) {
        socket.emit('call_user', {
          targetUserId: activeConv.peer.id,
          callType,
          meetingCode: res.meeting.meeting_code
        });
      }
      navigate(`/meetings?code=${encodeURIComponent(res.meeting.meeting_code)}`);
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const filteredConversations = conversations.filter((c) => {
    const title = c.type === 'group' ? c.name : c.peer?.full_name || c.peer?.username || '';
    return title.toLowerCase().includes(searchQuery.toLowerCase());
  });

  const typingList = Object.values(typingUsers);

  const isMessageSeen = (msg) => {
    if (msg.sender_id !== user?.id) return false;
    return membersRead.some(
      (mr) => mr.user_id !== user?.id && mr.last_read_at && new Date(mr.last_read_at) >= new Date(msg.created_at)
    );
  };

  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden' }}>
      {/* Left Conversation List */}
      <div
        style={{
          width: 310,
          flexShrink: 0,
          borderRight: '1px solid var(--border-subtle)',
          background: 'var(--bg-surface)',
          display: 'flex',
          flexDirection: 'column'
        }}
      >
        <div style={{ padding: 16, borderBottom: '1px solid var(--border-subtle)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <h2 style={{ fontSize: 17 }}>Messages</h2>
            <button type="button" className="btn btn-primary btn-sm" onClick={openNewChatModal}>
              <Plus size={15} />
              New
            </button>
          </div>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }} />
            <input
              className="input"
              style={{ paddingLeft: 32, fontSize: 13 }}
              placeholder="Search conversations..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {!filteredConversations.length ? (
            <div className="empty-state" style={{ padding: 24 }}>
              <MessageSquare size={24} />
              <span style={{ fontSize: 13 }}>No conversations found</span>
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const title = conv.type === 'group' ? conv.name : conv.peer?.full_name || conv.peer?.username || 'Direct Chat';
              const isActive = conv.id === activeConvId;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setActiveConvId(conv.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-md)',
                    border: 'none',
                    textAlign: 'left',
                    width: '100%',
                    background: isActive ? 'var(--accent-soft)' : 'transparent',
                    color: 'var(--text-primary)'
                  }}
                >
                  <Avatar
                    name={title}
                    src={conv.peer?.avatar_url}
                    size={38}
                    status={conv.type === 'direct' ? conv.peer?.status : undefined}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 600, fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {title}
                      </span>
                      {conv.unread_count > 0 && <span className="nav-badge">{conv.unread_count}</span>}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {conv.last_message?.is_deleted
                        ? 'Message deleted'
                        : conv.last_message?.content || (conv.last_message ? 'Attachment' : 'Start chatting')}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Chat Area */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, background: 'var(--bg-app)' }}>
        {!activeConv ? (
          <div className="empty-state" style={{ flex: 1 }}>
            <MessageSquare size={36} />
            <h3>Select a conversation</h3>
            <p style={{ fontSize: 13 }}>Choose a chat from the sidebar or start a new direct or group conversation.</p>
          </div>
        ) : (
          <>
            {/* Chat Header */}
            <div
              style={{
                padding: '13px 20px',
                background: 'var(--bg-surface)',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Avatar
                  name={activeTitle}
                  src={activeConv.peer?.avatar_url}
                  size={38}
                  status={activeConv.type === 'direct' ? activeConv.peer?.status : undefined}
                />
                <div>
                  <div style={{ fontWeight: 600, fontSize: 15 }}>{activeTitle}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {activeConv.type === 'group'
                      ? `${activeConv.members?.length || 0} members`
                      : activeConv.peer?.status || 'offline'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => startCall('audio')}>
                  <Phone size={15} />
                  Audio Call
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => startCall('video')}>
                  <Video size={15} />
                  Video Call
                </button>
              </div>
            </div>

            {/* Messages Stream */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {messages.map((m) => {
                const mine = m.sender_id === user?.id;
                const seen = isMessageSeen(m);

                return (
                  <div
                    key={m.id}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: mine ? 'flex-end' : 'flex-start'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, maxWidth: '72%' }}>
                      {!mine && <Avatar name={m.sender_name || m.sender_username} src={m.sender_avatar} size={28} />}
                      <div
                        style={{
                          background: mine ? 'var(--accent)' : 'var(--bg-surface)',
                          color: mine ? '#fff' : 'var(--text-primary)',
                          border: mine ? 'none' : '1px solid var(--border-subtle)',
                          borderRadius: 'var(--radius-lg)',
                          padding: '9px 13px',
                          boxShadow: 'var(--shadow-xs)'
                        }}
                      >
                        {!mine && activeConv.type === 'group' && (
                          <div style={{ fontSize: 11.5, fontWeight: 600, marginBottom: 3, opacity: 0.85 }}>
                            {m.sender_name || m.sender_username}
                          </div>
                        )}

                        {m.reply_to_id && !m.is_deleted && (
                          <div
                            style={{
                              fontSize: 11.5,
                              padding: '4px 8px',
                              marginBottom: 6,
                              borderLeft: '2px solid currentColor',
                              opacity: 0.8,
                              background: 'rgba(0,0,0,0.08)',
                              borderRadius: 4
                            }}
                          >
                            <strong>{m.reply_sender_name}</strong>: {m.reply_content || 'Attachment'}
                          </div>
                        )}

                        {editingMsg === m.id ? (
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <input
                              className="input"
                              style={{ padding: '4px 8px', color: 'var(--text-primary)' }}
                              value={editContent}
                              onChange={(e) => setEditContent(e.target.value)}
                            />
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleSaveEdit(m.id)}>
                              Save
                            </button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingMsg(null)}>
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            {m.content && (
                              <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontStyle: m.is_deleted ? 'italic' : 'normal', opacity: m.is_deleted ? 0.75 : 1 }}>
                                {m.content}
                              </div>
                            )}

                            {m.attachments?.map((att) => (
                              <div key={att.id} style={{ marginTop: m.content ? 8 : 0 }}>
                                {att.mime_type?.startsWith('image/') ? (
                                  <a href={att.file_url} target="_blank" rel="noreferrer">
                                    <img
                                      src={att.file_url}
                                      alt={att.original_name}
                                      style={{ maxWidth: 260, maxHeight: 220, borderRadius: 8, display: 'block' }}
                                    />
                                  </a>
                                ) : (
                                  <a
                                    href={att.file_url}
                                    download={att.original_name}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 8,
                                      padding: '7px 10px',
                                      borderRadius: 8,
                                      background: 'rgba(0,0,0,0.12)'
                                    }}
                                  >
                                    <Download size={15} />
                                    <div style={{ fontSize: 12.5 }}>
                                      <div>{att.original_name}</div>
                                      <div style={{ fontSize: 11, opacity: 0.8 }}>{formatFileSize(att.file_size)}</div>
                                    </div>
                                  </a>
                                )}
                              </div>
                            ))}
                          </>
                        )}

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'flex-end',
                            gap: 6,
                            fontSize: 10.5,
                            opacity: 0.75,
                            marginTop: 4
                          }}
                        >
                          {m.is_edited && !m.is_deleted ? <span>edited</span> : null}
                          <span>{new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          {mine && (seen ? <CheckCheck size={13} /> : <Check size={13} />)}
                        </div>
                      </div>
                    </div>

                    {!m.is_deleted && (
                      <div style={{ display: 'flex', gap: 4, marginTop: 2, opacity: 0.65 }}>
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{ border: 'none', padding: 2 }}
                          onClick={() => setReplyTo(m)}
                          title="Reply"
                        >
                          <Reply size={12} />
                        </button>
                        {mine && (
                          <>
                            <button
                              type="button"
                              className="btn-ghost"
                              style={{ border: 'none', padding: 2 }}
                              onClick={() => {
                                setEditingMsg(m.id);
                                setEditContent(m.content || '');
                              }}
                              title="Edit"
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              className="btn-ghost"
                              style={{ border: 'none', padding: 2 }}
                              onClick={() => handleDeleteMsg(m.id)}
                              title="Delete"
                            >
                              <Trash2 size={12} />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {typingList.length > 0 && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', fontStyle: 'italic' }}>
                  {typingList.join(', ')} {typingList.length === 1 ? 'is' : 'are'} typing...
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Composer */}
            <div style={{ padding: '12px 20px', background: 'var(--bg-surface)', borderTop: '1px solid var(--border-subtle)', position: 'relative' }}>
              {replyTo && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '6px 10px',
                    marginBottom: 8,
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-elevated)',
                    fontSize: 12.5
                  }}
                >
                  <span>
                    Replying to <strong>{replyTo.sender_name}</strong>: {replyTo.content || 'Attachment'}
                  </span>
                  <button type="button" className="btn-ghost btn-icon" style={{ padding: 2 }} onClick={() => setReplyTo(null)}>
                    <X size={14} />
                  </button>
                </div>
              )}

              {selectedFile && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '6px 10px',
                    marginBottom: 8,
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--accent-soft)',
                    fontSize: 12.5
                  }}
                >
                  <span>
                    Attachment: <strong>{selectedFile.name}</strong> ({formatFileSize(selectedFile.size)})
                  </span>
                  <button type="button" className="btn-ghost btn-icon" style={{ padding: 2 }} onClick={() => setSelectedFile(null)}>
                    <X size={14} />
                  </button>
                </div>
              )}

              {showEmoji && (
                <div
                  className="card"
                  style={{
                    position: 'absolute',
                    bottom: 68,
                    left: 20,
                    padding: 8,
                    display: 'flex',
                    gap: 4,
                    flexWrap: 'wrap',
                    width: 220,
                    zIndex: 20
                  }}
                >
                  {EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      className="btn-ghost"
                      style={{ border: 'none', fontSize: 18, padding: 4, borderRadius: 6 }}
                      onClick={() => setText((prev) => prev + em)}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}

              <form onSubmit={handleSend} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  ref={fileInputRef}
                  type="file"
                  style={{ display: 'none' }}
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach file or image"
                >
                  <Paperclip size={18} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  onClick={() => setShowEmoji((s) => !s)}
                  title="Insert emoji"
                >
                  <Smile size={18} />
                </button>
                <input
                  className="input"
                  placeholder={`Message ${activeTitle}...`}
                  value={text}
                  onChange={(e) => handleTyping(e.target.value)}
                />
                <button type="submit" className="btn btn-primary">
                  <Send size={16} />
                  Send
                </button>
              </form>
            </div>
          </>
        )}
      </div>

      {/* New Conversation Modal */}
      {showNewModal && (
        <div className="modal-backdrop" onClick={() => setShowNewModal(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <span className="card-title">New Conversation</span>
            </div>
            <form onSubmit={createConversation} className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className={`btn ${chatType === 'direct' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                  onClick={() => setChatType('direct')}
                >
                  Direct Message
                </button>
                <button
                  type="button"
                  className={`btn ${chatType === 'group' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                  onClick={() => setChatType('group')}
                >
                  <Users size={14} />
                  Group Chat
                </button>
              </div>

              {chatType === 'group' && (
                <div className="form-group">
                  <label className="form-label">Group Name</label>
                  <input
                    className="input"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder="Engineering Team"
                    required
                  />
                </div>
              )}

              <div className="form-group">
                <label className="form-label">Select Participants</label>
                <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {availableUsers.map((u) => {
                    const checked = selectedUserIds.includes(u.id);
                    return (
                      <label
                        key={u.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '7px 10px',
                          borderRadius: 'var(--radius-md)',
                          background: 'var(--bg-elevated)',
                          cursor: 'pointer'
                        }}
                      >
                        <input
                          type={chatType === 'direct' ? 'radio' : 'checkbox'}
                          name="participant"
                          checked={checked}
                          onChange={() => {
                            if (chatType === 'direct') {
                              setSelectedUserIds([u.id]);
                            } else {
                              setSelectedUserIds((prev) =>
                                checked ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                              );
                            }
                          }}
                        />
                        <Avatar name={u.full_name || u.username} src={u.avatar_url} size={28} status={u.status} />
                        <span>{u.full_name || u.username}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowNewModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Start Chat
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

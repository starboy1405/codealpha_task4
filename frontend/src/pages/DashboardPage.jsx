import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Video,
  MessageSquare,
  Calendar,
  Bell,
  Users,
  FolderOpen,
  Plus,
  PenTool,
  ArrowRight,
  PhoneCall
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest, formatRelativeTime } from '../services/api';
import Avatar from '../components/Avatar';

export default function DashboardPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showMeetingModal, setShowMeetingModal] = useState(false);
  const [meetingTitle, setMeetingTitle] = useState('');
  const [meetingType, setMeetingType] = useState('video');
  const [creating, setCreating] = useState(false);

  const loadDashboard = async () => {
    try {
      const res = await apiRequest('/dashboard');
      setData(res);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const handleQuickMeeting = async (e) => {
    e.preventDefault();
    if (!meetingTitle.trim()) return;
    setCreating(true);
    try {
      const res = await apiRequest('/meetings', {
        method: 'POST',
        body: JSON.stringify({ title: meetingTitle, meeting_type: meetingType })
      });
      setShowMeetingModal(false);
      setMeetingTitle('');
      navigate(`/meetings?code=${encodeURIComponent(res.meeting.meeting_code)}`);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setCreating(false);
    }
  };

  const startDirectChat = async (friendId) => {
    try {
      const res = await apiRequest('/chat/conversations', {
        method: 'POST',
        body: JSON.stringify({ type: 'direct', memberIds: [friendId] })
      });
      navigate(`/messages?conv=${res.conversationId}`);
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  if (loading) {
    return <div style={{ color: 'var(--text-secondary)' }}>Loading dashboard...</div>;
  }

  const stats = data?.stats || {};

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Welcome back, {user?.full_name || user?.username}</h1>
          <p className="page-subtitle">
            Here is your workspace overview — active teammates, recent conversations, and scheduled sessions.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/whiteboard')}>
            <PenTool size={16} />
            Whiteboard
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setShowMeetingModal(true)}>
            <Video size={16} />
            Create Meeting
          </button>
        </div>
      </div>

      {/* Stat Strip */}
      <div className="dashboard-grid" style={{ marginBottom: 18 }}>
        {[
          { label: 'Connected Friends', value: stats.friends_count || 0, icon: Users, to: '/friends' },
          { label: 'Conversations', value: stats.conversations_count || 0, icon: MessageSquare, to: '/messages' },
          { label: 'Active Meetings', value: stats.active_meetings_count || 0, icon: Video, to: '/meetings' },
          { label: 'Shared Files', value: stats.files_count || 0, icon: FolderOpen, to: '/files' }
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="card col-span-3"
              style={{ padding: 18, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
              onClick={() => navigate(item.to)}
            >
              <div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', fontWeight: 500 }}>{item.label}</div>
                <div style={{ fontSize: 26, fontWeight: 700, fontFamily: 'var(--font-display)', marginTop: 4 }}>
                  {item.value}
                </div>
              </div>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--accent-soft)',
                  color: 'var(--accent)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <Icon size={20} />
              </div>
            </div>
          );
        })}
      </div>

      <div className="dashboard-grid">
        {/* Online Friends */}
        <div className="card col-span-4">
          <div className="card-header">
            <span className="card-title">Online Friends</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/friends')}>
              View all
            </button>
          </div>
          <div className="card-body" style={{ padding: 12 }}>
            {!data?.onlineFriends?.length ? (
              <div className="empty-state" style={{ padding: '24px 12px' }}>
                <Users size={26} />
                <span>No friends currently online</span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/friends')}>
                  Find People
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {data.onlineFriends.map((f) => (
                  <div
                    key={f.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--bg-elevated)'
                    }}
                  >
                    <Avatar name={f.full_name || f.username} src={f.avatar_url} size={34} status={f.status} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {f.full_name || f.username}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{f.job_title || f.status}</div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={() => startDirectChat(f.id)}
                      title="Send message"
                    >
                      <MessageSquare size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Recent Conversations */}
        <div className="card col-span-4">
          <div className="card-header">
            <span className="card-title">Recent Conversations</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/messages')}>
              Open Chat
            </button>
          </div>
          <div className="card-body" style={{ padding: 12 }}>
            {!data?.recentConversations?.length ? (
              <div className="empty-state" style={{ padding: '24px 12px' }}>
                <MessageSquare size={26} />
                <span>No recent messages yet</span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/messages')}>
                  Start a Conversation
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {data.recentConversations.map((c) => {
                  const title = c.type === 'group' ? c.name : c.peer?.full_name || c.peer?.username || 'Direct Message';
                  return (
                    <div
                      key={c.id}
                      onClick={() => navigate(`/messages?conv=${c.id}`)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '9px 10px',
                        borderRadius: 'var(--radius-md)',
                        cursor: 'pointer',
                        background: 'var(--bg-elevated)'
                      }}
                    >
                      <Avatar
                        name={title}
                        src={c.peer?.avatar_url}
                        size={34}
                        status={c.type === 'direct' ? c.peer?.status : undefined}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontWeight: 600, fontSize: 13.5 }}>{title}</span>
                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {formatRelativeTime(c.last_message_at)}
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {c.last_message || 'No messages yet'}
                        </div>
                      </div>
                      {c.unread_count > 0 && <span className="nav-badge">{c.unread_count}</span>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Notifications */}
        <div className="card col-span-4">
          <div className="card-header">
            <span className="card-title">Notifications</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/notifications')}>
              All ({data?.unreadNotifications || 0})
            </button>
          </div>
          <div className="card-body" style={{ padding: 12 }}>
            {!data?.notifications?.length ? (
              <div className="empty-state" style={{ padding: '24px 12px' }}>
                <Bell size={26} />
                <span>You are all caught up</span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {data.notifications.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => n.link && navigate(n.link)}
                    style={{
                      padding: '9px 11px',
                      borderRadius: 'var(--radius-md)',
                      background: n.is_read ? 'transparent' : 'var(--accent-soft)',
                      border: '1px solid var(--border-subtle)',
                      cursor: n.link ? 'pointer' : 'default'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 600 }}>
                      <span>{n.title}</span>
                      <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>{formatRelativeTime(n.created_at)}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>{n.body}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Recent Calls & Meetings */}
        <div className="card col-span-6">
          <div className="card-header">
            <span className="card-title">Recent Calls & Meetings</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/meetings')}>
              Meetings Hub <ArrowRight size={14} />
            </button>
          </div>
          <div className="card-body" style={{ padding: 12 }}>
            {!data?.recentMeetings?.length ? (
              <div className="empty-state" style={{ padding: '24px 12px' }}>
                <PhoneCall size={26} />
                <span>No recent calls or meetings</span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {data.recentMeetings.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--bg-elevated)'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>{m.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        Code: {m.meeting_code} · Host: {m.host_name}
                      </div>
                    </div>
                    {m.status === 'active' ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => navigate(`/meetings?code=${encodeURIComponent(m.meeting_code)}`)}
                      >
                        Join
                      </button>
                    ) : (
                      <span className="badge badge-accent">Ended</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Upcoming Meetings */}
        <div className="card col-span-6">
          <div className="card-header">
            <span className="card-title">Upcoming Scheduled Meetings</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/meetings')}>
              Schedule
            </button>
          </div>
          <div className="card-body" style={{ padding: 12 }}>
            {!data?.upcomingMeetings?.length ? (
              <div className="empty-state" style={{ padding: '24px 12px' }}>
                <Calendar size={26} />
                <span>No upcoming scheduled meetings</span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {data.upcomingMeetings.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--bg-elevated)'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>{m.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {m.scheduled_at ? new Date(m.scheduled_at).toLocaleString() : 'Scheduled'} · {m.meeting_code}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => navigate(`/meetings?code=${encodeURIComponent(m.meeting_code)}`)}
                    >
                      Start
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Quick Create Meeting Modal */}
      {showMeetingModal && (
        <div className="modal-backdrop" onClick={() => setShowMeetingModal(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <span className="card-title">Create Instant Meeting</span>
            </div>
            <form onSubmit={handleQuickMeeting} className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-group">
                <label className="form-label">Meeting Title</label>
                <input
                  className="input"
                  value={meetingTitle}
                  onChange={(e) => setMeetingTitle(e.target.value)}
                  placeholder="Weekly Product Sync"
                  required
                  autoFocus
                />
              </div>
              <div className="form-group">
                <label className="form-label">Session Type</label>
                <select className="select" value={meetingType} onChange={(e) => setMeetingType(e.target.value)}>
                  <option value="video">Video Conference</option>
                  <option value="audio">Audio Call</option>
                  <option value="screenshare">Screen Sharing Session</option>
                </select>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowMeetingModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={creating}>
                  <Plus size={16} />
                  {creating ? 'Creating...' : 'Start Now'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

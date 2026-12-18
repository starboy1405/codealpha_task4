import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { apiRequest, formatRelativeTime } from '../services/api';

export default function NotificationsPage() {
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const data = await apiRequest('/notifications');
      setNotifications(data.notifications || []);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (n) => {
    if (!n.is_read) {
      await apiRequest(`/notifications/${n.id}/read`, { method: 'PATCH' }).catch(() => {});
      setNotifications((prev) => prev.map((item) => (item.id === n.id ? { ...item, is_read: 1 } : item)));
    }
    if (n.link) navigate(n.link);
  };

  const markAll = async () => {
    try {
      await apiRequest('/notifications/read-all', { method: 'PATCH' });
      setNotifications((prev) => prev.map((item) => ({ ...item, is_read: 1 })));
      addToast('All notifications marked as read', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div style={{ maxWidth: 760, margin: '0 auto' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Notifications</h1>
          <p className="page-subtitle">Stay informed on messages, friend requests, meetings, and activity.</p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={markAll}>
          <CheckCheck size={15} />
          Mark all read
        </button>
      </div>

      <div className="card">
        <div className="card-body" style={{ padding: 14 }}>
          {loading ? (
            <div style={{ padding: 20, color: 'var(--text-secondary)' }}>Loading notifications...</div>
          ) : !notifications.length ? (
            <div className="empty-state">
              <Bell size={32} />
              <span>No notifications yet</span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => markRead(n)}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 'var(--radius-md)',
                    background: n.is_read ? 'var(--bg-elevated)' : 'var(--accent-soft)',
                    border: '1px solid var(--border-subtle)',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{n.title}</div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>{n.body}</div>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {formatRelativeTime(n.created_at)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserPlus, UserCheck, UserX, MessageSquare, Search, Users } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../services/api';
import Avatar from '../components/Avatar';

export default function FriendsPage() {
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState('friends'); // friends | requests | discover
  const [friends, setFriends] = useState([]);
  const [requests, setRequests] = useState({ incoming: [], outgoing: [] });
  const [discoverUsers, setDiscoverUsers] = useState([]);
  const [query, setQuery] = useState('');

  const loadAll = async () => {
    try {
      const [fData, rData, uData] = await Promise.all([
        apiRequest('/friends'),
        apiRequest('/friends/requests'),
        apiRequest(`/users/search?q=${encodeURIComponent(query)}`)
      ]);
      setFriends(fData.friends || []);
      setRequests({ incoming: rData.incoming || [], outgoing: rData.outgoing || [] });
      setDiscoverUsers(uData.users || []);
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const searchPeople = async (e) => {
    e.preventDefault();
    try {
      const data = await apiRequest(`/users/search?q=${encodeURIComponent(query)}`);
      setDiscoverUsers(data.users || []);
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const sendRequest = async (receiverId) => {
    try {
      await apiRequest('/friends/request', {
        method: 'POST',
        body: JSON.stringify({ receiverId })
      });
      addToast('Friend request sent', 'success');
      loadAll();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const respond = async (requestId, action) => {
    try {
      await apiRequest(`/friends/requests/${requestId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action })
      });
      addToast(`Friend request ${action}ed`, 'success');
      loadAll();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const removeFriend = async (friendId) => {
    try {
      await apiRequest(`/friends/${friendId}`, { method: 'DELETE' });
      addToast('Friend removed', 'info');
      loadAll();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const openChat = async (friendId) => {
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

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Friends & Connections</h1>
          <p className="page-subtitle">Manage your network, respond to requests, and connect with teammates.</p>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'friends' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setTab('friends')}
          >
            My Friends ({friends.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'requests' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setTab('requests')}
          >
            Requests ({requests.incoming.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'discover' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setTab('discover')}
          >
            Find People
          </button>
        </div>
      </div>

      {tab === 'friends' && (
        <div className="dashboard-grid">
          {!friends.length ? (
            <div className="card col-span-12">
              <div className="empty-state">
                <Users size={32} />
                <span>You haven&apos;t added any friends yet.</span>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab('discover')}>
                  Discover People
                </button>
              </div>
            </div>
          ) : (
            friends.map((f) => (
              <div key={f.id} className="card col-span-4" style={{ padding: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                  <Avatar name={f.full_name || f.username} src={f.avatar_url} size={46} status={f.status} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 15 }}>{f.full_name || f.username}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      @{f.username} · {f.job_title || f.status}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={() => openChat(f.id)}>
                    <MessageSquare size={14} />
                    Message
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => removeFriend(f.id)}>
                    <UserX size={14} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'requests' && (
        <div className="dashboard-grid">
          <div className="card col-span-6">
            <div className="card-header">
              <span className="card-title">Incoming Requests ({requests.incoming.length})</span>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {!requests.incoming.length ? (
                <div className="empty-state" style={{ padding: 20 }}>No pending incoming requests</div>
              ) : (
                requests.incoming.map((r) => (
                  <div
                    key={r.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: 10,
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--bg-elevated)'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <Avatar name={r.full_name || r.username} src={r.avatar_url} size={36} status={r.user_status} />
                      <div>
                        <div style={{ fontWeight: 600 }}>{r.full_name || r.username}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>@{r.username}</div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => respond(r.id, 'accept')}>
                        <UserCheck size={14} />
                        Accept
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => respond(r.id, 'decline')}>
                        Decline
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="card col-span-6">
            <div className="card-header">
              <span className="card-title">Sent Requests ({requests.outgoing.length})</span>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {!requests.outgoing.length ? (
                <div className="empty-state" style={{ padding: 20 }}>No outgoing requests</div>
              ) : (
                requests.outgoing.map((r) => (
                  <div
                    key={r.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: 10,
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--bg-elevated)'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <Avatar name={r.full_name || r.username} src={r.avatar_url} size={36} />
                      <div>
                        <div style={{ fontWeight: 600 }}>{r.full_name || r.username}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>@{r.username}</div>
                      </div>
                    </div>
                    <span className="badge badge-warning">Pending</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'discover' && (
        <div className="card">
          <div className="card-header">
            <form onSubmit={searchPeople} style={{ display: 'flex', gap: 8, width: '100%', maxWidth: 420 }}>
              <div style={{ position: 'relative', flex: 1 }}>
                <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }} />
                <input
                  className="input"
                  style={{ paddingLeft: 32 }}
                  placeholder="Search by name, username, or role..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary btn-sm">
                Search
              </button>
            </form>
          </div>
          <div className="card-body">
            <div className="dashboard-grid">
              {discoverUsers.map((u) => (
                <div key={u.id} className="col-span-4" style={{ padding: 14, borderRadius: 'var(--radius-md)', background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                    <Avatar name={u.full_name || u.username} src={u.avatar_url} size={40} status={u.status} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600 }}>{u.full_name || u.username}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{u.job_title || `@${u.username}`}</div>
                    </div>
                  </div>
                  {u.is_friend ? (
                    <button type="button" className="btn btn-secondary btn-sm" style={{ width: '100%' }} onClick={() => openChat(u.id)}>
                      <MessageSquare size={14} />
                      Message
                    </button>
                  ) : u.outgoing_request_status === 'pending' ? (
                    <button type="button" className="btn btn-secondary btn-sm" style={{ width: '100%' }} disabled>
                      Request Sent
                    </button>
                  ) : (
                    <button type="button" className="btn btn-primary btn-sm" style={{ width: '100%' }} onClick={() => sendRequest(u.id)}>
                      <UserPlus size={14} />
                      Add Friend
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

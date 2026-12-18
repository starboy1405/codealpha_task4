import { useRef, useState } from 'react';
import { Camera, Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../services/api';
import Avatar from '../components/Avatar';

const COVER_COLORS = ['#2563eb', '#0891b2', '#059669', '#4f46e5', '#7c3aed', '#be123c', '#334155'];

export default function ProfilePage() {
  const { user, setUser } = useAuth();
  const { addToast } = useToast();
  const fileRef = useRef(null);

  const [form, setForm] = useState({
    full_name: user?.full_name || '',
    display_name: user?.display_name || '',
    job_title: user?.job_title || '',
    department: user?.department || '',
    location: user?.location || '',
    phone: user?.phone || '',
    bio: user?.bio || '',
    cover_color: user?.cover_color || '#2563eb'
  });
  const [saving, setSaving] = useState(false);

  const update = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const formData = new FormData();
      formData.append('avatar', file);
      const res = await apiRequest('/users/avatar', { method: 'POST', body: formData });
      setUser((u) => ({ ...u, avatar_url: res.avatar_url }));
      addToast('Profile picture updated', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest('/users/profile', {
        method: 'PUT',
        body: JSON.stringify(form)
      });
      setUser(res.user);
      addToast('Profile saved', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: 820, margin: '0 auto' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">My Profile</h1>
          <p className="page-subtitle">Manage your public profile card and contact information.</p>
        </div>
      </div>

      <div className="card" style={{ overflow: 'hidden', marginBottom: 20 }}>
        <div style={{ height: 110, background: form.cover_color }} />
        <div className="card-body" style={{ paddingTop: 0 }}>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: -38, marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16 }}>
              <div style={{ position: 'relative', border: '4px solid var(--bg-surface)', borderRadius: '50%' }}>
                <Avatar name={user?.full_name || user?.username} src={user?.avatar_url} size={84} status={user?.status} />
                <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleAvatarUpload} />
                <button
                  type="button"
                  className="btn btn-secondary btn-icon"
                  style={{ position: 'absolute', bottom: 0, right: 0, borderRadius: '50%', padding: 6 }}
                  onClick={() => fileRef.current?.click()}
                  title="Change profile photo"
                >
                  <Camera size={14} />
                </button>
              </div>
              <div style={{ paddingBottom: 4 }}>
                <h2 style={{ fontSize: 19 }}>{form.full_name || user?.username}</h2>
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  @{user?.username} · {user?.email}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', marginRight: 4 }}>Banner:</span>
              {COVER_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, cover_color: c }))}
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    background: c,
                    border: form.cover_color === c ? '2px solid var(--text-primary)' : 'none'
                  }}
                />
              ))}
            </div>
          </div>

          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input className="input" value={form.full_name} onChange={update('full_name')} required />
              </div>
              <div className="form-group">
                <label className="form-label">Display Name</label>
                <input className="input" value={form.display_name} onChange={update('display_name')} />
              </div>
              <div className="form-group">
                <label className="form-label">Job Title</label>
                <input className="input" value={form.job_title} onChange={update('job_title')} placeholder="Senior Engineer" />
              </div>
              <div className="form-group">
                <label className="form-label">Department</label>
                <input className="input" value={form.department} onChange={update('department')} placeholder="Product & Engineering" />
              </div>
              <div className="form-group">
                <label className="form-label">Location</label>
                <input className="input" value={form.location} onChange={update('location')} placeholder="San Francisco, CA" />
              </div>
              <div className="form-group">
                <label className="form-label">Phone</label>
                <input className="input" value={form.phone} onChange={update('phone')} placeholder="+1 (555) 000-0000" />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Bio</label>
              <textarea
                className="textarea"
                rows={3}
                value={form.bio}
                onChange={update('bio')}
                placeholder="Tell your team a little about your role and expertise..."
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <Save size={16} />
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

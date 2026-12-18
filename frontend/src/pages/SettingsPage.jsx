import { useState } from 'react';
import { Sun, Moon, Shield, Bell, Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../services/api';

export default function SettingsPage() {
  const { user, setUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const { addToast } = useToast();

  const [status, setStatus] = useState(user?.status || 'online');
  const [notificationsEnabled, setNotificationsEnabled] = useState(Boolean(user?.notifications_enabled ?? 1));
  const [soundEnabled, setSoundEnabled] = useState(Boolean(user?.sound_enabled ?? 1));
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const savePreferences = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest('/auth/settings', {
        method: 'PUT',
        body: JSON.stringify({
          theme_preference: theme,
          status,
          notifications_enabled: notificationsEnabled,
          sound_enabled: soundEnabled
        })
      });
      setUser(res.user);
      addToast('Preferences saved', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/auth/settings', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword })
      });
      setCurrentPassword('');
      setNewPassword('');
      addToast('Password updated successfully', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: 740, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">Customize your appearance, availability, notifications, and security.</p>
        </div>
      </div>

      {/* Appearance & Presence */}
      <form onSubmit={savePreferences} className="card">
        <div className="card-header">
          <span className="card-title">Appearance & Availability</span>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="form-group">
            <label className="form-label">Theme</label>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className={`btn ${theme === 'light' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setTheme('light')}
              >
                <Sun size={16} />
                Light Mode
              </button>
              <button
                type="button"
                className={`btn ${theme === 'dark' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setTheme('dark')}
              >
                <Moon size={16} />
                Dark Mode
              </button>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Online Status</label>
            <select className="select" style={{ maxWidth: 240 }} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="online">Online</option>
              <option value="away">Away</option>
              <option value="busy">Busy / Do Not Disturb</option>
              <option value="offline">Appear Offline</option>
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={notificationsEnabled}
                onChange={(e) => setNotificationsEnabled(e.target.checked)}
              />
              <Bell size={16} />
              <span>Enable desktop & real-time notifications</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={(e) => setSoundEnabled(e.target.checked)}
              />
              <span>Enable notification & call ringtone sounds</span>
            </label>
          </div>

          <div>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Save size={15} />
              Save Preferences
            </button>
          </div>
        </div>
      </form>

      {/* Password Security */}
      <form onSubmit={changePassword} className="card">
        <div className="card-header">
          <span className="card-title">
            <Shield size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
            Security & Password
          </span>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-group">
            <label className="form-label">Current Password</label>
            <input
              className="input"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">New Password</label>
            <input
              className="input"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min. 8 characters"
              required
            />
          </div>
          <div>
            <button type="submit" className="btn btn-secondary" disabled={saving}>
              Update Password
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

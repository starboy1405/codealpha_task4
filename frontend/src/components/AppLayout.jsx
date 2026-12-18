import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  MessageSquare,
  Users,
  Video,
  MonitorUp,
  PenTool,
  Newspaper,
  Bell,
  Settings,
  UserCircle,
  LogOut,
  Menu,
  X,
  Sun,
  Moon,
  FolderOpen
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../services/api';
import { getSocket } from '../services/socket';
import Avatar from './Avatar';
import IncomingCallModal from './IncomingCallModal';

export default function AppLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [unreadNotifs, setUnreadNotifs] = useState(0);

  const isFlushPage = location.pathname.startsWith('/messages') || location.pathname.startsWith('/whiteboard');

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    apiRequest('/notifications')
      .then((data) => setUnreadNotifs(data.unreadCount || 0))
      .catch(() => {});
  }, [location.pathname]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const onNotif = (notif) => {
      setUnreadNotifs((c) => c + 1);
      addToast(`${notif.title}: ${notif.body}`, 'info');
    };

    socket.on('notification', onNotif);
    return () => {
      socket.off('notification', onNotif);
    };
  }, [addToast]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/messages', label: 'Messages', icon: MessageSquare },
    { to: '/friends', label: 'Friends', icon: Users },
    { to: '/meetings', label: 'Video Meetings', icon: Video },
    { to: '/screen-share', label: 'Screen Sharing', icon: MonitorUp },
    { to: '/whiteboard', label: 'Whiteboard', icon: PenTool },
    { to: '/feed', label: 'Social Feed', icon: Newspaper },
    { to: '/files', label: 'Shared Files', icon: FolderOpen },
    { to: '/notifications', label: 'Notifications', icon: Bell, badge: unreadNotifs },
    { to: '/settings', label: 'Settings', icon: Settings },
    { to: '/profile', label: 'My Profile', icon: UserCircle }
  ];

  return (
    <div className="app-shell">
      <div
        className={`sidebar-overlay ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <img
            src="/nexora-icon.jpg"
            alt="Nexora"
            style={{ width: 36, height: 36, borderRadius: 9, objectFit: 'cover', flexShrink: 0 }}
          />
          <div className="brand-text">
            <span className="brand-name">Nexora</span>
            <span className="brand-sub">Team Workspace</span>
          </div>
          <button
            type="button"
            className="btn-ghost btn-icon"
            style={{ marginLeft: 'auto' }}
            onClick={toggleTheme}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <div className="nav-section-label">Workspace</div>
          {navItems.slice(0, 8).map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                <Icon size={17} />
                <span>{item.label}</span>
                {item.badge > 0 && <span className="nav-badge">{item.badge}</span>}
              </NavLink>
            );
          })}

          <div className="nav-section-label" style={{ marginTop: 8 }}>Account</div>
          {navItems.slice(8).map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                <Icon size={17} />
                <span>{item.label}</span>
                {item.badge > 0 && <span className="nav-badge">{item.badge}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user-card">
            <Avatar
              name={user?.full_name || user?.username}
              src={user?.avatar_url}
              size={34}
              status={user?.status || 'online'}
            />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user?.full_name || user?.username}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                @{user?.username}
              </div>
            </div>
          </div>

          <button type="button" className="nav-item danger" onClick={handleLogout}>
            <LogOut size={17} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="mobile-topbar">
          <button
            type="button"
            className="btn-ghost btn-icon"
            onClick={() => setSidebarOpen((o) => !o)}
            aria-label="Toggle menu"
          >
            {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 16 }}>
            Nexora
          </span>
          <button type="button" className="btn-ghost btn-icon" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </header>

        <main className={`page-content ${isFlushPage ? 'flush' : ''}`}>
          <Outlet />
        </main>
      </div>

      <IncomingCallModal />
    </div>
  );
}

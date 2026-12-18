import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function RegisterPage() {
  const [form, setForm] = useState({
    full_name: '',
    username: '',
    email: '',
    job_title: '',
    password: '',
    confirmPassword: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const { register } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const update = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirmPassword) {
      return setError('Passwords do not match.');
    }
    setSubmitting(true);
    try {
      await register({
        full_name: form.full_name,
        username: form.username,
        email: form.email,
        job_title: form.job_title,
        password: form.password
      });
      addToast('Account created successfully', 'success');
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: 460 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
          <img
            src="/nexora-icon.jpg"
            alt="Nexora"
            style={{ width: 40, height: 40, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
          />
          <div>
            <h1 style={{ fontSize: 20 }}>Create your Nexora account</h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: 13 }}>
              Set up your profile to start collaborating
            </p>
          </div>
        </div>

        {error && (
          <div
            style={{
              background: 'var(--danger-soft)',
              color: 'var(--danger)',
              padding: '10px 12px',
              borderRadius: 'var(--radius-md)',
              fontSize: 13,
              marginBottom: 16
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
          <div className="form-group">
            <label className="form-label">Full Name</label>
            <input
              className="input"
              value={form.full_name}
              onChange={update('full_name')}
              placeholder="Alex Morgan"
              required
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="form-group">
              <label className="form-label">Username</label>
              <input
                className="input"
                value={form.username}
                onChange={update('username')}
                placeholder="alexmorgan"
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Role / Title</label>
              <input
                className="input"
                value={form.job_title}
                onChange={update('job_title')}
                placeholder="Product Designer"
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Work or Personal Email</label>
            <input
              className="input"
              type="email"
              value={form.email}
              onChange={update('email')}
              placeholder="alex@company.com"
              required
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="form-group">
              <label className="form-label">Password</label>
              <input
                className="input"
                type="password"
                value={form.password}
                onChange={update('password')}
                placeholder="Min. 8 characters"
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Confirm Password</label>
              <input
                className="input"
                type="password"
                value={form.confirmPassword}
                onChange={update('confirmPassword')}
                placeholder="Repeat password"
                required
              />
            </div>
          </div>

          <button type="submit" className="btn btn-primary" disabled={submitting} style={{ marginTop: 6 }}>
            <UserPlus size={16} />
            {submitting ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>

        <p style={{ textAlign: 'center', marginTop: 18, fontSize: 13, color: 'var(--text-secondary)' }}>
          Already have an account?{' '}
          <Link to="/login" style={{ color: 'var(--accent)', fontWeight: 600 }}>
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

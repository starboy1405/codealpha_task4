const PALETTE = ['#2563eb', '#0891b2', '#059669', '#7c3aed', '#d97706', '#dc2626', '#4f46e5'];

function getColor(name = '') {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

function getInitials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function Avatar({ name, src, size = 36, status }) {
  const bg = getColor(name || 'User');
  const dotSize = Math.max(8, Math.round(size * 0.28));

  return (
    <div className="avatar-wrap" style={{ width: size, height: size }}>
      {src ? (
        <img
          src={src}
          alt={name || 'Avatar'}
          className="avatar"
          style={{ width: size, height: size }}
        />
      ) : (
        <div
          className="avatar"
          style={{
            width: size,
            height: size,
            backgroundColor: bg,
            fontSize: Math.max(11, Math.round(size * 0.36))
          }}
        >
          {getInitials(name)}
        </div>
      )}
      {status && (
        <span
          className={`status-dot status-${status}`}
          style={{ width: dotSize, height: dotSize }}
          title={status}
        />
      )}
    </div>
  );
}

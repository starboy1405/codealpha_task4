import { useEffect, useRef, useState } from 'react';
import { Upload, Download, Trash2, FileText, Image as ImageIcon, Shield, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest, formatFileSize, formatRelativeTime } from '../services/api';

export default function FilesPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [visibility, setVisibility] = useState('friends');
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);

  const loadFiles = async () => {
    try {
      const data = await apiRequest('/files');
      setFiles(data.files || []);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFiles();
  }, []);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('visibility', visibility);
      await apiRequest('/files/upload', { method: 'POST', body: formData });
      addToast('File uploaded securely', 'success');
      loadFiles();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDownload = async (file) => {
    try {
      const token = localStorage.getItem('circlenet_token');
      const res = await fetch(`/api/files/${file.id}/download`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Download failed or unauthorized');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.original_name;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handlePermissionChange = async (fileId, newVis) => {
    try {
      await apiRequest(`/files/${fileId}/permissions`, {
        method: 'PATCH',
        body: JSON.stringify({ visibility: newVis })
      });
      setFiles((prev) => prev.map((f) => (f.id === fileId ? { ...f, visibility: newVis } : f)));
      addToast('Permissions updated', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleDelete = async (fileId) => {
    try {
      await apiRequest(`/files/${fileId}`, { method: 'DELETE' });
      setFiles((prev) => prev.filter((f) => f.id !== fileId));
      addToast('File deleted', 'info');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const filtered = files.filter((f) =>
    f.original_name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Shared Files</h1>
          <p className="page-subtitle">Upload, manage sharing permissions, and download team files securely.</p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            className="select"
            style={{ width: 150 }}
            value={visibility}
            onChange={(e) => setVisibility(e.target.value)}
            aria-label="Default upload permission"
          >
            <option value="private">Private (Only me)</option>
            <option value="friends">Friends</option>
            <option value="public">Public (Workspace)</option>
          </select>
          <input ref={fileRef} type="file" style={{ display: 'none' }} onChange={handleUpload} />
          <button type="button" className="btn btn-primary" onClick={() => fileRef.current?.click()} disabled={uploading}>
            <Upload size={16} />
            {uploading ? 'Uploading...' : 'Upload File'}
          </button>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div style={{ position: 'relative', width: 280 }}>
            <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }} />
            <input
              className="input"
              style={{ paddingLeft: 32 }}
              placeholder="Filter files by name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{filtered.length} files</span>
        </div>

        <div className="card-body" style={{ padding: 0, overflowX: 'auto' }}>
          {loading ? (
            <div style={{ padding: 24, color: 'var(--text-secondary)' }}>Loading files...</div>
          ) : !filtered.length ? (
            <div className="empty-state">
              <FileText size={32} />
              <span>No shared files yet</span>
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: 12, color: 'var(--text-muted)' }}>
                  <th style={{ padding: '12px 18px' }}>File Name</th>
                  <th style={{ padding: '12px 14px' }}>Format</th>
                  <th style={{ padding: '12px 14px' }}>Size</th>
                  <th style={{ padding: '12px 14px' }}>Uploaded By</th>
                  <th style={{ padding: '12px 14px' }}>Access</th>
                  <th style={{ padding: '12px 18px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((f) => {
                  const isOwner = f.uploader_id === user?.id;
                  const isImg = f.mime_type?.startsWith('image/');
                  return (
                    <tr key={f.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                      <td style={{ padding: '12px 18px', display: 'flex', alignItems: 'center', gap: 10 }}>
                        {isImg ? <ImageIcon size={17} color="var(--accent)" /> : <FileText size={17} color="var(--text-secondary)" />}
                        <div>
                          <div style={{ fontWeight: 500 }}>{f.original_name}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{formatRelativeTime(f.created_at)}</div>
                        </div>
                      </td>
                      <td style={{ padding: '12px 14px', fontSize: 12.5, color: 'var(--text-secondary)' }}>
                        {f.mime_type?.split('/')[1]?.toUpperCase() || 'FILE'}
                      </td>
                      <td style={{ padding: '12px 14px', fontSize: 12.5 }}>{formatFileSize(f.file_size)}</td>
                      <td style={{ padding: '12px 14px', fontSize: 13 }}>{f.uploader_name || f.uploader_username}</td>
                      <td style={{ padding: '12px 14px' }}>
                        {isOwner && f.visibility !== 'conversation' ? (
                          <select
                            className="select"
                            style={{ width: 120, padding: '4px 8px', fontSize: 12 }}
                            value={f.visibility}
                            onChange={(e) => handlePermissionChange(f.id, e.target.value)}
                          >
                            <option value="private">Private</option>
                            <option value="friends">Friends</option>
                            <option value="public">Public</option>
                          </select>
                        ) : (
                          <span className="badge badge-accent">
                            <Shield size={11} />
                            {f.visibility}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '12px 18px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleDownload(f)}>
                            <Download size={14} />
                            Download
                          </button>
                          {isOwner && (
                            <button type="button" className="btn btn-ghost btn-icon" onClick={() => handleDelete(f.id)} title="Delete file">
                              <Trash2 size={15} color="var(--danger)" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Heart, MessageCircle, Share2, Image as ImageIcon, Send, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest, formatRelativeTime } from '../services/api';
import Avatar from '../components/Avatar';

export default function SocialFeedPage() {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [posts, setPosts] = useState([]);
  const [content, setContent] = useState('');
  const [visibility, setVisibility] = useState('public');
  const [imageFile, setImageFile] = useState(null);
  const [posting, setPosting] = useState(false);

  const [openComments, setOpenComments] = useState({});
  const [commentsMap, setCommentsMap] = useState({});
  const [commentInputs, setCommentInputs] = useState({});
  const fileRef = useRef(null);

  const loadFeed = async () => {
    try {
      const data = await apiRequest('/social/feed');
      setPosts(data.posts || []);
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  useEffect(() => {
    loadFeed();
  }, []);

  const handleCreatePost = async (e) => {
    e.preventDefault();
    if (!content.trim() && !imageFile) return;
    setPosting(true);
    try {
      const formData = new FormData();
      formData.append('content', content.trim());
      formData.append('visibility', visibility);
      if (imageFile) formData.append('image', imageFile);

      const res = await apiRequest('/social/posts', { method: 'POST', body: formData });
      setPosts((prev) => [res.post, ...prev]);
      setContent('');
      setImageFile(null);
      addToast('Post published', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setPosting(false);
    }
  };

  const toggleLike = async (postId) => {
    try {
      const res = await apiRequest(`/social/posts/${postId}/like`, { method: 'POST' });
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, liked_by_me: res.liked ? 1 : 0, likes_count: res.likes_count } : p
        )
      );
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const toggleCommentsDrawer = async (postId) => {
    const nextOpen = !openComments[postId];
    setOpenComments((prev) => ({ ...prev, [postId]: nextOpen }));
    if (nextOpen && !commentsMap[postId]) {
      try {
        const data = await apiRequest(`/social/posts/${postId}/comments`);
        setCommentsMap((prev) => ({ ...prev, [postId]: data.comments || [] }));
      } catch (err) {
        addToast(err.message, 'error');
      }
    }
  };

  const addComment = async (e, postId) => {
    e.preventDefault();
    const text = (commentInputs[postId] || '').trim();
    if (!text) return;
    try {
      const res = await apiRequest(`/social/posts/${postId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content: text })
      });
      setCommentsMap((prev) => ({
        ...prev,
        [postId]: [...(prev[postId] || []), res.comment]
      }));
      setCommentInputs((prev) => ({ ...prev, [postId]: '' }));
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, comments_count: (p.comments_count || 0) + 1 } : p))
      );
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleShare = async (postId) => {
    try {
      await apiRequest(`/social/posts/${postId}/share`, {
        method: 'POST',
        body: JSON.stringify({ content: 'Shared this update' })
      });
      addToast('Post shared to your feed', 'success');
      loadFeed();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleDelete = async (postId) => {
    try {
      await apiRequest(`/social/posts/${postId}`, { method: 'DELETE' });
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      addToast('Post deleted', 'info');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div style={{ maxWidth: 740, margin: '0 auto' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Social Feed</h1>
          <p className="page-subtitle">Share updates, milestones, and announcements with your network.</p>
        </div>
      </div>

      {/* Create Post */}
      <div className="card" style={{ marginBottom: 20 }}>
        <form onSubmit={handleCreatePost} className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <Avatar name={user?.full_name || user?.username} src={user?.avatar_url} size={40} status="online" />
            <textarea
              className="textarea"
              rows={3}
              placeholder="Share an update with your team or friends..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
          </div>

          {imageFile && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 10px', background: 'var(--bg-elevated)', borderRadius: 8, fontSize: 12.5 }}>
              <span>Selected image: <strong>{imageFile.name}</strong></span>
              <button type="button" className="btn-ghost btn-icon" onClick={() => setImageFile(null)}>
                <X size={14} />
              </button>
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => setImageFile(e.target.files?.[0] || null)}
              />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileRef.current?.click()}>
                <ImageIcon size={15} />
                Add Image
              </button>
              <select
                className="select"
                style={{ width: 130, padding: '5px 9px', fontSize: 12.5 }}
                value={visibility}
                onChange={(e) => setVisibility(e.target.value)}
              >
                <option value="public">Public</option>
                <option value="friends">Friends Only</option>
              </select>
            </div>

            <button type="submit" className="btn btn-primary btn-sm" disabled={posting}>
              <Send size={14} />
              {posting ? 'Posting...' : 'Publish Post'}
            </button>
          </div>
        </form>
      </div>

      {/* Feed Stream */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {posts.map((post) => (
          <div key={post.id} className="card">
            <div className="card-body">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Avatar name={post.author_name || post.author_username} src={post.author_avatar} size={40} status={post.author_status} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14.5 }}>{post.author_name || post.author_username}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {post.author_job_title ? `${post.author_job_title} · ` : ''}
                      {formatRelativeTime(post.created_at)} · {post.visibility}
                    </div>
                  </div>
                </div>
                {post.user_id === user?.id && (
                  <button type="button" className="btn btn-ghost btn-icon" onClick={() => handleDelete(post.id)} title="Delete post">
                    <Trash2 size={15} color="var(--danger)" />
                  </button>
                )}
              </div>

              {post.content && (
                <p style={{ whiteSpace: 'pre-wrap', marginBottom: post.image_url || post.shared_post_id ? 12 : 0 }}>
                  {post.content}
                </p>
              )}

              {post.image_url && (
                <img
                  src={post.image_url}
                  alt="Post attachment"
                  style={{ width: '100%', maxHeight: 380, objectFit: 'cover', borderRadius: 'var(--radius-md)', marginBottom: 12 }}
                />
              )}

              {post.shared_post_id && (
                <div
                  style={{
                    padding: 12,
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                    marginBottom: 12
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>
                    Original post by {post.shared_author_name || post.shared_author_username}
                  </div>
                  <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>{post.shared_content}</div>
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  paddingTop: 12,
                  marginTop: 12,
                  borderTop: '1px solid var(--border-subtle)'
                }}
              >
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ color: post.liked_by_me ? 'var(--danger)' : 'var(--text-secondary)' }}
                  onClick={() => toggleLike(post.id)}
                >
                  <Heart size={16} fill={post.liked_by_me ? 'currentColor' : 'none'} />
                  {post.likes_count || 0}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggleCommentsDrawer(post.id)}>
                  <MessageCircle size={16} />
                  {post.comments_count || 0} Comments
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleShare(post.id)}>
                  <Share2 size={16} />
                  {post.shares_count || 0} Share
                </button>
              </div>

              {openComments[post.id] && (
                <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
                    {(commentsMap[post.id] || []).map((c) => (
                      <div key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                        <Avatar name={c.author_name || c.author_username} src={c.author_avatar} size={26} />
                        <div style={{ background: 'var(--bg-elevated)', padding: '7px 11px', borderRadius: 10, flex: 1 }}>
                          <div style={{ fontSize: 12, fontWeight: 600 }}>{c.author_name || c.author_username}</div>
                          <div style={{ fontSize: 13 }}>{c.content}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={(e) => addComment(e, post.id)} style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="input"
                      style={{ padding: '7px 10px' }}
                      placeholder="Write a comment..."
                      value={commentInputs[post.id] || ''}
                      onChange={(e) => setCommentInputs((prev) => ({ ...prev, [post.id]: e.target.value }))}
                    />
                    <button type="submit" className="btn btn-primary btn-sm">
                      Reply
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

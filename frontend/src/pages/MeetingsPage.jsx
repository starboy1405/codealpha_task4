import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  MonitorUp,
  MonitorOff,
  PhoneOff,
  Users,
  MessageSquare,
  Copy,
  Plus,
  LogIn,
  Send
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../services/api';
import { getSocket } from '../services/socket';
import Avatar from '../components/Avatar';

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

function RemoteVideo({ peer }) {
  const videoRef = useRef(null);

  useEffect(() => {
    if (videoRef.current && peer.stream) {
      videoRef.current.srcObject = peer.stream;
    }
  }, [peer.stream]);

  return (
    <div
      style={{
        position: 'relative',
        background: '#0b0e14',
        borderRadius: 'var(--radius-lg)',
        overflow: 'hidden',
        aspectRatio: '16 / 9',
        border: '1px solid var(--border-subtle)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      {peer.stream && (!peer.isCameraOff || peer.isScreenSharing) ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          style={{ width: '100%', height: '100%', objectFit: peer.isScreenSharing ? 'contain' : 'cover' }}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <Avatar name={peer.fullName || peer.username} src={peer.avatarUrl} size={64} />
          <span style={{ color: '#e2e8f0', fontSize: 13.5 }}>{peer.fullName || peer.username}</span>
        </div>
      )}

      <div
        style={{
          position: 'absolute',
          bottom: 10,
          left: 10,
          right: 10,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          pointerEvents: 'none'
        }}
      >
        <span
          style={{
            background: 'rgba(15, 23, 42, 0.78)',
            color: '#fff',
            padding: '4px 10px',
            borderRadius: 'var(--radius-full)',
            fontSize: 12,
            fontWeight: 500
          }}
        >
          {peer.fullName || peer.username} {peer.isScreenSharing ? '(Presenting)' : ''}
        </span>
        {peer.isMuted && (
          <span
            style={{
              background: 'rgba(220, 38, 38, 0.85)',
              color: '#fff',
              padding: 5,
              borderRadius: '50%',
              display: 'flex'
            }}
          >
            <MicOff size={13} />
          </span>
        )}
      </div>
    </div>
  );
}

export default function MeetingsPage({ defaultMode = 'video' }) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [meetings, setMeetings] = useState([]);
  const [activeMeeting, setActiveMeeting] = useState(null);
  const [joinCode, setJoinCode] = useState(searchParams.get('code') || '');
  const [createTitle, setCreateTitle] = useState('');
  const [createType, setCreateType] = useState(defaultMode);
  const [createScheduled, setCreateScheduled] = useState('');

  // In-meeting state
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(defaultMode === 'audio' || defaultMode === 'screenshare');
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [peers, setPeers] = useState({});
  const [sideTab, setSideTab] = useState('participants'); // 'participants' | 'chat' | null
  const [meetingChat, setMeetingChat] = useState([]);
  const [chatInput, setChatInput] = useState('');

  const localVideoRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const pcsRef = useRef({});
  const activeCodeRef = useRef(null);

  const loadMeetings = async () => {
    try {
      const data = await apiRequest('/meetings');
      setMeetings(data.meetings || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadMeetings();
    const codeParam = searchParams.get('code');
    if (codeParam) {
      enterMeeting(codeParam);
    }
    return () => {
      cleanupMediaAndPeers();
    };
  }, []);

  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = isScreenSharing && screenStreamRef.current
        ? screenStreamRef.current
        : localStreamRef.current;
    }
  }, [activeMeeting, isScreenSharing, isCameraOff]);

  const cleanupMediaAndPeers = () => {
    const socket = getSocket();
    if (socket && activeCodeRef.current) {
      socket.emit('leave_meeting', { meetingCode: activeCodeRef.current });
      apiRequest(`/meetings/${activeCodeRef.current}/leave`, { method: 'POST' }).catch(() => {});
    }
    Object.values(pcsRef.current).forEach((pc) => pc.close());
    pcsRef.current = {};

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    activeCodeRef.current = null;
    setPeers({});
    setIsScreenSharing(false);
  };

  const createPeerConnection = (targetSocketId, peerInfo, meetingCode) => {
    if (pcsRef.current[targetSocketId]) return pcsRef.current[targetSocketId];

    const pc = new RTCPeerConnection(ICE_SERVERS);
    pcsRef.current[targetSocketId] = pc;

    const streamToSend = localStreamRef.current;
    if (streamToSend) {
      streamToSend.getTracks().forEach((track) => {
        if (track.kind === 'video' && isScreenSharing && screenStreamRef.current) {
          const screenTrack = screenStreamRef.current.getVideoTracks()[0];
          if (screenTrack) {
            pc.addTrack(screenTrack, screenStreamRef.current);
            return;
          }
        }
        pc.addTrack(track, streamToSend);
      });
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        getSocket()?.emit('webrtc_ice_candidate', {
          targetSocketId,
          candidate: event.candidate,
          meetingCode
        });
      }
    };

    pc.ontrack = (event) => {
      const [remoteStream] = event.streams;
      setPeers((prev) => ({
        ...prev,
        [targetSocketId]: {
          ...(prev[targetSocketId] || peerInfo || {}),
          socketId: targetSocketId,
          stream: remoteStream
        }
      }));
    };

    return pc;
  };

  const enterMeeting = async (rawCode) => {
    const code = rawCode.trim().toUpperCase();
    if (!code) return;

    try {
      await apiRequest(`/meetings/${code}/join`, { method: 'POST', body: JSON.stringify({}) });
      const detail = await apiRequest(`/meetings/${code}`);

      // Acquire media gracefully
      let stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: defaultMode !== 'audio'
        });
        if (defaultMode === 'audio' || defaultMode === 'screenshare') {
          stream.getVideoTracks().forEach((t) => (t.enabled = false));
          setIsCameraOff(true);
        }
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          setIsCameraOff(true);
          addToast('Camera unavailable — joined with audio only', 'info');
        } catch {
          addToast('No microphone/camera detected — joined in listen-only mode', 'info');
        }
      }

      localStreamRef.current = stream;
      activeCodeRef.current = code;
      setActiveMeeting(detail.meeting);
      setSearchParams({ code });

      const socket = getSocket();
      if (socket) {
        socket.emit('join_meeting', {
          meetingCode: code,
          isMuted: false,
          isCameraOff: defaultMode === 'audio' || defaultMode === 'screenshare'
        });
      }
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  useEffect(() => {
    const socket = getSocket();
    if (!socket || !activeMeeting) return;

    const code = activeMeeting.meeting_code;

    const onMeetingPeers = async ({ peers: existingPeers }) => {
      for (const peer of existingPeers) {
        setPeers((prev) => ({ ...prev, [peer.socketId]: peer }));
        const pc = createPeerConnection(peer.socketId, peer, code);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('webrtc_offer', { targetSocketId: peer.socketId, offer, meetingCode: code });
      }
    };

    const onPeerJoined = (peer) => {
      setPeers((prev) => ({ ...prev, [peer.socketId]: peer }));
      addToast(`${peer.fullName || peer.username} joined the meeting`, 'info');
    };

    const onOffer = async ({ fromSocketId, offer, peerInfo }) => {
      setPeers((prev) => ({ ...prev, [fromSocketId]: { ...(prev[fromSocketId] || {}), ...peerInfo, socketId: fromSocketId } }));
      const pc = createPeerConnection(fromSocketId, peerInfo, code);
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('webrtc_answer', { targetSocketId: fromSocketId, answer, meetingCode: code });
    };

    const onAnswer = async ({ fromSocketId, answer }) => {
      const pc = pcsRef.current[fromSocketId];
      if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
      }
    };

    const onIce = async ({ fromSocketId, candidate }) => {
      const pc = pcsRef.current[fromSocketId];
      if (pc && candidate) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // ignore
        }
      }
    };

    const onMediaState = ({ socketId, isMuted: m, isCameraOff: c, isScreenSharing: s }) => {
      setPeers((prev) => {
        if (!prev[socketId]) return prev;
        return {
          ...prev,
          [socketId]: {
            ...prev[socketId],
            isMuted: m ?? prev[socketId].isMuted,
            isCameraOff: c ?? prev[socketId].isCameraOff,
            isScreenSharing: s ?? prev[socketId].isScreenSharing
          }
        };
      });
    };

    const onPeerLeft = ({ socketId }) => {
      if (pcsRef.current[socketId]) {
        pcsRef.current[socketId].close();
        delete pcsRef.current[socketId];
      }
      setPeers((prev) => {
        const next = { ...prev };
        delete next[socketId];
        return next;
      });
    };

    const onMeetingChat = (msg) => {
      setMeetingChat((prev) => [...prev, msg]);
    };

    const onMeetingEnded = () => {
      addToast('The host ended the meeting.', 'info');
      leaveRoom();
    };

    socket.on('meeting_peers', onMeetingPeers);
    socket.on('peer_joined', onPeerJoined);
    socket.on('webrtc_offer', onOffer);
    socket.on('webrtc_answer', onAnswer);
    socket.on('webrtc_ice_candidate', onIce);
    socket.on('peer_media_state', onMediaState);
    socket.on('peer_left', onPeerLeft);
    socket.on('meeting_chat_message', onMeetingChat);
    socket.on('meeting_ended', onMeetingEnded);

    return () => {
      socket.off('meeting_peers', onMeetingPeers);
      socket.off('peer_joined', onPeerJoined);
      socket.off('webrtc_offer', onOffer);
      socket.off('webrtc_answer', onAnswer);
      socket.off('webrtc_ice_candidate', onIce);
      socket.off('peer_media_state', onMediaState);
      socket.off('peer_left', onPeerLeft);
      socket.off('meeting_chat_message', onMeetingChat);
      socket.off('meeting_ended', onMeetingEnded);
    };
  }, [activeMeeting]);

  const toggleMic = () => {
    const nextMuted = !isMuted;
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = !nextMuted));
    }
    setIsMuted(nextMuted);
    getSocket()?.emit('meeting_media_state', {
      meetingCode: activeMeeting.meeting_code,
      isMuted: nextMuted
    });
  };

  const toggleCamera = () => {
    const nextOff = !isCameraOff;
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((t) => (t.enabled = !nextOff));
    }
    setIsCameraOff(nextOff);
    getSocket()?.emit('meeting_media_state', {
      meetingCode: activeMeeting.meeting_code,
      isCameraOff: nextOff
    });
  };

  const stopScreenShare = () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    const camTrack = localStreamRef.current?.getVideoTracks()[0] || null;
    Object.values(pcsRef.current).forEach((pc) => {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && camTrack) {
        sender.replaceTrack(camTrack);
      }
    });
    setIsScreenSharing(false);
    if (activeMeeting) {
      getSocket()?.emit('meeting_media_state', {
        meetingCode: activeMeeting.meeting_code,
        isScreenSharing: false
      });
    }
  };

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      stopScreenShare();
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      screenStreamRef.current = displayStream;
      const screenTrack = displayStream.getVideoTracks()[0];

      Object.values(pcsRef.current).forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          sender.replaceTrack(screenTrack);
        } else {
          pc.addTrack(screenTrack, displayStream);
        }
      });

      screenTrack.onended = () => {
        stopScreenShare();
      };

      setIsScreenSharing(true);
      getSocket()?.emit('meeting_media_state', {
        meetingCode: activeMeeting.meeting_code,
        isScreenSharing: true
      });
    } catch {
      addToast('Screen sharing was cancelled or is unsupported.', 'info');
    }
  };

  const leaveRoom = () => {
    cleanupMediaAndPeers();
    setActiveMeeting(null);
    setSearchParams({});
    loadMeetings();
  };

  const endForAll = async () => {
    if (!activeMeeting) return;
    try {
      await apiRequest(`/meetings/${activeMeeting.meeting_code}/end`, { method: 'POST' });
      leaveRoom();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleCreateMeeting = async (e) => {
    e.preventDefault();
    if (!createTitle.trim()) return;
    try {
      const res = await apiRequest('/meetings', {
        method: 'POST',
        body: JSON.stringify({
          title: createTitle,
          meeting_type: createType,
          scheduled_at: createScheduled || null
        })
      });
      setCreateTitle('');
      setCreateScheduled('');
      if (!createScheduled) {
        enterMeeting(res.meeting.meeting_code);
      } else {
        addToast('Meeting scheduled successfully', 'success');
        loadMeetings();
      }
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const sendMeetingChat = (e) => {
    e.preventDefault();
    if (!chatInput.trim() || !activeMeeting) return;
    getSocket()?.emit('meeting_chat_message', {
      meetingCode: activeMeeting.meeting_code,
      text: chatInput.trim()
    });
    setChatInput('');
  };

  const copyInvite = () => {
    const url = `${window.location.origin}/meetings?code=${activeMeeting.meeting_code}`;
    navigator.clipboard.writeText(url);
    addToast('Meeting invite link copied to clipboard', 'success');
  };

  // --- ACTIVE MEETING ROOM VIEW ---
  if (activeMeeting) {
    const peerList = Object.values(peers);

    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 48px)', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h1 style={{ fontSize: 19 }}>{activeMeeting.title}</h1>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Meeting ID: <strong>{activeMeeting.meeting_code}</strong> · {peerList.length + 1} participant(s)
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={copyInvite}>
              <Copy size={14} />
              Copy Invite Link
            </button>
            <button
              type="button"
              className={`btn btn-sm ${sideTab === 'participants' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setSideTab((s) => (s === 'participants' ? null : 'participants'))}
            >
              <Users size={14} />
              Participants ({peerList.length + 1})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${sideTab === 'chat' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setSideTab((s) => (s === 'chat' ? null : 'chat'))}
            >
              <MessageSquare size={14} />
              Chat
            </button>
          </div>
        </div>

        <div style={{ flex: 1, display: 'flex', gap: 14, minHeight: 0 }}>
          {/* Video Grid */}
          <div
            style={{
              flex: 1,
              display: 'grid',
              gridTemplateColumns: peerList.length === 0 ? '1fr' : 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: 14,
              alignContent: 'center',
              overflowY: 'auto'
            }}
          >
            {/* Local Tile */}
            <div
              style={{
                position: 'relative',
                background: '#0b0e14',
                borderRadius: 'var(--radius-lg)',
                overflow: 'hidden',
                aspectRatio: '16 / 9',
                maxHeight: peerList.length === 0 ? '64vh' : 'none',
                border: '2px solid var(--accent)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {(!isCameraOff || isScreenSharing) && (localStreamRef.current || screenStreamRef.current) ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: isScreenSharing ? 'contain' : 'cover',
                    transform: isScreenSharing ? 'none' : 'scaleX(-1)'
                  }}
                />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                  <Avatar name={user?.full_name || user?.username} src={user?.avatar_url} size={68} />
                  <span style={{ color: '#e2e8f0', fontSize: 14 }}>Camera Off</span>
                </div>
              )}

              <div style={{ position: 'absolute', bottom: 10, left: 10, right: 10, display: 'flex', justifyContent: 'space-between' }}>
                <span
                  style={{
                    background: 'rgba(15, 23, 42, 0.78)',
                    color: '#fff',
                    padding: '4px 10px',
                    borderRadius: 'var(--radius-full)',
                    fontSize: 12
                  }}
                >
                  You {isScreenSharing ? '(Sharing Screen)' : ''}
                </span>
                {isMuted && (
                  <span style={{ background: 'rgba(220, 38, 38, 0.85)', color: '#fff', padding: 5, borderRadius: '50%', display: 'flex' }}>
                    <MicOff size={13} />
                  </span>
                )}
              </div>
            </div>

            {/* Remote Peers */}
            {peerList.map((peer) => (
              <RemoteVideo key={peer.socketId} peer={peer} />
            ))}
          </div>

          {/* Right Drawer */}
          {sideTab && (
            <div className="card" style={{ width: 290, flexShrink: 0, display: 'flex', flexDirection: 'column' }}>
              <div className="card-header" style={{ padding: '12px 16px' }}>
                <span className="card-title">{sideTab === 'participants' ? 'Participants' : 'Meeting Chat'}</span>
              </div>

              {sideTab === 'participants' ? (
                <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 8, borderRadius: 8, background: 'var(--bg-elevated)' }}>
                    <Avatar name={user?.full_name || user?.username} src={user?.avatar_url} size={30} status="online" />
                    <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{user?.full_name || user?.username} (You)</span>
                    {isMuted && <MicOff size={14} color="var(--danger)" />}
                  </div>
                  {peerList.map((p) => (
                    <div key={p.socketId} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 8, borderRadius: 8, background: 'var(--bg-elevated)' }}>
                      <Avatar name={p.fullName || p.username} src={p.avatarUrl} size={30} status="online" />
                      <span style={{ flex: 1, fontSize: 13 }}>{p.fullName || p.username}</span>
                      {p.isMuted && <MicOff size={14} color="var(--danger)" />}
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {meetingChat.map((m) => (
                      <div key={m.id} style={{ background: 'var(--bg-elevated)', padding: '8px 10px', borderRadius: 8 }}>
                        <div style={{ fontSize: 11.5, fontWeight: 600 }}>{m.senderName}</div>
                        <div style={{ fontSize: 13 }}>{m.text}</div>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={sendMeetingChat} style={{ padding: 10, borderTop: '1px solid var(--border-subtle)', display: 'flex', gap: 6 }}>
                    <input
                      className="input"
                      style={{ padding: '7px 10px' }}
                      placeholder="Send message..."
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                    />
                    <button type="submit" className="btn btn-primary btn-icon">
                      <Send size={15} />
                    </button>
                  </form>
                </>
              )}
            </div>
          )}
        </div>

        {/* Controls Bar */}
        <div
          className="card"
          style={{
            padding: '12px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            flexWrap: 'wrap'
          }}
        >
          <button type="button" className={`btn ${isMuted ? 'btn-danger' : 'btn-secondary'}`} onClick={toggleMic}>
            {isMuted ? <MicOff size={17} /> : <Mic size={17} />}
            {isMuted ? 'Unmute' : 'Mute'}
          </button>

          <button type="button" className={`btn ${isCameraOff ? 'btn-danger' : 'btn-secondary'}`} onClick={toggleCamera}>
            {isCameraOff ? <VideoOff size={17} /> : <Video size={17} />}
            {isCameraOff ? 'Start Video' : 'Stop Video'}
          </button>

          <button
            type="button"
            className={`btn ${isScreenSharing ? 'btn-primary' : 'btn-secondary'}`}
            onClick={toggleScreenShare}
          >
            {isScreenSharing ? <MonitorOff size={17} /> : <MonitorUp size={17} />}
            {isScreenSharing ? 'Stop Sharing' : 'Share Screen'}
          </button>

          <button type="button" className="btn btn-danger" onClick={leaveRoom}>
            <PhoneOff size={17} />
            Leave Meeting
          </button>

          {activeMeeting.host_id === user?.id && (
            <button type="button" className="btn btn-secondary" onClick={endForAll}>
              End for All
            </button>
          )}
        </div>
      </div>
    );
  }

  // --- LOBBY VIEW ---
  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{defaultMode === 'screenshare' ? 'Screen Sharing Studio' : 'Video Meetings'}</h1>
          <p className="page-subtitle">
            {defaultMode === 'screenshare'
              ? 'Launch a screen-sharing session to present your entire screen, window, or browser tab.'
              : 'Start an instant HD video conference, schedule a meeting, or join with a meeting ID.'}
          </p>
        </div>
      </div>

      <div className="dashboard-grid" style={{ marginBottom: 20 }}>
        {/* Create Meeting Card */}
        <div className="card col-span-6">
          <div className="card-header">
            <span className="card-title">Start or Schedule a Session</span>
          </div>
          <form onSubmit={handleCreateMeeting} className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
            <div className="form-group">
              <label className="form-label">Meeting Title</label>
              <input
                className="input"
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                placeholder="Design Review / Sprint Planning"
                required
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="form-group">
                <label className="form-label">Session Mode</label>
                <select className="select" value={createType} onChange={(e) => setCreateType(e.target.value)}>
                  <option value="video">Video Conference</option>
                  <option value="audio">Audio Call</option>
                  <option value="screenshare">Screen Sharing</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Schedule (Optional)</label>
                <input
                  className="input"
                  type="datetime-local"
                  value={createScheduled}
                  onChange={(e) => setCreateScheduled(e.target.value)}
                />
              </div>
            </div>
            <button type="submit" className="btn btn-primary" style={{ marginTop: 4 }}>
              <Plus size={16} />
              {createScheduled ? 'Schedule Meeting' : 'Start Instant Meeting'}
            </button>
          </form>
        </div>

        {/* Join by Code Card */}
        <div className="card col-span-6">
          <div className="card-header">
            <span className="card-title">Join with Meeting ID</span>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p style={{ color: 'var(--text-secondary)', fontSize: 13.5 }}>
              Enter a 9-character meeting code (e.g., <code>ABC-DEF-GHI</code>) or paste an invitation link.
            </p>
            <div className="form-group">
              <label className="form-label">Meeting ID</label>
              <input
                className="input"
                value={joinCode}
                onChange={(e) => {
                  const val = e.target.value;
                  const match = val.match(/[?&]code=([A-Za-z0-9-]+)/);
                  setJoinCode(match ? match[1] : val);
                }}
                placeholder="ABC-DEF-GHI"
              />
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => enterMeeting(joinCode)}>
              <LogIn size={16} />
              Join Meeting
            </button>
          </div>
        </div>
      </div>

      {/* Meetings List */}
      <div className="card">
        <div className="card-header">
          <span className="card-title">Active & Recent Meetings</span>
        </div>
        <div className="card-body" style={{ padding: 14 }}>
          {!meetings.length ? (
            <div className="empty-state">
              <Video size={28} />
              <span>No meetings yet. Create one above to get started.</span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {meetings.map((m) => (
                <div
                  key={m.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 14px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-elevated)',
                    flexWrap: 'wrap',
                    gap: 10
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{m.title}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      ID: {m.meeting_code} · Host: {m.host_name} · Type: {m.meeting_type}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className={`badge ${m.status === 'active' ? 'badge-success' : m.status === 'scheduled' ? 'badge-warning' : 'badge-accent'}`}>
                      {m.status}
                    </span>
                    {m.status !== 'ended' && (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => enterMeeting(m.meeting_code)}>
                        Join
                      </button>
                    )}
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

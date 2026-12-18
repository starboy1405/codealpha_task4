import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Phone, PhoneOff, Video } from 'lucide-react';
import { getSocket } from '../services/socket';
import Avatar from './Avatar';

export default function IncomingCallModal() {
  const [incoming, setIncoming] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const handleIncoming = (payload) => {
      setIncoming(payload);
    };

    socket.on('incoming_call', handleIncoming);
    return () => {
      socket.off('incoming_call', handleIncoming);
    };
  }, []);

  if (!incoming) return null;

  const respond = (accepted) => {
    const socket = getSocket();
    if (socket) {
      socket.emit('call_response', {
        targetUserId: incoming.caller.id,
        accepted,
        meetingCode: incoming.meetingCode
      });
    }
    const code = incoming.meetingCode;
    setIncoming(null);
    if (accepted && code) {
      navigate(`/meetings?code=${encodeURIComponent(code)}`);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-panel" style={{ maxWidth: 380, padding: 24, textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
          <Avatar name={incoming.caller.fullName} src={incoming.caller.avatarUrl} size={64} status="online" />
        </div>
        <h3 style={{ fontSize: 18, marginBottom: 4 }}>{incoming.caller.fullName}</h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: 13.5, marginBottom: 22 }}>
          Incoming {incoming.callType === 'audio' ? 'Audio' : 'Video'} Call
        </p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
          <button type="button" className="btn btn-danger" onClick={() => respond(false)}>
            <PhoneOff size={16} />
            Decline
          </button>
          <button type="button" className="btn btn-primary" onClick={() => respond(true)}>
            {incoming.callType === 'audio' ? <Phone size={16} /> : <Video size={16} />}
            Accept Call
          </button>
        </div>
      </div>
    </div>
  );
}

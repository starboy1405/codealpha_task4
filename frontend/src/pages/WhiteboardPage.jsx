import { useEffect, useRef, useState } from 'react';
import {
  Pencil,
  Eraser,
  Square,
  Circle,
  Minus,
  Type,
  Trash2,
  Save,
  Download,
  Plus,
  Copy
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../services/api';
import { getSocket } from '../services/socket';

const COLORS = ['#0f172a', '#2563eb', '#16a34a', '#dc2626', '#d97706', '#7c3aed', '#ffffff'];

export default function WhiteboardPage() {
  const { addToast } = useToast();
  const [sessions, setSessions] = useState([]);
  const [activeCode, setActiveCode] = useState('');
  const [sessionTitle, setSessionTitle] = useState('Collaborative Whiteboard');
  const [joinInput, setJoinInput] = useState('');

  const [tool, setTool] = useState('pencil'); // pencil | eraser | line | rect | circle | text
  const [color, setColor] = useState('#2563eb');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [elements, setElements] = useState([]);
  const [remoteCursors, setRemoteCursors] = useState({});

  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const currentElRef = useRef(null);
  const elementsRef = useRef([]);

  useEffect(() => {
    elementsRef.current = elements;
    redrawCanvas(elements);
  }, [elements]);

  const loadSessions = async () => {
    try {
      const data = await apiRequest('/whiteboard');
      setSessions(data.sessions || []);
      if (!activeCode && data.sessions?.length) {
        openSession(data.sessions[0].session_code);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadSessions();
  }, []);

  const openSession = async (code) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    try {
      const data = await apiRequest(`/whiteboard/${clean}`);
      const socket = getSocket();
      if (socket && activeCode) {
        socket.emit('leave_whiteboard', { sessionCode: activeCode });
      }
      setActiveCode(data.session.session_code);
      setSessionTitle(data.session.title);
      const parsed = data.session.canvas_data ? JSON.parse(data.session.canvas_data) : [];
      setElements(Array.isArray(parsed) ? parsed : []);

      if (socket) {
        socket.emit('join_whiteboard', { sessionCode: data.session.session_code });
      }
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const createSession = async () => {
    try {
      const data = await apiRequest('/whiteboard', {
        method: 'POST',
        body: JSON.stringify({ title: `Board ${sessions.length + 1}` })
      });
      await loadSessions();
      openSession(data.session.session_code);
      addToast(`Created whiteboard ${data.session.session_code}`, 'success');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  useEffect(() => {
    const socket = getSocket();
    if (!socket || !activeCode) return;

    const onDraw = ({ element }) => {
      setElements((prev) => [...prev, element]);
    };

    const onClear = () => {
      setElements([]);
    };

    const onCursor = ({ userId, fullName, x, y }) => {
      setRemoteCursors((prev) => ({
        ...prev,
        [userId]: { fullName, x, y, ts: Date.now() }
      }));
    };

    socket.on('wb_draw', onDraw);
    socket.on('wb_clear', onClear);
    socket.on('wb_cursor', onCursor);

    return () => {
      socket.off('wb_draw', onDraw);
      socket.off('wb_clear', onClear);
      socket.off('wb_cursor', onCursor);
    };
  }, [activeCode]);

  const drawElement = (ctx, el) => {
    ctx.save();
    ctx.strokeStyle = el.tool === 'eraser' ? '#ffffff' : el.color;
    ctx.fillStyle = el.color;
    ctx.lineWidth = el.tool === 'eraser' ? el.width * 3 : el.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (el.tool === 'pencil' || el.tool === 'eraser') {
      if (!el.points?.length) {
        ctx.restore();
        return;
      }
      ctx.beginPath();
      ctx.moveTo(el.points[0].x, el.points[0].y);
      for (let i = 1; i < el.points.length; i++) {
        ctx.lineTo(el.points[i].x, el.points[i].y);
      }
      ctx.stroke();
    } else if (el.tool === 'line') {
      ctx.beginPath();
      ctx.moveTo(el.x1, el.y1);
      ctx.lineTo(el.x2, el.y2);
      ctx.stroke();
    } else if (el.tool === 'rect') {
      ctx.strokeRect(el.x1, el.y1, el.x2 - el.x1, el.y2 - el.y1);
    } else if (el.tool === 'circle') {
      const r = Math.hypot(el.x2 - el.x1, el.y2 - el.y1);
      ctx.beginPath();
      ctx.arc(el.x1, el.y1, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (el.tool === 'text') {
      ctx.font = `${Math.max(14, el.width * 5)}px Inter, sans-serif`;
      ctx.fillText(el.text, el.x1, el.y1);
    }
    ctx.restore();
  };

  const redrawCanvas = (list) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const el of list) {
      drawElement(ctx, el);
    }
  };

  const getCoords = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  };

  const handlePointerDown = (e) => {
    if (!activeCode) {
      addToast('Create or open a whiteboard session first', 'info');
      return;
    }
    const { x, y } = getCoords(e);

    if (tool === 'text') {
      const txt = window.prompt('Enter text to place on whiteboard:');
      if (txt && txt.trim()) {
        const el = { tool: 'text', x1: x, y1: y, text: txt.trim(), color, width: strokeWidth };
        setElements((prev) => [...prev, el]);
        getSocket()?.emit('wb_draw', { sessionCode: activeCode, element: el });
      }
      return;
    }

    drawingRef.current = true;
    if (tool === 'pencil' || tool === 'eraser') {
      currentElRef.current = { tool, color, width: strokeWidth, points: [{ x, y }] };
    } else {
      currentElRef.current = { tool, color, width: strokeWidth, x1: x, y1: y, x2: x, y2: y };
    }
  };

  const handlePointerMove = (e) => {
    const { x, y } = getCoords(e);
    if (activeCode) {
      getSocket()?.emit('wb_cursor', { sessionCode: activeCode, x, y });
    }
    if (!drawingRef.current || !currentElRef.current) return;

    if (tool === 'pencil' || tool === 'eraser') {
      currentElRef.current.points.push({ x, y });
    } else {
      currentElRef.current.x2 = x;
      currentElRef.current.y2 = y;
    }

    redrawCanvas([...elementsRef.current, currentElRef.current]);
  };

  const handlePointerUp = () => {
    if (!drawingRef.current || !currentElRef.current) return;
    drawingRef.current = false;
    const finished = currentElRef.current;
    currentElRef.current = null;

    setElements((prev) => [...prev, finished]);
    getSocket()?.emit('wb_draw', { sessionCode: activeCode, element: finished });
  };

  const handleClear = () => {
    if (!activeCode) return;
    setElements([]);
    getSocket()?.emit('wb_clear', { sessionCode: activeCode });
  };

  const handleSave = async () => {
    if (!activeCode) return;
    try {
      await apiRequest(`/whiteboard/${activeCode}`, {
        method: 'PUT',
        body: JSON.stringify({ canvas_data: elements, title: sessionTitle })
      });
      addToast('Whiteboard saved to database', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeCode || 'whiteboard'}.png`;
    a.click();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* Top Toolbar */}
      <div
        style={{
          padding: '10px 18px',
          background: 'var(--bg-surface)',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={createSession}>
            <Plus size={15} />
            New Board
          </button>

          <select
            className="select"
            style={{ width: 190, padding: '6px 10px' }}
            value={activeCode}
            onChange={(e) => openSession(e.target.value)}
          >
            <option value="">Select Board...</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.session_code}>
                {s.title} ({s.session_code})
              </option>
            ))}
          </select>

          <div style={{ display: 'flex', gap: 4 }}>
            <input
              className="input"
              style={{ width: 120, padding: '6px 10px' }}
              placeholder="Board Code"
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value)}
            />
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openSession(joinInput)}>
              Join
            </button>
          </div>

          {activeCode && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                navigator.clipboard.writeText(activeCode);
                addToast('Board code copied', 'success');
              }}
            >
              <Copy size={14} />
              {activeCode}
            </button>
          )}
        </div>

        {/* Drawing Tools */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {[
            { id: 'pencil', icon: Pencil, label: 'Pencil' },
            { id: 'eraser', icon: Eraser, label: 'Eraser' },
            { id: 'line', icon: Minus, label: 'Line' },
            { id: 'rect', icon: Square, label: 'Rectangle' },
            { id: 'circle', icon: Circle, label: 'Circle' },
            { id: 'text', icon: Type, label: 'Text' }
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                className={`btn btn-sm ${tool === t.id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setTool(t.id)}
                title={t.label}
              >
                <Icon size={15} />
              </button>
            );
          })}

          <div style={{ width: 1, height: 22, background: 'var(--border-subtle)', margin: '0 4px' }} />

          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              style={{
                width: 22,
                height: 22,
                borderRadius: '50%',
                background: c,
                border: color === c ? '2px solid var(--accent)' : '1px solid var(--border-strong)'
              }}
              title={`Color ${c}`}
            />
          ))}

          <input
            type="range"
            min="1"
            max="14"
            value={strokeWidth}
            onChange={(e) => setStrokeWidth(Number(e.target.value))}
            title="Stroke thickness"
            style={{ width: 70 }}
          />

          <button type="button" className="btn btn-secondary btn-sm" onClick={handleClear} title="Clear board">
            <Trash2 size={15} />
            Clear
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleSave} title="Save board">
            <Save size={15} />
            Save
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleExportPng} title="Export PNG">
            <Download size={15} />
          </button>
        </div>
      </div>

      {/* Canvas Container */}
      <div style={{ flex: 1, position: 'relative', overflow: 'auto', padding: 16, display: 'flex', justifyContent: 'center', alignItems: 'center', background: 'var(--bg-app)' }}>
        <div style={{ position: 'relative', boxShadow: 'var(--shadow-md)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
          <canvas
            ref={canvasRef}
            width={1200}
            height={720}
            onMouseDown={handlePointerDown}
            onMouseMove={handlePointerMove}
            onMouseUp={handlePointerUp}
            onMouseLeave={handlePointerUp}
            style={{
              display: 'block',
              background: '#ffffff',
              maxWidth: '100%',
              maxHeight: 'calc(100vh - 140px)',
              cursor: tool === 'text' ? 'text' : 'crosshair'
            }}
          />
          {Object.entries(remoteCursors).map(([uid, cur]) => (
            <div
              key={uid}
              style={{
                position: 'absolute',
                left: `${(cur.x / 1200) * 100}%`,
                top: `${(cur.y / 720) * 100}%`,
                pointerEvents: 'none',
                background: 'var(--accent)',
                color: '#fff',
                fontSize: 10,
                padding: '2px 6px',
                borderRadius: 999,
                transform: 'translate(-50%, -50%)'
              }}
            >
              {cur.fullName}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

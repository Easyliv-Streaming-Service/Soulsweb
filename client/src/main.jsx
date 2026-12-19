import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Room,
  RoomEvent,
  Track,
  ExternalE2EEKeyProvider,
  ConnectionState,
} from 'livekit-client';
import {
  AudioLines, ArrowDownLeft, ArrowUpRight, Check, CircleHelp, Copy, Hand,
  Headphones, Lock, LockKeyhole, MessageCircle, Mic, MicOff, MonitorUp,
  PhoneOff, Plus, Send, Settings, ShieldCheck, Sparkles, Users, Video,
  VideoOff, Volume2, X, Wifi, SlidersHorizontal, UserRound, UserMinus,
  UserPlus, Radio, Share2, CircleAlert,
} from 'lucide-react';
import './styles.css';

const API_BASE = String(import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

const api = async (path, options = {}) => {
  if (!API_BASE) throw new Error('Soulsweb meeting services are not connected yet. Add the Cloudflare API URL to the GitHub repository variable VITE_API_BASE_URL.');
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
};

function randomRoomKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function importRoomDataKey(encodedKey) {
  const normalized = encodedKey.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const raw = Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

function parseInvite(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  try {
    const url = new URL(raw.includes('://') ? raw : `${window.location.origin}/?room=${encodeURIComponent(raw)}`);
    const roomName = (url.searchParams.get('room') || '').toLowerCase();
    const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
    const key = hash.get('key') || '';
    if (/^soul-[a-z0-9]{6,16}$/.test(roomName) && key.length >= 32) return { roomName, key };
  } catch {
    return null;
  }
  return null;
}

function makeAvatar(name = 'Guest') {
  return String(name).trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase() || 'G';
}

function App() {
  const [meeting, setMeeting] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [meetingTitle, setMeetingTitle] = useState('A moment to connect');
  const [inviteInput, setInviteInput] = useState('');
  const [activeTab, setActiveTab] = useState('create');
  const [health, setHealth] = useState(null);

  useEffect(() => {
    if (API_BASE) api('/api/health').then(setHealth).catch(() => setHealth({ livekitConfigured: false, apiUnavailable: true }));
    else setHealth({ livekitConfigured: false, apiConfigured: false });
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    if (room) { setInviteInput(window.location.href); setActiveTab('join'); }
  }, []);

  const createMeeting = async (event) => {
    event?.preventDefault();
    setError('');
    if (name.trim().length < 2) return setError('Please enter your name to continue.');
    setLoading(true);
    try {
      const data = await api('/api/rooms', { method: 'POST', body: JSON.stringify({ participantName: name.trim(), title: meetingTitle.trim() }) });
      const key = randomRoomKey();
      sessionStorage.setItem(`soulsweb-host-${data.roomName}`, data.hostSecret);
      setMeeting({ ...data, participantName: name.trim(), key });
      const invite = `${window.location.origin}${window.location.pathname}?room=${data.roomName}#key=${encodeURIComponent(key)}`;
      window.history.replaceState({}, '', `?room=${data.roomName}#key=${encodeURIComponent(key)}`);
      sessionStorage.setItem(`soulsweb-invite-${data.roomName}`, invite);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const joinMeeting = async (event) => {
    event?.preventDefault();
    setError('');
    if (name.trim().length < 2) return setError('Please enter your name to continue.');
    const invite = parseInvite(inviteInput);
    if (!invite) return setError('Paste the full secure invitation link. Its key is in the link after the # symbol.');
    setLoading(true);
    try {
      const hostSecret = sessionStorage.getItem(`soulsweb-host-${invite.roomName}`) || '';
      const data = await api('/api/token', { method: 'POST', body: JSON.stringify({ roomName: invite.roomName, participantName: name.trim(), hostSecret }) });
      setMeeting({ ...data, participantName: name.trim(), key: invite.key, hostSecret });
      window.history.replaceState({}, '', `?room=${invite.roomName}#key=${encodeURIComponent(invite.key)}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const leaveMeeting = useCallback(() => {
    setMeeting(null);
    setError('');
    window.history.replaceState({}, '', window.location.pathname);
  }, []);

  if (meeting) return <MeetingRoom meeting={meeting} onLeave={leaveMeeting} />;

  return (
    <main className="landing-shell">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <header className="topbar landing-topbar">
        <Brand />
        <div className="topbar-right">
          <span className="topbar-note"><span className="status-dot" /> Private by design</span>
          <a className="help-link" href="mailto:support@soulsweb.app"><CircleHelp size={16} /> Help centre</a>
        </div>
      </header>

      <section className="hero-grid">
        <div className="hero-copy">
          <div className="eyebrow"><Sparkles size={14} /> A more human way to meet</div>
          <h1>Come together.<br /><span>Feel closer.</span></h1>
          <p className="hero-text">A calm, clear space for conversations that matter. Meet, teach, share and build community — wherever life finds you.</p>
          <div className="hero-proof-row">
            <div className="proof-item"><span className="proof-icon"><ShieldCheck size={17} /></span><span><b>Private sessions</b><small>End-to-end encrypted</small></span></div>
            <div className="proof-item"><span className="proof-icon"><AudioLines size={17} /></span><span><b>Real-time media</b><small>WebRTC powered</small></span></div>
          </div>
          <div className="hero-visual">
            <div className="visual-orbit orbit-a" /><div className="visual-orbit orbit-b" />
            <div className="visual-center"><div className="visual-mark"><span /><span /><span /></div></div>
            <div className="floating-chip chip-one"><span className="mini-avatar purple">A</span><span>Presence, not distance</span></div>
            <div className="floating-chip chip-two"><LockKeyhole size={15} /><span>Encrypted room</span></div>
            <div className="floating-chip chip-three"><span className="wave-bars"><i /><i /><i /><i /><i /></span><span>Crystal-clear audio</span></div>
          </div>
        </div>

        <div className="entry-card-wrap">
          <div className="entry-card">
            <div className="entry-card-head">
              <div className="entry-logo"><BrandMark /></div>
              <div><h2>Welcome to Soulsweb</h2><p>Your space is ready when you are.</p></div>
            </div>
            <div className="entry-tabs">
              <button className={activeTab === 'create' ? 'active' : ''} onClick={() => { setActiveTab('create'); setError(''); }}>New meeting</button>
              <button className={activeTab === 'join' ? 'active' : ''} onClick={() => { setActiveTab('join'); setError(''); }}>Join meeting</button>
            </div>
            <form onSubmit={activeTab === 'create' ? createMeeting : joinMeeting} className="entry-form">
              <label className="field-label">Your display name</label>
              <div className="input-wrap"><UserRound size={17} /><input value={name} onChange={(e) => setName(e.target.value)} placeholder="How should people call you?" maxLength={48} autoComplete="name" /></div>
              {activeTab === 'create' ? <>
                <label className="field-label">Meeting title <span className="optional">Optional</span></label>
                <div className="input-wrap"><MessageCircle size={17} /><input value={meetingTitle} onChange={(e) => setMeetingTitle(e.target.value)} placeholder="Give your gathering a name" maxLength={72} /></div>
                <div className="secure-note"><ShieldCheck size={16} /><span><b>Secure room, automatically.</b> A unique encryption key will be included in your invite link.</span></div>
                <button className="primary-btn" type="submit" disabled={loading || !health?.livekitConfigured}>{loading ? <span className="spinner" /> : <Plus size={18} />} Create a new meeting <ArrowUpRight size={17} /></button>
              </> : <>
                <label className="field-label">Secure invitation link</label>
                <div className="input-wrap input-wrap-tall"><Share2 size={17} /><input value={inviteInput} onChange={(e) => setInviteInput(e.target.value)} placeholder="Paste your Soulsweb invitation link" /></div>
                <div className="secure-note"><LockKeyhole size={16} /><span>Use the full link from your host. The link carries the room's end-to-end encryption key.</span></div>
                <button className="primary-btn" type="submit" disabled={loading || !health?.livekitConfigured}>{loading ? <span className="spinner" /> : <ArrowDownLeft size={18} />} Join the conversation <ArrowUpRight size={17} /></button>
              </>}
            </form>
            {error && <div className="form-error"><CircleAlert size={16} />{error}</div>}
            {health?.livekitConfigured === false && <div className="setup-warning"><CircleAlert size={16} /><span>{health?.apiUnavailable ? 'Soulsweb meeting service could not be reached. Check the Cloudflare API deployment.' : 'Soulsweb meeting services are not connected yet. Deploy the included Cloudflare Worker, then add its URL as the GitHub Actions variable VITE_API_BASE_URL.'}</span></div>}
            <div className="entry-footer"><span><Lock size={13} /> Your conversations stay yours</span><span>Soulsweb v1.0</span></div>
          </div>
          <div className="card-glow" />
        </div>
      </section>
      <footer className="landing-footer"><span>© {new Date().getFullYear()} Soulsweb</span><span className="footer-center">Meet in presence.</span><span className="footer-links"><a href="mailto:privacy@soulsweb.app">Privacy</a><a href="mailto:support@soulsweb.app">Support</a></span></footer>
    </main>
  );
}

function BrandMark() {
  return <div className="brand-mark"><span /><span /><span /></div>;
}
function Brand() {
  return <div className="brand"><BrandMark /><span>souls<span>web</span></span></div>;
}

function MeetingRoom({ meeting, onLeave }) {
  const [connection, setConnection] = useState('connecting');
  const [participants, setParticipants] = useState([]);
  const [revision, setRevision] = useState(0);
  const [micOn, setMicOn] = useState(meeting.role === 'host');
  const [cameraOn, setCameraOn] = useState(meeting.role === 'host');
  const [screenOn, setScreenOn] = useState(false);
  const [canPublish, setCanPublish] = useState(meeting.role === 'host');
  const [handRaised, setHandRaised] = useState(false);
  const [panel, setPanel] = useState('');
  const [chat, setChat] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [hands, setHands] = useState([]);
  const [roomLocked, setRoomLocked] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [meetingError, setMeetingError] = useState('');
  const [deviceList, setDeviceList] = useState({ audioinput: [], videoinput: [], audiooutput: [] });
  const [selectedMic, setSelectedMic] = useState('');
  const [selectedCamera, setSelectedCamera] = useState('');
  const [selectedSpeaker, setSelectedSpeaker] = useState('');
  const [copied, setCopied] = useState(false);
  const [activeSpeakerIds, setActiveSpeakerIds] = useState([]);
  const [participantFilter, setParticipantFilter] = useState('');
  const roomRef = useRef(null);
  const chatEndRef = useRef(null);
  const dataKeyRef = useRef(null);

  const isHost = meeting.role === 'host';
  const inviteUrl = useMemo(() => `${window.location.origin}${window.location.pathname}?room=${meeting.roomName}#key=${encodeURIComponent(meeting.key)}`, [meeting.roomName, meeting.key]);

  const refreshParticipants = useCallback((liveRoom) => {
    const next = liveRoom ? [liveRoom.localParticipant, ...Array.from(liveRoom.remoteParticipants.values())] : [];
    setParticipants(next);
    setCanPublish(Boolean(liveRoom?.localParticipant?.permissions?.canPublish));
    setRevision((value) => value + 1);
  }, []);

  useEffect(() => {
    let mounted = true;
    let liveRoom;
    const connect = async () => {
      try {
        const keyProvider = new ExternalE2EEKeyProvider();
        await keyProvider.setKey(meeting.key);
        dataKeyRef.current = await importRoomDataKey(meeting.key);
        liveRoom = new Room({
          adaptiveStream: true,
          dynacast: true,
          encryption: {
            keyProvider,
            worker: new Worker(new URL('livekit-client/e2ee-worker', import.meta.url)),
          },
          publishDefaults: { simulcast: true },
        });
        roomRef.current = liveRoom;
        liveRoom.on(RoomEvent.ConnectionStateChanged, (state) => {
          if (!mounted) return;
          setConnection(state === ConnectionState.Connected ? 'connected' : state === ConnectionState.Reconnecting ? 'reconnecting' : state.toLowerCase());
        });
        liveRoom.on(RoomEvent.Disconnected, (reason) => {
          if (!mounted) return;
          setConnection('disconnected');
          setMeetingError(reason ? `You were disconnected: ${String(reason)}` : 'The meeting connection has ended.');
        });
        liveRoom.on(RoomEvent.ParticipantConnected, () => refreshParticipants(liveRoom));
        liveRoom.on(RoomEvent.ParticipantDisconnected, () => refreshParticipants(liveRoom));
        liveRoom.on(RoomEvent.TrackSubscribed, () => refreshParticipants(liveRoom));
        liveRoom.on(RoomEvent.TrackUnsubscribed, () => refreshParticipants(liveRoom));
        liveRoom.on(RoomEvent.TrackMuted, () => refreshParticipants(liveRoom));
        liveRoom.on(RoomEvent.TrackUnmuted, () => refreshParticipants(liveRoom));
        liveRoom.on(RoomEvent.LocalTrackPublished, () => refreshParticipants(liveRoom));
        liveRoom.on(RoomEvent.LocalTrackUnpublished, () => refreshParticipants(liveRoom));
        liveRoom.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
          setActiveSpeakerIds(speakers.map((person) => person.identity));
          refreshParticipants(liveRoom);
        });
        liveRoom.on(RoomEvent.ParticipantPermissionsChanged, () => {
          setCanPublish(Boolean(liveRoom.localParticipant.permissions?.canPublish));
          refreshParticipants(liveRoom);
        });
        liveRoom.on(RoomEvent.DataReceived, async (payload, participant) => {
          try {
            if (!dataKeyRef.current || payload.byteLength < 30 || payload[0] !== 1) return;
            const iv = payload.slice(1, 13);
            const ciphertext = payload.slice(13);
            const clearBytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, dataKeyRef.current, ciphertext);
            const message = JSON.parse(new TextDecoder().decode(clearBytes));
            if (message.type === 'chat') setChat((items) => [...items, { ...message, identity: participant?.identity, author: participant?.name || 'Guest', mine: false, time: Date.now() }]);
            if (message.type === 'hand') setHands((items) => message.raised ? [...items.filter((item) => item.identity !== participant?.identity), { identity: participant?.identity, name: participant?.name || 'Guest' }] : items.filter((item) => item.identity !== participant?.identity));
            if (message.type === 'notice') setChat((items) => [...items, { type: 'notice', text: message.text, author: 'Soulsweb', time: Date.now() }]);
          } catch (error) { console.warn('Ignored unreadable or unauthenticated data packet', error); }
        });

        await liveRoom.setE2EEEnabled(true);
        await liveRoom.connect(meeting.serverUrl, meeting.token);
        if (!mounted) return;
        await liveRoom.localParticipant.setMicrophoneEnabled(Boolean(meeting.role === 'host'));
        await liveRoom.localParticipant.setCameraEnabled(Boolean(meeting.role === 'host'));
        setMicOn(meeting.role === 'host');
        setCameraOn(meeting.role === 'host');
        setCanPublish(Boolean(liveRoom.localParticipant.permissions?.canPublish));
        setConnection('connected');
        refreshParticipants(liveRoom);
      } catch (error) {
        console.error(error);
        if (mounted) {
          setMeetingError(error.message || 'Unable to connect. Check the meeting link and your camera permissions.');
          setConnection('disconnected');
        }
      }
    };
    connect();
    return () => {
      mounted = false;
      liveRoom?.disconnect();
      roomRef.current = null;
    };
  }, [meeting, refreshParticipants]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat, panel]);

  useEffect(() => {
    if (!settingsOpen) return;
    navigator.mediaDevices?.enumerateDevices?.().then((devices) => {
      const grouped = { audioinput: [], videoinput: [], audiooutput: [] };
      devices.forEach((device) => { if (grouped[device.kind]) grouped[device.kind].push(device); });
      setDeviceList(grouped);
      setSelectedMic((current) => current || grouped.audioinput[0]?.deviceId || '');
      setSelectedCamera((current) => current || grouped.videoinput[0]?.deviceId || '');
      setSelectedSpeaker((current) => current || grouped.audiooutput[0]?.deviceId || '');
    }).catch(() => {});
  }, [settingsOpen]);

  const hostRequest = useCallback(async (path, method = 'POST', body = {}) => {
    return api(path, { method, headers: { 'x-soulsweb-host': meeting.hostSecret || '' }, body: JSON.stringify(body) });
  }, [meeting.hostSecret]);

  const sendData = useCallback(async (data, destinationIdentities) => {
    const current = roomRef.current;
    if (!current) return;
    try {
      if (!dataKeyRef.current) throw new Error('The secure chat channel is not ready yet.');
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const plaintext = new TextEncoder().encode(JSON.stringify(data));
      const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, dataKeyRef.current, plaintext));
      const packet = new Uint8Array(1 + iv.length + encrypted.length);
      packet[0] = 1;
      packet.set(iv, 1);
      packet.set(encrypted, 1 + iv.length);
      const options = { reliable: true };
      if (destinationIdentities?.length) options.destinationIdentities = destinationIdentities;
      await current.localParticipant.publishData(packet, options);
    } catch (error) { setMeetingError(error.message || 'Could not send that message.'); }
  }, []);

  const toggleMic = async () => {
    if (!canPublish) return;
    try {
      const next = !micOn;
      await roomRef.current?.localParticipant.setMicrophoneEnabled(next, selectedMic ? { deviceId: selectedMic } : undefined);
      setMicOn(next);
      setRevision((v) => v + 1);
    } catch (error) { setMeetingError(error.message); }
  };
  const toggleCamera = async () => {
    if (!canPublish) return;
    try {
      const next = !cameraOn;
      await roomRef.current?.localParticipant.setCameraEnabled(next, selectedCamera ? { deviceId: selectedCamera } : undefined);
      setCameraOn(next);
      setRevision((v) => v + 1);
    } catch (error) { setMeetingError(error.message); }
  };
  const toggleScreen = async () => {
    if (!canPublish) return;
    try {
      const next = !screenOn;
      await roomRef.current?.localParticipant.setScreenShareEnabled(next);
      setScreenOn(next);
      setRevision((v) => v + 1);
    } catch (error) { setMeetingError(error.message); }
  };
  const toggleHand = async () => {
    const next = !handRaised;
    setHandRaised(next);
    setHands((items) => next ? [...items.filter((item) => item.identity !== roomRef.current?.localParticipant.identity), { identity: roomRef.current?.localParticipant.identity, name: meeting.participantName }] : items.filter((item) => item.identity !== roomRef.current?.localParticipant.identity));
    await sendData({ type: 'hand', raised: next }, !isHost && meeting.hostIdentity ? [meeting.hostIdentity] : undefined);
  };
  const submitChat = async (event) => {
    event?.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    const packet = { type: 'chat', text, author: meeting.participantName };
    setChat((items) => [...items, { ...packet, identity: roomRef.current?.localParticipant.identity, mine: true, time: Date.now() }]);
    setChatInput('');
    await sendData(packet);
  };

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { setMeetingError('Copy was blocked by the browser. Copy the invitation link from the address bar.'); }
  };

  const toggleLock = async () => {
    try {
      const data = await hostRequest(`/api/rooms/${meeting.roomName}/lock`, 'PATCH', { locked: !roomLocked });
      setRoomLocked(data.locked);
    } catch (error) { setMeetingError(error.message); }
  };

  const promote = async (identity) => {
    try { await hostRequest(`/api/rooms/${meeting.roomName}/participants/${encodeURIComponent(identity)}/promote`); }
    catch (error) { setMeetingError(error.message); }
  };
  const demote = async (identity) => {
    try { await hostRequest(`/api/rooms/${meeting.roomName}/participants/${encodeURIComponent(identity)}/demote`); }
    catch (error) { setMeetingError(error.message); }
  };
  const removeParticipant = async (identity) => {
    try { await hostRequest(`/api/rooms/${meeting.roomName}/participants/${encodeURIComponent(identity)}`, 'DELETE'); }
    catch (error) { setMeetingError(error.message); }
  };
  const endMeeting = async () => {
    try {
      await hostRequest(`/api/rooms/${meeting.roomName}`, 'DELETE');
      roomRef.current?.disconnect();
      onLeave();
    } catch (error) { setMeetingError(error.message); }
  };

  const people = useMemo(() => participants.map((participant) => ({
    identity: participant.identity,
    name: participant.name || (participant.identity === roomRef.current?.localParticipant.identity ? meeting.participantName : 'Guest'),
    isLocal: participant.identity === roomRef.current?.localParticipant.identity,
    canPublish: Boolean(participant.permissions?.canPublish),
    isSpeaking: Boolean(participant.isSpeaking) || activeSpeakerIds.includes(participant.identity),
  })), [participants, activeSpeakerIds, meeting.participantName, revision]);
  const speaker = people.find((person) => person.isSpeaking) || people.find((person) => person.canPublish) || people[0];
  const largeRoom = people.length > 8;
  const visiblePeople = largeRoom ? people.filter((person) => person.canPublish || person.identity === speaker?.identity).slice(0, 8) : people.slice(0, 9);

  if (meetingError && connection === 'disconnected') {
    return <div className="connection-error"><div className="error-orb"><CircleAlert size={30} /></div><h2>We couldn't connect</h2><p>{meetingError}</p><button className="primary-btn" onClick={onLeave}>Back to Soulsweb</button></div>;
  }

  return (
    <div className="meeting-app">
      <header className="meeting-topbar">
        <div className="meeting-brand"><BrandMark /><span>souls<span>web</span></span><span className="brand-divider" /></div>
        <div className="meeting-title-block"><div className="meeting-title-line"><h1>{meeting.title || 'Soulsweb gathering'}</h1><span className="live-pill"><i /> LIVE</span></div><div className="meeting-meta"><span>Room {meeting.roomName.toUpperCase()}</span><span className="meta-dot">·</span><span>{people.length.toLocaleString()} here</span><span className="meta-dot">·</span><span className="secure-meta"><LockKeyhole size={12} /> Media & chat end-to-end encrypted</span></div></div>
        <div className="meeting-top-actions"><div className={`connection-badge ${connection}`}><span className="connection-dot" />{connection === 'connected' ? 'Connected' : connection === 'reconnecting' ? 'Reconnecting' : connection}</div><button className="top-icon-btn" onClick={copyInvite} title="Copy secure invite"><Copy size={17} />{copied ? 'Copied' : 'Invite'}</button><button className="top-icon-btn settings-top" onClick={() => setSettingsOpen(true)} title="Settings"><Settings size={18} /></button></div>
      </header>

      <div className="meeting-body">
        <main className="stage-column">
          {meetingError && <div className="inline-error"><CircleAlert size={15} />{meetingError}<button onClick={() => setMeetingError('')}><X size={14} /></button></div>}
          {connection !== 'connected' && <div className="connecting-banner"><span className="spinner" />{connection === 'reconnecting' ? 'Restoring your connection…' : 'Connecting securely to your room…'}</div>}
          <div className={`stage-area ${largeRoom ? 'stage-large' : ''}`}>
            {visiblePeople.length > 0 ? (
              <div className={`video-grid grid-${Math.min(visiblePeople.length, 4)} ${largeRoom ? 'speaker-grid' : ''}`}>
                {visiblePeople.slice(0, 4).map((person) => {
                  const participant = participants.find((item) => item.identity === person.identity);
                  return participant ? <ParticipantTile key={person.identity} participant={participant} isLocal={person.isLocal} isSpeaking={person.isSpeaking} revision={revision} canPublish={person.canPublish} /> : null;
                })}
                {people.length > 4 && !largeRoom && <div className="more-tile"><div className="more-stack"><span>+{people.length - 4}</span></div><b>More people</b><small>Open participants to see everyone</small></div>}
              </div>
            ) : <div className="empty-stage"><div className="empty-stage-icon"><AudioLines size={32} /></div><h2>Your room is open</h2><p>Invite people to join this conversation.</p><button className="secondary-btn" onClick={copyInvite}><Copy size={15} /> Copy invitation link</button></div>}
            {largeRoom && <div className="large-room-note"><Radio size={14} /> Audience mode · {people.length.toLocaleString()} participants</div>}
            <div className="stage-bottom-meta"><span className="stage-record-indicator"><span /> Session active</span><span><Wifi size={14} /> Low-latency media</span></div>
          </div>

          <div className="controls-wrap">
            <div className="control-group main-controls">
              <ControlButton icon={micOn ? <Mic size={20} /> : <MicOff size={20} />} label={micOn ? 'Mute' : 'Unmute'} active={micOn} disabled={!canPublish} danger={!micOn} onClick={toggleMic} />
              <ControlButton icon={cameraOn ? <Video size={20} /> : <VideoOff size={20} />} label={cameraOn ? 'Stop video' : 'Start video'} active={cameraOn} disabled={!canPublish} danger={!cameraOn} onClick={toggleCamera} />
              <ControlButton icon={<MonitorUp size={20} />} label={screenOn ? 'Stop share' : 'Share screen'} active={screenOn} disabled={!canPublish} onClick={toggleScreen} />
              {!isHost && <ControlButton icon={<Hand size={20} />} label={handRaised ? 'Lower hand' : 'Raise hand'} active={handRaised} onClick={toggleHand} />}
              {isHost && <ControlButton icon={roomLocked ? <Lock size={20} /> : <LockKeyhole size={20} />} label={roomLocked ? 'Unlock room' : 'Lock room'} active={roomLocked} onClick={toggleLock} />}
            </div>
            <div className="control-group side-controls">
              <ControlButton icon={<MessageCircle size={20} />} label="Chat" active={panel === 'chat'} onClick={() => setPanel(panel === 'chat' ? '' : 'chat')} count={chat.length > 0 ? chat.filter((item) => !item.mine && item.type !== 'notice').length : 0} />
              <ControlButton icon={<Users size={20} />} label="People" active={panel === 'people'} onClick={() => setPanel(panel === 'people' ? '' : 'people')} count={people.length} />
              <ControlButton icon={<Settings size={20} />} label="Settings" onClick={() => setSettingsOpen(true)} />
              <button className="leave-control" onClick={isHost ? endMeeting : () => { roomRef.current?.disconnect(); onLeave(); }}><PhoneOff size={19} /><span>{isHost ? 'End' : 'Leave'}</span></button>
            </div>
          </div>
          {!canPublish && !isHost && <div className="audience-hint">You're in audience mode. Raise your hand to ask the host to bring you on stage.</div>}
        </main>

        {panel && <aside className="side-panel">
          <div className="panel-header"><div><h2>{panel === 'chat' ? 'Room chat' : 'People'}</h2><p>{panel === 'chat' ? 'Messages are encrypted with this room.' : `${people.length.toLocaleString()} in this gathering`}</p></div><button className="panel-close" onClick={() => setPanel('')}><X size={18} /></button></div>
          {panel === 'chat' ? <>
            <div className="chat-list">
              {chat.length === 0 && <div className="chat-empty"><div><MessageCircle size={21} /></div><b>Start the conversation</b><span>Send a message to everyone in the room.</span></div>}
              {chat.map((message, index) => <div className={`chat-message ${message.mine ? 'mine' : ''} ${message.type === 'notice' ? 'notice' : ''}`} key={`${message.time}-${index}`}>
                {message.type === 'notice' ? <span>{message.text}</span> : <><div className="chat-author-row"><b>{message.mine ? 'You' : message.author}</b><time>{new Date(message.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></div><p>{message.text}</p></>}
              </div>)}
              <div ref={chatEndRef} />
            </div>
            <form className="chat-compose" onSubmit={submitChat}><input value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="Write a message…" maxLength={800} /><button type="submit" disabled={!chatInput.trim()}><Send size={17} /></button></form>
            <div className="chat-encryption-note"><LockKeyhole size={12} /> End-to-end encrypted messages</div>
          </> : <>
            <div className="people-search"><UserRound size={16} /><input placeholder="Find someone" value={participantFilter} onChange={(e) => setParticipantFilter(e.target.value)} /></div>
            {isHost && hands.length > 0 && <div className="hand-queue"><div className="queue-title"><Hand size={14} /> Speaking requests <span>{hands.length}</span></div>{hands.slice(0, 40).map((person) => <div className="queue-person" key={person.identity}><span className="mini-avatar lavender">{makeAvatar(person.name)}</span><b>{person.name}</b><button onClick={() => promote(person.identity)}>Bring on stage</button></div>)}</div>}
            <div className="people-list">
              <div className="people-section-label">IN THIS ROOM</div>
              {people.filter((person) => person.name.toLowerCase().includes(participantFilter.toLowerCase())).slice(0, 120).map((person) => <div className="person-row" key={person.identity}>
                <span className={`mini-avatar ${person.isLocal ? 'purple' : 'blue'}`}>{makeAvatar(person.name)}</span>
                <div className="person-info"><b>{person.name}{person.isLocal ? ' (You)' : ''}</b><small>{person.identity === roomRef.current?.localParticipant.identity ? 'Your device' : person.canPublish ? 'On stage' : 'Audience'}</small></div>
                {person.canPublish ? <Mic size={15} className="person-mic" /> : <Headphones size={15} className="person-mic" />}
                {isHost && !person.isLocal && (person.canPublish ? <button className="person-action" title="Move to audience" onClick={() => demote(person.identity)}><UserMinus size={15} /></button> : <button className="person-action" title="Promote to speaker" onClick={() => promote(person.identity)}><UserPlus size={15} /></button>)}
                {isHost && !person.isLocal && <button className="person-action remove" title="Remove from room" onClick={() => removeParticipant(person.identity)}><X size={15} /></button>}
              </div>)}
              {people.filter((person) => person.name.toLowerCase().includes(participantFilter.toLowerCase())).length > 120 && <div className="people-more-note">Showing 120 participants. Search by name to find others.</div>}
            </div>
            <div className="people-footer"><ShieldCheck size={14} /> Hosts control who can share audio and video.</div>
          </>}
        </aside>}
      </div>

      {settingsOpen && <SettingsModal
        onClose={() => setSettingsOpen(false)} deviceList={deviceList}
        selectedMic={selectedMic} setSelectedMic={setSelectedMic}
        selectedCamera={selectedCamera} setSelectedCamera={setSelectedCamera}
        selectedSpeaker={selectedSpeaker} setSelectedSpeaker={setSelectedSpeaker}
        room={roomRef.current} canPublish={canPublish}
      />}
    </div>
  );
}

function ParticipantTile({ participant, isLocal, isSpeaking, revision, canPublish }) {
  const videoRef = useRef(null);
  const audioRef = useRef(null);
  const [hasVideo, setHasVideo] = useState(false);
  const camera = participant.getTrackPublication(Track.Source.Camera);
  const screen = participant.getTrackPublication(Track.Source.ScreenShare);
  const videoPublication = screen?.track ? screen : camera;
  const videoTrack = videoPublication?.track;
  const micPublication = participant.getTrackPublication(Track.Source.Microphone);
  const muted = micPublication?.isMuted ?? !canPublish;
  const displayName = participant.name || participant.identity || 'Guest';

  useEffect(() => {
    if (!videoRef.current || !videoTrack) {
      setHasVideo(false);
      return undefined;
    }
    try {
      videoTrack.attach(videoRef.current);
      setHasVideo(true);
    } catch { setHasVideo(false); }
    return () => { try { videoTrack.detach(videoRef.current); } catch { /* already detached */ } };
  }, [videoTrack, revision]);

  useEffect(() => {
    if (!audioRef.current || isLocal) return undefined;
    const publications = Array.from(participant.trackPublications.values()).filter((publication) => publication.kind === Track.Kind.Audio && publication.track);
    const elements = publications.map((publication) => {
      const element = document.createElement('audio');
      element.autoplay = true;
      element.playsInline = true;
      element.style.display = 'none';
      publication.track.attach(element);
      audioRef.current?.appendChild(element);
      return { track: publication.track, element };
    });
    return () => elements.forEach(({ track, element }) => { try { track.detach(element); } catch { /* already detached */ } element.remove(); });
  }, [participant, isLocal, revision]);

  return <div className={`participant-tile ${isSpeaking ? 'speaking' : ''} ${isLocal ? 'local-tile' : ''} ${screen?.track ? 'screen-tile' : ''}`}>
    <video ref={videoRef} autoPlay playsInline muted={isLocal} className={hasVideo ? 'video-visible' : 'video-hidden'} />
    <div ref={audioRef} className="audio-mount" />
    {!hasVideo && <div className="participant-placeholder"><div className={`avatar-large ${isLocal ? 'avatar-local' : ''}`}>{makeAvatar(displayName)}</div><span>{canPublish ? 'Camera off' : 'Listening in'}</span></div>}
    <div className="tile-gradient" />
    <div className="tile-name"><span className="tile-avatar-small">{makeAvatar(displayName)}</span><b>{displayName}{isLocal ? ' (You)' : ''}</b>{muted ? <MicOff size={14} /> : <Mic size={14} />}</div>
    {isSpeaking && <span className="speaking-badge"><AudioLines size={12} /> Speaking</span>}
    {screen?.track && <span className="screen-badge"><MonitorUp size={12} /> Sharing screen</span>}
  </div>;
}

function ControlButton({ icon, label, onClick, active, danger, disabled, count }) {
  return <button className={`control-button ${active ? 'control-active' : ''} ${danger ? 'control-danger' : ''} ${disabled ? 'control-disabled' : ''}`} onClick={onClick} disabled={disabled} title={label}>
    <span className="control-icon">{icon}{count > 0 && <i className="control-count">{count > 99 ? '99+' : count}</i>}</span><span className="control-label">{label}</span>
  </button>;
}

function SettingsModal({ onClose, deviceList, selectedMic, setSelectedMic, selectedCamera, setSelectedCamera, selectedSpeaker, setSelectedSpeaker, room, canPublish }) {
  const switchDevice = async (kind, id) => {
    if (!id || !room) return;
    try { await room.switchActiveDevice(kind, id); } catch (error) { console.error('Device switch failed', error); }
  };
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="settings-modal">
      <div className="modal-heading"><div><span className="modal-kicker">YOUR EXPERIENCE</span><h2>Meeting settings</h2><p>Choose how you connect and experience Soulsweb.</p></div><button onClick={onClose} className="panel-close"><X size={19} /></button></div>
      <div className="settings-section"><div className="settings-section-title"><Mic size={17} /><span>Microphone</span></div><select value={selectedMic} onChange={(e) => { setSelectedMic(e.target.value); switchDevice('audioinput', e.target.value); }} disabled={!canPublish}><option value="">System default</option>{deviceList.audioinput.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}</select></div>
      <div className="settings-section"><div className="settings-section-title"><Video size={17} /><span>Camera</span></div><select value={selectedCamera} onChange={(e) => { setSelectedCamera(e.target.value); switchDevice('videoinput', e.target.value); }} disabled={!canPublish}><option value="">System default</option>{deviceList.videoinput.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Camera ${index + 1}`}</option>)}</select></div>
      <div className="settings-section"><div className="settings-section-title"><Volume2 size={17} /><span>Speaker</span></div><select value={selectedSpeaker} onChange={(e) => { setSelectedSpeaker(e.target.value); switchDevice('audiooutput', e.target.value); }}><option value="">System default</option>{deviceList.audiooutput.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Speaker ${index + 1}`}</option>)}</select></div>
      <div className="settings-security"><div className="security-icon"><ShieldCheck size={18} /></div><div><b>End-to-end encryption is active</b><span>Audio, video and chat are encrypted with the invitation key. Soulsweb's media server cannot decrypt them.</span></div><Check size={17} /></div>
      <div className="settings-modal-footer"><span><SlidersHorizontal size={14} /> Device preferences</span><button onClick={onClose}>Done</button></div>
    </div>
  </div>;
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);

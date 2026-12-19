/* Soulsweb — static, browser-only WebRTC app. No API calls, CDNs, STUN, or TURN. */
(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const store = {
    displayName: localStorage.getItem('soulsweb.displayName') || '',
    theme: localStorage.getItem('soulsweb.theme') || 'dark',
    cameraId: localStorage.getItem('soulsweb.cameraId') || '',
    microphoneId: localStorage.getItem('soulsweb.microphoneId') || '',
    speakerId: localStorage.getItem('soulsweb.speakerId') || ''
  };

  const state = {
    role: null,
    title: 'Private meeting',
    roomId: '',
    myName: '',
    peerName: 'Guest',
    pc: null,
    dataChannel: null,
    localStream: null,
    remoteStream: null,
    cameraTrack: null,
    screenTrack: null,
    previewStream: null,
    previewAudioContext: null,
    previewAnalyser: null,
    previewMeterFrame: null,
    micEnabled: true,
    cameraEnabled: true,
    answerSignal: '',
    offerSignal: '',
    connectedAt: null,
    clockInterval: null,
    timer: null,
    lastPanel: 'connection',
    unread: 0
  };

  const toastNode = $('#toast');
  function toast(message, duration = 2800) {
    if (!toastNode) return;
    toastNode.textContent = message;
    toastNode.classList.add('show');
    clearTimeout(state.timer);
    state.timer = setTimeout(() => toastNode.classList.remove('show'), duration);
  }
  function meetingToast(message, duration = 2600) {
    const node = $('#meetingToast');
    node.textContent = message;
    node.classList.add('show');
    setTimeout(() => node.classList.remove('show'), duration);
  }
  function initials(name) {
    const clean = (name || 'Y').trim();
    return (clean.split(/\s+/).map(part => part[0]).join('').slice(0, 2) || 'Y').toUpperCase();
  }
  function currentName() {
    return ($('#displayName')?.value || store.displayName || '').trim() || 'Guest';
  }
  function safeText(value) { return String(value ?? '').replace(/[<>]/g, ''); }
  function setProfileName(name) {
    const finalName = name || 'Your space';
    $('#sidebarName').textContent = finalName;
    $('#sidebarAvatar').textContent = initials(finalName);
    $('#topAvatar').textContent = initials(finalName);
    $('#localAvatar').textContent = initials(finalName);
  }
  function applyTheme(theme) {
    store.theme = theme === 'light' ? 'light' : 'dark';
    document.body.classList.toggle('light-theme', store.theme === 'light');
    $$('[data-theme-choice]').forEach(button => button.classList.toggle('selected', button.dataset.themeChoice === store.theme));
  }

  // Navigation
  function showPage(page) {
    const target = page === 'settings' ? 'settings' : 'home';
    $('#homePage').classList.toggle('active', target === 'home');
    $('#settingsPage').classList.toggle('active', target === 'settings');
    $('#topbarTitle').textContent = target === 'home' ? 'Overview' : 'Settings';
    $$('.nav-item[data-page]').forEach(button => button.classList.toggle('active', button.dataset.page === target));
    $('#sidebar').classList.remove('mobile-open');
    if (target === 'settings') fillSettings();
    else if (state.previewStream) stopDevicePreview('Preview stopped when you left Settings.');
  }
  $$('[data-page]').forEach(button => button.addEventListener('click', () => showPage(button.dataset.page)));
  $('#settingsBack').addEventListener('click', () => showPage('home'));
  $('#profileSettings').addEventListener('click', () => showPage('settings'));
  $('#topAvatar').addEventListener('click', () => showPage('settings'));
  $('#mobileMenu').addEventListener('click', () => $('#sidebar').classList.toggle('mobile-open'));
  document.addEventListener('click', event => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'open-create') openCreateModal();
    if (action === 'open-join') openJoinModal();
  });

  // Modal helpers and signaling file format.
  function openModal() {
    $('#modalBackdrop').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function closeModal() {
    $('#modalBackdrop').hidden = true;
    document.body.style.overflow = '';
  }
  $('#modalClose').addEventListener('click', closeModal);
  $('#modalBackdrop').addEventListener('click', event => { if (event.target === $('#modalBackdrop')) closeModal(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !$('#modalBackdrop').hidden) closeModal(); });

  function showModalFrame(step, title, description, bodyHtml) {
    $('#modalStepLabel').textContent = step;
    $('#modalTitle').textContent = title;
    $('#modalDescription').textContent = description;
    $('#modalBody').innerHTML = bodyHtml;
    openModal();
  }
  function openCreateModal() {
    const defaultTitle = `Soulsweb conversation · ${new Date().toLocaleDateString()}`;
    showModalFrame('START A PRIVATE CONVERSATION', 'Create a meeting', 'Create a direct invitation for one guest. Both people exchange a short connection file or text to establish the call.', `
      <form class="modal-form" id="createMeetingForm">
        <div class="modal-field"><label for="hostName">YOUR DISPLAY NAME</label><input id="hostName" maxlength="32" value="${safeText(store.displayName)}" placeholder="e.g. Yaw Akan" required></div>
        <div class="modal-field"><label for="meetingTopic">MEETING NAME</label><input id="meetingTopic" maxlength="64" value="${safeText(defaultTitle)}" placeholder="Private conversation"></div>
        <div class="modal-note"><svg viewBox="0 0 24 24"><path d="M12 3 4.5 6v5.2c0 4.6 3.1 8.1 7.5 9.8 4.4-1.7 7.5-5.2 7.5-9.8V6L12 3Z"/><path d="m9 12 2 2 4-4"/></svg><span><strong>No meeting server is used.</strong> Your browser prepares a one-time offer. Share it privately with one guest, then import their answer to connect.</span></div>
        <div class="modal-note"><svg viewBox="0 0 24 24"><path d="M12 9v4m0 4h.01M10.3 4.9 2.8 18a1.5 1.5 0 0 0 1.3 2.2h15.8a1.5 1.5 0 0 0 1.3-2.2l-7.5-13.1a1.5 1.5 0 0 0-2.6 0Z"/></svg><span>Direct internet connections are not guaranteed. This version has no STUN or TURN relay and may only connect on compatible networks.</span></div>
        <button class="button button-primary full-button" type="submit" id="createMeetingButton">Prepare invitation <svg viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></button>
      </form>`);
    $('#createMeetingForm').addEventListener('submit', startHostFlow);
  }

  function openJoinModal() {
    showModalFrame('JOIN A PRIVATE CONVERSATION', 'Join a meeting', 'Paste the invitation text or load the .soul invitation file sent to you by the host.', `
      <form class="modal-form" id="joinMeetingForm">
        <div class="modal-field"><label for="guestName">YOUR DISPLAY NAME</label><input id="guestName" maxlength="32" value="${safeText(store.displayName)}" placeholder="Your name" required></div>
        <div class="modal-field"><label for="offerInput">HOST INVITATION</label><textarea id="offerInput" spellcheck="false" placeholder="Paste the Soulsweb invitation text here…" required></textarea><label class="file-import-label"><input type="file" id="offerFile" accept=".soul,.json,application/json,text/plain">↥ Load invitation file</label></div>
        <div class="modal-note"><svg viewBox="0 0 24 24"><path d="M12 3 4.5 6v5.2c0 4.6 3.1 8.1 7.5 9.8 4.4-1.7 7.5-5.2 7.5-9.8V6L12 3Z"/><path d="m9 12 2 2 4-4"/></svg><span>Your camera and microphone are accessed only when you choose to prepare a connection.</span></div>
        <div id="joinError" class="modal-error" hidden></div>
        <button class="button button-primary full-button" type="submit" id="joinMeetingButton">Prepare my answer <svg viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></button>
      </form>`);
    $('#offerFile').addEventListener('change', async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      try { $('#offerInput').value = await file.text(); }
      catch { showJoinError('Could not read that invitation file.'); }
    });
    $('#joinMeetingForm').addEventListener('submit', startGuestFlow);
  }

  function signalText(type, description, extra = {}) {
    const payload = {
      app: 'soulsweb',
      version: 1,
      type,
      roomId: state.roomId,
      title: state.title,
      from: state.myName,
      description: { type: description.type, sdp: description.sdp },
      createdAt: new Date().toISOString(),
      ...extra
    };
    return JSON.stringify(payload);
  }
  function parseSignal(value, expectedType) {
    let parsed;
    try { parsed = JSON.parse(value.trim()); } catch { throw new Error('This does not look like a valid Soulsweb connection file. Copy the complete invitation or answer text.'); }
    if (parsed.app !== 'soulsweb' || parsed.version !== 1 || parsed.type !== expectedType || !parsed.description?.type || !parsed.description?.sdp) {
      throw new Error(`Invalid Soulsweb ${expectedType}. Make sure you selected the correct file or copied the full text.`);
    }
    if (parsed.description.sdp.length > 250000) throw new Error('The connection file is too large to process.');
    return parsed;
  }
  function waitForIceGathering(pc, timeoutMs = 18000) {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise(resolve => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', onState);
        resolve();
      };
      const onState = () => { if (pc.iceGatheringState === 'complete') finish(); };
      const timer = setTimeout(finish, timeoutMs);
      pc.addEventListener('icegatheringstatechange', onState);
    });
  }
  function getPeerConnection() {
    // Intentionally no STUN/TURN servers: this is a fully standalone build.
    return new RTCPeerConnection({ iceServers: [], bundlePolicy: 'max-bundle' });
  }
  function showJoinError(message) {
    const node = $('#joinError');
    if (!node) { toast(message, 4000); return; }
    node.textContent = message;
    node.hidden = false;
  }

  function mediaErrorMessage(error) {
    const name = error?.name || 'UnknownError';
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      return 'Camera and microphone access requires a secure website address (HTTPS). Open the published GitHub Pages URL, not an HTTP preview or an embedded copy.';
    }
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return 'Camera or microphone permission was blocked. Use the permissions icon beside the browser address bar, allow Camera and Microphone for Soulsweb, then try again.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No compatible camera or microphone was found. Connect a device and try again.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'The camera or microphone is already being used by another application, or the device could not be opened. Close other apps using it and retry.';
    }
    if (name === 'OverconstrainedError') {
      return 'The selected camera or microphone is unavailable. Choose a different device in Settings and try again.';
    }
    if (name === 'AbortError') return 'The browser could not start the camera or microphone. Retry the device test.';
    return `Could not access the camera or microphone (${name}). Check browser permission and device availability, then retry.`;
  }

  function selectedMediaConstraints() {
    const cameraId = $('#cameraSelect')?.value || store.cameraId;
    const microphoneId = $('#microphoneSelect')?.value || store.microphoneId;
    return {
      audio: microphoneId ? { deviceId: { exact: microphoneId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true } : { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: cameraId ? { deviceId: { exact: cameraId }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } } : { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 }, facingMode: 'user' }
    };
  }

  async function requestCameraAndMicrophone() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw new Error(mediaErrorMessage({ name: 'NotAllowedError' }));
    }
    const constraints = selectedMediaConstraints();
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (combinedError) {
      // Try each source separately. This lets a user continue with audio-only or
      // camera-only when the other device is absent or its permission is denied.
      let audioStream = null;
      let videoStream = null;
      let audioError = null;
      let videoError = null;
      try { audioStream = await navigator.mediaDevices.getUserMedia({ audio: constraints.audio, video: false }); }
      catch (error) { audioError = error; }
      try { videoStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: constraints.video }); }
      catch (error) { videoError = error; }
      const tracks = [ ...(audioStream?.getAudioTracks() || []), ...(videoStream?.getVideoTracks() || []) ];
      if (!tracks.length) {
        const error = audioError || videoError || combinedError;
        throw new Error(mediaErrorMessage(error));
      }
      return new MediaStream(tracks);
    }
  }

  async function acquireLocalMedia() {
    // Reuse the explicit pre-call test stream. This avoids a second prompt and
    // guarantees the tested, selected devices are the ones sent to the peer.
    if (state.previewStream && state.previewStream.getTracks().some(track => track.readyState === 'live')) {
      state.localStream = state.previewStream;
      state.previewStream = null;
      stopPreviewMeterOnly();
      $('#devicePreview').srcObject = null;
      setDevicePreviewUI(false, 'Camera and microphone are now active in your meeting.');
    } else {
      state.localStream = await requestCameraAndMicrophone();
    }
    state.cameraTrack = state.localStream.getVideoTracks()[0] || null;
    state.micEnabled = state.localStream.getAudioTracks().some(track => track.enabled && track.readyState === 'live');
    state.cameraEnabled = !!(state.cameraTrack && state.cameraTrack.readyState === 'live');
    state.localStream.getTracks().forEach(track => {
      track.addEventListener('ended', () => {
        if (track.kind === 'audio') state.micEnabled = false;
        if (track.kind === 'video') state.cameraEnabled = false;
        updateControlButtons();
        updateVideoLayout();
        meetingToast(`${track.kind === 'audio' ? 'Microphone' : 'Camera'} disconnected.`);
      });
    });
    $('#localVideo').srcObject = state.localStream;
    $('#localVideo').muted = true;
    $('#localVideo').play().catch(() => {});
    updateControlButtons();
  }

  function setDevicePreviewUI(active, message) {
    const button = $('#toggleDevicePreview');
    if (button) button.textContent = active ? 'Stop device test' : 'Enable camera & microphone';
    const indicator = $('#deviceLiveIndicator');
    if (indicator) {
      indicator.textContent = active ? 'LIVE' : 'OFF';
      indicator.classList.toggle('active', active);
    }
    const status = $('#devicePermissionStatus');
    if (status && message) status.textContent = message;
    $('#devicePreviewPlaceholder').hidden = !!(active && state.previewStream?.getVideoTracks().some(track => track.readyState === 'live'));
  }

  function stopPreviewMeterOnly() {
    if (state.previewMeterFrame) cancelAnimationFrame(state.previewMeterFrame);
    state.previewMeterFrame = null;
    state.previewAnalyser = null;
    if (state.previewAudioContext) {
      state.previewAudioContext.close().catch(() => {});
      state.previewAudioContext = null;
    }
    const bar = $('#micLevelBar');
    const text = $('#micLevelText');
    if (bar) bar.style.width = '0%';
    if (text) text.textContent = 'Not tested';
  }

  function startPreviewMeter(stream) {
    stopPreviewMeterOnly();
    const audioTrack = stream.getAudioTracks()[0];
    if (!audioTrack || !window.AudioContext) {
      $('#micLevelText').textContent = 'Mic unavailable';
      return;
    }
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) throw new Error('Audio analyser is not supported');
      const context = new AudioContextClass();
      const source = context.createMediaStreamSource(new MediaStream([audioTrack]));
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      state.previewAudioContext = context;
      state.previewAnalyser = analyser;
      const samples = new Uint8Array(analyser.fftSize);
      const draw = () => {
        if (!state.previewAnalyser) return;
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) {
          const value = (sample - 128) / 128;
          sum += value * value;
        }
        const rms = Math.sqrt(sum / samples.length);
        const percent = Math.min(100, Math.round(rms * 360));
        $('#micLevelBar').style.width = `${percent}%`;
        $('#micLevelText').textContent = percent > 4 ? 'Input detected' : 'Listening';
        state.previewMeterFrame = requestAnimationFrame(draw);
      };
      context.resume().then(draw).catch(() => { $('#micLevelText').textContent = 'Tap to test'; });
    } catch {
      $('#micLevelText').textContent = 'Meter unavailable';
    }
  }

  async function startDevicePreview() {
    if (state.previewStream) return;
    const button = $('#toggleDevicePreview');
    button.disabled = true;
    button.textContent = 'Requesting access…';
    try {
      const stream = await requestCameraAndMicrophone();
      state.previewStream = stream;
      const video = $('#devicePreview');
      video.srcObject = stream;
      video.muted = true;
      await video.play().catch(() => {});
      const videoTrack = stream.getVideoTracks()[0];
      const audioTrack = stream.getAudioTracks()[0];
      stream.getTracks().forEach(track => track.addEventListener('ended', () => {
        if (state.previewStream === stream) stopDevicePreview('A device was disconnected.');
      }));
      $('#devicePreviewPlaceholder').hidden = !!videoTrack;
      startPreviewMeter(stream);
      const details = [videoTrack ? 'camera ready' : 'camera unavailable', audioTrack ? 'microphone ready' : 'microphone unavailable'];
      setDevicePreviewUI(true, `Device test active: ${details.join(' · ')}. This preview stays on your device.`);
      await enumerateDevices();
    } catch (error) {
      setDevicePreviewUI(false, mediaErrorMessage(error));
      toast(mediaErrorMessage(error), 5200);
    } finally {
      button.disabled = false;
      if (!state.previewStream) button.textContent = 'Enable camera & microphone';
    }
  }

  function stopDevicePreview(message = 'Camera and microphone preview stopped.') {
    for (const track of state.previewStream?.getTracks() || []) track.stop();
    state.previewStream = null;
    stopPreviewMeterOnly();
    $('#devicePreview').srcObject = null;
    $('#devicePreviewPlaceholder').hidden = false;
    setDevicePreviewUI(false, message);
  }

  $('#toggleDevicePreview').addEventListener('click', () => {
    if (state.previewStream) stopDevicePreview();
    else startDevicePreview();
  });
  function addMediaTransceivers(pc) {
    const audio = pc.addTransceiver('audio', { direction: 'sendrecv' });
    const video = pc.addTransceiver('video', { direction: 'sendrecv' });
    return { audio, video };
  }
  async function attachLocalTracks(pc) {
    const audioTransceiver = pc.getTransceivers().find(item => item.receiver?.track?.kind === 'audio');
    const videoTransceiver = pc.getTransceivers().find(item => item.receiver?.track?.kind === 'video');
    const audioTrack = state.localStream?.getAudioTracks()[0] || null;
    const videoTrack = state.localStream?.getVideoTracks()[0] || null;
    if (audioTransceiver) await audioTransceiver.sender.replaceTrack(audioTrack);
    if (videoTransceiver) await videoTransceiver.sender.replaceTrack(videoTrack);
  }
  function setupPeerHandlers(pc, isHost) {
    state.remoteStream = new MediaStream();
    pc.ontrack = event => {
      const track = event.track;
      if (!state.remoteStream.getTracks().some(item => item.id === track.id)) state.remoteStream.addTrack(track);
      $('#remoteVideo').srcObject = state.remoteStream;
      $('#remoteVideo').play().then(() => { $('#enableRemoteAudio').hidden = true; }).catch(() => { $('#enableRemoteAudio').hidden = false; });
      $('#remotePlaceholder').hidden = state.remoteStream.getVideoTracks().some(item => item.readyState === 'live' && item.enabled);
      updateVideoLayout();
      if (track.kind === 'video') {
        track.onmute = updateVideoLayout;
        track.onunmute = updateVideoLayout;
        track.onended = updateVideoLayout;
      }
    };
    pc.onconnectionstatechange = () => updateConnectionState(pc.connectionState);
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') updateConnectionState('failed');
      if (pc.iceConnectionState === 'disconnected') updateConnectionState('disconnected');
    };
    if (isHost) {
      const channel = pc.createDataChannel('soulsweb-chat', { ordered: true });
      attachDataChannel(channel);
    } else {
      pc.ondatachannel = event => attachDataChannel(event.channel);
    }
  }
  function attachDataChannel(channel) {
    state.dataChannel = channel;
    channel.onopen = () => {
      updateConnectionState('connected');
      meetingToast('Direct connection established.');
      setPanel('chat');
      try { channel.send(JSON.stringify({ kind: 'hello', name: state.myName })); } catch {}
    };
    channel.onclose = () => { state.dataChannel = null; };
    channel.onerror = () => meetingToast('The direct chat channel encountered a connection issue.');
    channel.onmessage = event => {
      let packet;
      try { packet = JSON.parse(event.data); } catch { return; }
      if (packet.kind === 'chat' && typeof packet.text === 'string') addChatMessage(packet.text, packet.from || state.peerName, false);
      if (packet.kind === 'name' && typeof packet.name === 'string') {
        state.peerName = packet.name.slice(0, 32);
        updatePeerLabels();
      }
      if (packet.kind === 'hello') {
        state.peerName = String(packet.name || 'Guest').slice(0, 32);
        updatePeerLabels();
        try { channel.send(JSON.stringify({ kind: 'name', name: state.myName })); } catch {}
      }
    };
    if (channel.readyState === 'open') updateConnectionState('connected');
  }

  async function startHostFlow(event) {
    event.preventDefault();
    const button = $('#createMeetingButton');
    const name = $('#hostName').value.trim();
    if (!name) return;
    state.role = 'host';
    state.myName = name.slice(0, 32);
    state.title = ($('#meetingTopic').value.trim() || 'Private meeting').slice(0, 64);
    state.roomId = randomRoomId();
    store.displayName = state.myName;
    localStorage.setItem('soulsweb.displayName', store.displayName);
    button.disabled = true;
    button.textContent = 'Preparing your invitation…';
    try {
      await acquireLocalMedia();
      state.pc = getPeerConnection();
      setupPeerHandlers(state.pc, true);
      addMediaTransceivers(state.pc);
      await attachLocalTracks(state.pc);
      const offer = await state.pc.createOffer();
      await state.pc.setLocalDescription(offer);
      await waitForIceGathering(state.pc);
      state.offerSignal = signalText('offer', state.pc.localDescription);
      renderHostResult();
    } catch (error) {
      button.disabled = false;
      button.innerHTML = 'Prepare invitation <svg viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
      showJoinError(error.message || 'Could not prepare the invitation.');
      try { state.pc?.close(); } catch {}
      state.pc = null;
      for (const track of state.localStream?.getTracks() || []) track.stop();
      if (state.previewStream) stopDevicePreview('Device test stopped because the meeting could not start.');
      state.localStream = null;
    }
  }
  async function startGuestFlow(event) {
    event.preventDefault();
    const button = $('#joinMeetingButton');
    const name = $('#guestName').value.trim();
    if (!name) return;
    let hostOffer;
    try { hostOffer = parseSignal($('#offerInput').value, 'offer'); }
    catch (error) { showJoinError(error.message); return; }
    state.role = 'guest';
    state.myName = name.slice(0, 32);
    state.peerName = (hostOffer.from || 'Host').slice(0, 32);
    state.title = (hostOffer.title || 'Private meeting').slice(0, 64);
    state.roomId = hostOffer.roomId || randomRoomId();
    store.displayName = state.myName;
    localStorage.setItem('soulsweb.displayName', store.displayName);
    button.disabled = true;
    button.textContent = 'Preparing your answer…';
    try {
      await acquireLocalMedia();
      state.pc = getPeerConnection();
      setupPeerHandlers(state.pc, false);
      await state.pc.setRemoteDescription(new RTCSessionDescription(hostOffer.description));
      await attachLocalTracks(state.pc);
      const answer = await state.pc.createAnswer();
      await state.pc.setLocalDescription(answer);
      await waitForIceGathering(state.pc);
      state.answerSignal = signalText('answer', state.pc.localDescription, { inReplyTo: hostOffer.roomId || '' });
      renderGuestResult();
    } catch (error) {
      button.disabled = false;
      button.innerHTML = 'Prepare my answer <svg viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
      showJoinError(error.message || 'Could not prepare the answer.');
      try { state.pc?.close(); } catch {}
      state.pc = null;
      for (const track of state.localStream?.getTracks() || []) track.stop();
      state.localStream = null;
    }
  }
  function randomRoomId() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    return [...bytes].map(value => chars[value % chars.length]).join('');
  }
  function downloadSignal(content, filename) {
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied to clipboard.');
    } catch {
      toast('Clipboard access was blocked. Select and copy the text manually.', 4000);
    }
  }
  function renderHostResult() {
    showModalFrame('INVITATION READY · STEP 1 OF 2', 'Share your invitation', 'Send this complete invitation to one person. They will prepare an answer and send it back to you.', `
      <div class="modal-result">
        <div class="result-status"><i></i> Invitation prepared on this device</div>
        <div class="modal-field"><label for="offerResult">YOUR INVITATION TEXT</label><textarea class="modal-code" id="offerResult" readonly></textarea></div>
        <div class="modal-actions"><button class="button button-primary" id="copyOffer">Copy invitation</button><button class="button button-quiet" id="downloadOffer">Download .soul file</button></div>
        <div class="result-instructions"><strong>Next:</strong> send the invitation using a private channel or file transfer. Keep it private. Your guest returns an answer file/text, which you import after entering the room.</div>
        <button class="button button-primary full-button" id="enterHostRoom">Enter meeting room <svg viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></button>
      </div>`);
    $('#offerResult').value = state.offerSignal;
    $('#copyOffer').addEventListener('click', () => copyText(state.offerSignal));
    $('#downloadOffer').addEventListener('click', () => downloadSignal(state.offerSignal, `soulsweb-invite-${state.roomId}.soul`));
    $('#enterHostRoom').addEventListener('click', () => { closeModal(); openMeeting(); });
  }
  function renderGuestResult() {
    showModalFrame('ANSWER READY · STEP 2 OF 2', 'Send your answer to the host', 'Your browser has prepared an answer. Send it back to the person who invited you. The call starts once they import it.', `
      <div class="modal-result">
        <div class="result-status"><i></i> Your answer is ready</div>
        <div class="modal-field"><label for="answerResult">YOUR ANSWER TEXT</label><textarea class="modal-code" id="answerResult" readonly></textarea></div>
        <div class="modal-actions"><button class="button button-primary" id="copyAnswer">Copy answer</button><button class="button button-quiet" id="downloadAnswer">Download .soul file</button></div>
        <div class="result-instructions"><strong>Important:</strong> send this answer to the host. Keep this page open. The host must import your answer before the direct call can connect.</div>
        <button class="button button-primary full-button" id="enterGuestRoom">Continue to meeting room <svg viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></button>
      </div>`);
    $('#answerResult').value = state.answerSignal;
    $('#copyAnswer').addEventListener('click', () => copyText(state.answerSignal));
    $('#downloadAnswer').addEventListener('click', () => downloadSignal(state.answerSignal, `soulsweb-answer-${state.roomId}.soul`));
    $('#enterGuestRoom').addEventListener('click', () => { closeModal(); openMeeting(); });
  }

  function openMeeting() {
    $('#meetingShell').hidden = false;
    $('#meetingTitleText').textContent = state.title;
    $('#stageRoomLabel').textContent = `ROOM ${state.roomId}`;
    $('#stageEmptyText').textContent = state.role === 'host' ? 'Your invitation is ready. Share it with one guest and import their answer to connect.' : 'Your answer is ready. The host must import it before your direct connection can start.';
    $('#localVideoWrap').style.display = state.localStream?.getVideoTracks().length ? 'block' : 'none';
    $('#localVideo').srcObject = state.localStream || null;
    applySpeakerOutput();
    $('#localAvatar').textContent = initials(state.myName);
    $('#localPlaceholder').hidden = !!state.localStream?.getVideoTracks().length;
    $('#stageEmpty').hidden = true;
    $('#remoteNameLabel').textContent = state.peerName;
    $('#remoteNameTag').textContent = state.peerName;
    $('#remoteAvatar').textContent = initials(state.peerName);
    if (state.role === 'host') {
      $('#hostAnswerPanel').hidden = false;
      $('#guestWaitingPanel').hidden = true;
      $('#connectionStatusTitle').textContent = 'Waiting for guest';
      $('#connectionStatusText').textContent = 'Send your invitation. Import the answer they return to finish connecting.';
      $('#stageStatus').textContent = 'Waiting for guest';
    } else {
      $('#hostAnswerPanel').hidden = true;
      $('#guestWaitingPanel').hidden = false;
      $('#connectionStatusTitle').textContent = 'Answer sent to host';
      $('#connectionStatusText').textContent = 'Keep this room open. The host must import your answer.';
      $('#stageStatus').textContent = 'Waiting for host to connect';
    }
    updateVideoLayout();
    updateControlButtons();
    startMeetingClock();
  }
  $('#copyOfferMeeting').addEventListener('click', () => copyText(state.offerSignal));
  $('#downloadOfferMeeting').addEventListener('click', () => downloadSignal(state.offerSignal, `soulsweb-invite-${state.roomId}.soul`));
  $('#copyAnswerMeeting').addEventListener('click', () => copyText(state.answerSignal));
  $('#downloadAnswerMeeting').addEventListener('click', () => downloadSignal(state.answerSignal, `soulsweb-answer-${state.roomId}.soul`));
  function updateVideoLayout() {
    const localVideo = !!state.localStream?.getVideoTracks().some(track => track.enabled && track.readyState === 'live');
    const remoteVideo = !!state.remoteStream?.getVideoTracks().some(track => track.enabled && track.readyState === 'live');
    const isConnected = state.pc?.connectionState === 'connected';
    $('#stageEmpty').hidden = !!isConnected;
    $('#remoteVideoWrap').style.display = isConnected || state.remoteStream?.getTracks().length ? 'block' : 'none';
    $('#remotePlaceholder').hidden = remoteVideo;
    $('#localVideoWrap').style.display = localVideo || state.localStream?.getTracks().length ? 'block' : 'none';
    $('#localPlaceholder').hidden = localVideo;
    $('#remoteNameTag').style.display = isConnected ? 'block' : 'none';
    $('#participantCount span').textContent = isConnected ? '2' : '1';
  }
  function updatePeerLabels() {
    $('#remoteNameLabel').textContent = state.peerName;
    $('#remoteNameTag').textContent = state.peerName;
    $('#remoteAvatar').textContent = initials(state.peerName);
  }
  function updateConnectionState(connectionState) {
    const title = $('#connectionStatusTitle');
    const description = $('#connectionStatusText');
    const status = $('#stageStatus');
    if (!title) return;
    if (connectionState === 'connected') {
      state.connectedAt ||= Date.now();
      title.textContent = 'Direct connection established';
      description.textContent = 'Your media and chat are flowing directly between browsers.';
      status.textContent = 'Connected directly';
      $('#hostAnswerPanel').hidden = true;
      $('#guestWaitingPanel').hidden = true;
      $('.meeting-encryption').textContent = 'Direct encrypted connection';
      meetingToast('You are connected directly.');
    } else if (connectionState === 'failed') {
      title.textContent = 'Connection could not be established';
      description.textContent = 'Your networks may not allow a direct route. This server-free version cannot use a relay fallback.';
      status.textContent = 'Connection failed';
    } else if (connectionState === 'disconnected') {
      title.textContent = 'Connection interrupted';
      description.textContent = 'Checking whether the peer can reconnect…';
      status.textContent = 'Reconnecting';
    } else if (connectionState === 'connecting') {
      title.textContent = 'Connecting directly';
      description.textContent = 'Checking the direct network path between browsers…';
      status.textContent = 'Connecting';
    } else if (connectionState === 'closed') {
      title.textContent = 'Connection closed';
      description.textContent = 'The peer connection has been closed.';
      status.textContent = 'Connection closed';
    }
    updateVideoLayout();
  }

  $('#applyAnswer').addEventListener('click', async () => {
    const button = $('#applyAnswer');
    let answer;
    try { answer = parseSignal($('#answerInput').value, 'answer'); }
    catch (error) { meetingToast(error.message); return; }
    if (answer.roomId && answer.roomId !== state.roomId) {
      meetingToast('This answer is for a different meeting.');
      return;
    }
    button.disabled = true;
    button.textContent = 'Connecting…';
    try {
      await state.pc.setRemoteDescription(new RTCSessionDescription(answer.description));
      state.peerName = (answer.from || 'Guest').slice(0, 32);
      updatePeerLabels();
      updateConnectionState('connecting');
      try { state.dataChannel?.send(JSON.stringify({ kind: 'hello', name: state.myName })); } catch {}
      meetingToast('Answer imported. Establishing direct connection…');
    } catch (error) {
      meetingToast(`Could not import answer: ${error.message}`);
    } finally {
      button.disabled = false;
      button.textContent = 'Complete connection';
    }
  });

  // Data-channel chat uses the peer connection's DTLS-encrypted data channel.
  function addChatMessage(text, from, mine) {
    const container = $('#chatMessages');
    $('#chatEmpty').hidden = true;
    const item = document.createElement('div');
    item.className = `chat-message${mine ? ' mine' : ''}`;
    const meta = document.createElement('div');
    meta.className = 'chat-meta';
    const name = document.createElement('span');
    name.textContent = mine ? 'You' : from;
    const time = document.createElement('span');
    time.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    meta.append(name, time);
    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble';
    bubble.textContent = text;
    item.append(meta, bubble);
    container.append(item);
    container.scrollTop = container.scrollHeight;
    if (!mine && !$('#chatPanel').hidden) {
      state.unread += 1;
      $('#unreadDot').hidden = false;
    }
  }
  $('#chatForm').addEventListener('submit', event => {
    event.preventDefault();
    const input = $('#chatInput');
    const text = input.value.trim();
    if (!text) return;
    if (!state.dataChannel || state.dataChannel.readyState !== 'open') {
      meetingToast('Chat becomes available after the direct connection is established.');
      return;
    }
    try {
      state.dataChannel.send(JSON.stringify({ kind: 'chat', text, from: state.myName }));
      addChatMessage(text, state.myName, true);
      input.value = '';
    } catch { meetingToast('Could not send that message.'); }
  });
  function setPanel(panel) {
    state.lastPanel = panel;
    $('#connectionPanel').hidden = panel !== 'connection';
    $('#chatPanel').hidden = panel !== 'chat';
    $$('.side-tab').forEach(button => button.classList.toggle('active', button.dataset.panel === panel));
    if (panel === 'chat') {
      state.unread = 0;
      $('#unreadDot').hidden = true;
    }
  }
  $$('.side-tab').forEach(button => button.addEventListener('click', () => setPanel(button.dataset.panel)));
  function toggleMeetingPanel(panel) {
    const side = $('#meetingSidePanel');
    if (side.classList.contains('open') && state.lastPanel === panel) side.classList.remove('open');
    else { side.classList.add('open'); setPanel(panel); }
  }
  $('#meetingChatToggle').addEventListener('click', () => toggleMeetingPanel('chat'));
  $('#meetingConnectionToggle').addEventListener('click', () => toggleMeetingPanel('connection'));
  $('#meetingHelp').addEventListener('click', () => toggleMeetingPanel('connection'));
  $('#enableRemoteAudio').addEventListener('click', async () => {
    const video = $('#remoteVideo');
    try { video.muted = false; await video.play(); $('#enableRemoteAudio').hidden = true; meetingToast('Remote audio enabled.'); }
    catch { meetingToast('Browser blocked playback. Check this site’s sound permission.'); }
  });

  function updateControlButtons() {
    const mic = $('#toggleMic');
    const cam = $('#toggleCamera');
    if (!mic || !cam) return;
    mic.classList.toggle('off', !state.micEnabled);
    mic.querySelector('span').textContent = state.micEnabled ? 'Mute' : 'Unmute';
    cam.classList.toggle('off', !state.cameraEnabled);
    cam.querySelector('span').textContent = state.cameraEnabled ? 'Stop video' : 'Start video';
  }
  $('#toggleMic').addEventListener('click', () => {
    const track = state.localStream?.getAudioTracks()[0];
    if (!track) { meetingToast('No microphone track is available. Check your browser permission.'); return; }
    track.enabled = !track.enabled;
    state.micEnabled = track.enabled;
    updateControlButtons();
  });
  $('#toggleCamera').addEventListener('click', () => {
    const track = state.localStream?.getVideoTracks()[0];
    if (!track) { meetingToast('No camera track is available. Check your browser permission.'); return; }
    track.enabled = !track.enabled;
    state.cameraEnabled = track.enabled;
    updateControlButtons();
    updateVideoLayout();
  });
  $('#shareScreen').addEventListener('click', async () => {
    if (state.screenTrack) { await stopScreenShare(); return; }
    if (!navigator.mediaDevices?.getDisplayMedia) { meetingToast('Screen sharing is not supported by this browser.'); return; }
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15, max: 30 } }, audio: false });
      const screenTrack = screen.getVideoTracks()[0];
      const sender = state.pc?.getSenders().find(item => item.track?.kind === 'video') || state.pc?.getTransceivers().find(item => item.receiver?.track?.kind === 'video')?.sender;
      if (!sender) { screenTrack.stop(); meetingToast('The video connection is not ready for screen sharing.'); return; }
      state.screenTrack = screenTrack;
      await sender.replaceTrack(screenTrack);
      $('#localVideo').srcObject = new MediaStream([screenTrack]);
      $('#localVideo').style.transform = 'none';
      $('#shareScreen').classList.add('off');
      $('#shareScreen span').textContent = 'Stop sharing';
      screenTrack.onended = stopScreenShare;
      meetingToast('You are sharing your screen.');
    } catch (error) {
      if (error?.name !== 'NotAllowedError') meetingToast('Could not start screen sharing.');
    }
  });
  async function stopScreenShare() {
    if (!state.screenTrack) return;
    const sender = state.pc?.getSenders().find(item => item.track?.kind === 'video') || state.pc?.getTransceivers().find(item => item.receiver?.track?.kind === 'video')?.sender;
    const camera = state.localStream?.getVideoTracks()[0] || null;
    try { await sender?.replaceTrack(camera); } catch {}
    state.screenTrack.stop();
    state.screenTrack = null;
    $('#localVideo').srcObject = state.localStream;
    $('#localVideo').style.transform = 'scaleX(-1)';
    $('#shareScreen').classList.remove('off');
    $('#shareScreen span').textContent = 'Share screen';
  }
  $('#resetConnection').addEventListener('click', () => {
    if (!state.pc || state.pc.signalingState === 'closed') { meetingToast('There is no active peer connection to reset.'); return; }
    state.pc.close();
    state.pc = null;
    state.dataChannel = null;
    meetingToast('Connection reset. End the meeting and create a new invite to reconnect.');
    updateConnectionState('closed');
  });

  function startMeetingClock() {
    clearInterval(state.clockInterval);
    const started = Date.now();
    state.clockInterval = setInterval(() => {
      const seconds = Math.floor((Date.now() - started) / 1000);
      $('#meetingClock').textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    }, 1000);
  }
  $('#endMeeting').addEventListener('click', endMeeting);
  function endMeeting() {
    clearInterval(state.clockInterval);
    try { state.dataChannel?.close(); } catch {}
    try { state.pc?.close(); } catch {}
    for (const track of state.localStream?.getTracks() || []) track.stop();
    if (state.previewStream) stopDevicePreview('Meeting ended. Camera and microphone stopped.');
    for (const track of state.remoteStream?.getTracks() || []) track.stop();
    if (state.screenTrack && state.screenTrack.readyState === 'live') state.screenTrack.stop();
    state.role = null;
    state.pc = null;
    state.dataChannel = null;
    state.localStream = null;
    state.remoteStream = null;
    state.cameraTrack = null;
    state.screenTrack = null;
    state.answerSignal = '';
    state.offerSignal = '';
    state.connectedAt = null;
    $('#meetingShell').hidden = true;
    $('#remoteVideo').srcObject = null;
    $('#localVideo').srcObject = null;
    $('#meetingSidePanel').classList.remove('open');
    $('#chatMessages').innerHTML = '<div class="chat-empty" id="chatEmpty">Say hello when your guest connects.</div>';
    $('#answerInput').value = '';
    $('#meetingClock').textContent = '00:00';
    toast('You left the meeting. No meeting data was saved.');
  }

  // Settings
  function fillSettings() {
    $('#displayName').value = store.displayName;
    $('#cameraSelect').value = store.cameraId;
    $('#microphoneSelect').value = store.microphoneId;
    $('#speakerSelect').value = store.speakerId;
    applyTheme(store.theme);
    setProfileName(store.displayName);
    enumerateDevices();
  }
  async function enumerateDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const groups = [
        ['cameraSelect', 'videoinput', store.cameraId, 'Default camera'],
        ['microphoneSelect', 'audioinput', store.microphoneId, 'Default microphone'],
        ['speakerSelect', 'audiooutput', store.speakerId, 'Default speaker']
      ];
      for (const [id, kind, selected, first] of groups) {
        const select = document.getElementById(id);
        const options = devices.filter(device => device.kind === kind);
        select.innerHTML = `<option value="">${first}</option>`;
        options.forEach((device, index) => {
          const option = document.createElement('option');
          option.value = device.deviceId;
          option.textContent = device.label || `${kind === 'videoinput' ? 'Camera' : kind === 'audioinput' ? 'Microphone' : 'Speaker'} ${index + 1}`;
          select.append(option);
        });
        select.value = selected;
      }
      $('#deviceSupportNote').textContent = devices.some(device => device.label) ? `${devices.length} device entries available in this browser.` : 'Device names may appear after you grant camera or microphone permission.';
    } catch { $('#deviceSupportNote').textContent = 'This browser did not allow device enumeration.'; }
  }
  $('#refreshDevices').addEventListener('click', async () => {
    await enumerateDevices();
    toast('Device list refreshed. Use Enable camera & microphone to grant access and see a live preview.');
  });
  if (navigator.mediaDevices?.addEventListener) {
    navigator.mediaDevices.addEventListener('devicechange', () => enumerateDevices());
  }
  ['cameraSelect', 'microphoneSelect'].forEach(id => {
    document.getElementById(id).addEventListener('change', async () => {
      if (!state.previewStream) return;
      stopDevicePreview('Device selection changed. Restart the device test to use the new device.');
      await startDevicePreview();
    });
  });
  $('#saveSettings').addEventListener('click', () => {
    store.displayName = $('#displayName').value.trim().slice(0, 32);
    store.cameraId = $('#cameraSelect').value;
    store.microphoneId = $('#microphoneSelect').value;
    store.speakerId = $('#speakerSelect').value;
    localStorage.setItem('soulsweb.displayName', store.displayName);
    localStorage.setItem('soulsweb.cameraId', store.cameraId);
    localStorage.setItem('soulsweb.microphoneId', store.microphoneId);
    localStorage.setItem('soulsweb.speakerId', store.speakerId);
    localStorage.setItem('soulsweb.theme', store.theme);
    setProfileName(store.displayName);
    applySpeakerOutput();
    $('#settingsSaved').textContent = 'Saved on this device.';
    $('#settingsSaved').classList.add('saved');
    toast('Your preferences have been saved.');
  });
  function applySpeakerOutput() {
    const video = $('#remoteVideo');
    if (store.speakerId && typeof video.setSinkId === 'function') video.setSinkId(store.speakerId).catch(() => {});
  }
  $$('.appearance-option').forEach(button => button.addEventListener('click', () => applyTheme(button.dataset.themeChoice)));

  // Help and mobile panel behavior.
  $('#meetingHelp').addEventListener('click', () => meetingToast('Exchange the host invitation and guest answer manually. No signaling server is used.', 4200));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') $('#sidebar').classList.remove('mobile-open');
  });

  // Initial state
  applyTheme(store.theme);
  setProfileName(store.displayName);
  $('#yearText').textContent = new Date().getFullYear();
  $$('.year-copy').forEach(node => node.textContent = new Date().getFullYear());
  $('#todayLabel').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase();
  if (store.displayName) $('#displayName').value = store.displayName;
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }
})();

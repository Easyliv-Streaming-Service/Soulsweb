import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';

const ROOM_TTL_SECONDS = 24 * 60 * 60;

function json(data, status, origin, env) {
  const allowed = String(env.APP_ORIGINS || '').split(',').map((item) => item.trim()).filter(Boolean);
  const allowOrigin = allowed.includes('*') ? '*' : (allowed.includes(origin) ? origin : '');
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Soulsweb-Host',
    'Access-Control-Max-Age': '86400',
  };
  if (allowOrigin) headers['Access-Control-Allow-Origin'] = allowOrigin;
  return new Response(status === 204 ? null : JSON.stringify(data), { status, headers });
}

function cleanText(value, max = 80) {
  return String(value ?? '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, max);
}

function validRoomName(value) {
  return /^soul-[a-f0-9]{8}$/i.test(String(value || ''));
}

function randomHex(bytes = 4) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((value) => value.toString(16).padStart(2, '0')).join('');
}

function randomSecret(bytes = 32) {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  let binary = '';
  raw.forEach((value) => { binary += String.fromCharCode(value); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function hashSecret(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('');
}

function constantTimeStringEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

function liveKitReady(env) {
  return Boolean(env.LIVEKIT_URL && env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET);
}

function getRoomService(env) {
  if (!liveKitReady(env)) throw new Error('LiveKit is not configured. Add the LiveKit credentials as Cloudflare Worker secrets.');
  const serviceUrl = new URL(env.LIVEKIT_URL);
  if (serviceUrl.protocol === 'wss:') serviceUrl.protocol = 'https:';
  if (serviceUrl.protocol === 'ws:') serviceUrl.protocol = 'http:';
  return new RoomServiceClient(serviceUrl.origin, env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
}

async function issueToken(env, { roomName, participantName, role }) {
  const identity = `sw-${randomHex(9)}`;
  const token = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, {
    identity,
    name: participantName,
    ttl: '10m',
    metadata: JSON.stringify({ role }),
  });
  token.addGrant({
    roomJoin: true,
    room: roomName,
    canSubscribe: true,
    canPublish: role === 'host' || role === 'speaker',
    canPublishData: true,
  });
  return { token: await token.toJwt(), identity };
}

async function readRoom(env, roomName) {
  return env.SOULSWEB_ROOMS.get(roomName, 'json');
}

async function writeRoom(env, roomName, state) {
  await env.SOULSWEB_ROOMS.put(roomName, JSON.stringify(state), { expirationTtl: ROOM_TTL_SECONDS });
}

async function hostAuthorized(request, state, body = {}) {
  const supplied = request.headers.get('x-soulsweb-host') || body.hostSecret || '';
  if (!supplied || !state?.hostSecretHash) return false;
  return constantTimeStringEqual(await hashSecret(supplied), state.hostSecretHash);
}

async function readBody(request) {
  try { return await request.json(); } catch { return {}; }
}

async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const origin = request.headers.get('Origin') || '';

  if (request.method === 'OPTIONS') return json({ ok: true }, 200, origin, env);

  if (path === '/api/health' && request.method === 'GET') {
    return json({
      ok: true,
      livekitConfigured: liveKitReady(env),
      maxParticipants: Number(env.SOULSWEB_MAX_PARTICIPANTS || 2500),
      maxSpeakers: Number(env.SOULSWEB_MAX_SPEAKERS || 12),
      hosting: 'cloudflare-workers',
    }, 200, origin, env);
  }

  if (!liveKitReady(env)) return json({ error: 'LiveKit is not configured yet. Add LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET as Cloudflare Worker secrets.' }, 503, origin, env);

  if (path === '/api/rooms' && request.method === 'POST') {
    try {
      const body = await readBody(request);
      const participantName = cleanText(body.participantName, 48);
      const title = cleanText(body.title, 72) || 'Soulsweb gathering';
      if (participantName.length < 2) return json({ error: 'Enter a display name (at least 2 characters).' }, 400, origin, env);

      const roomName = `soul-${randomHex(4)}`;
      const hostSecret = randomSecret(32);
      const maxParticipants = Number(env.SOULSWEB_MAX_PARTICIPANTS || 2500);
      const maxSpeakers = Number(env.SOULSWEB_MAX_SPEAKERS || 12);
      const service = getRoomService(env);
      await service.createRoom({
        name: roomName,
        maxParticipants,
        emptyTimeout: 10,
        departureTimeout: 20,
        metadata: JSON.stringify({ title, product: 'Soulsweb' }),
      });
      const { token, identity } = await issueToken(env, { roomName, participantName, role: 'host' });
      const state = {
        hostSecretHash: await hashSecret(hostSecret),
        hostIdentity: identity,
        locked: false,
        title,
        createdAt: Date.now(),
        maxSpeakers,
      };
      await writeRoom(env, roomName, state);
      return json({ roomName, hostSecret, hostIdentity: identity, token, identity, role: 'host', title, serverUrl: env.LIVEKIT_URL, maxParticipants, maxSpeakers }, 200, origin, env);
    } catch (error) {
      console.error('create room failed', error);
      return json({ error: error?.message || 'Could not create the meeting.' }, 500, origin, env);
    }
  }

  if (path === '/api/token' && request.method === 'POST') {
    try {
      const body = await readBody(request);
      const roomName = String(body.roomName || '').toLowerCase();
      const participantName = cleanText(body.participantName, 48);
      if (!validRoomName(roomName)) return json({ error: 'That meeting code is not valid.' }, 400, origin, env);
      if (participantName.length < 2) return json({ error: 'Enter a display name (at least 2 characters).' }, 400, origin, env);
      const state = await readRoom(env, roomName);
      if (!state) return json({ error: 'This meeting is no longer available. Ask the host for a new invitation.' }, 404, origin, env);
      const isHost = await hostAuthorized(request, state, body);
      if (state.locked && !isHost) return json({ error: 'This meeting is locked by the host.' }, 423, origin, env);
      const { token, identity } = await issueToken(env, { roomName, participantName, role: isHost ? 'host' : 'audience' });
      if (isHost) {
        state.hostIdentity = identity;
        await writeRoom(env, roomName, state);
      }
      return json({ roomName, token, identity, hostIdentity: state.hostIdentity, role: isHost ? 'host' : 'audience', title: state.title, serverUrl: env.LIVEKIT_URL, maxParticipants: Number(env.SOULSWEB_MAX_PARTICIPANTS || 2500), maxSpeakers: Number(env.SOULSWEB_MAX_SPEAKERS || 12) }, 200, origin, env);
    } catch (error) {
      console.error('issue token failed', error);
      return json({ error: error?.message || 'Could not join the meeting.' }, 500, origin, env);
    }
  }

  const lockMatch = path.match(/^\/api\/rooms\/([^/]+)\/lock$/);
  const participantMatch = path.match(/^\/api\/rooms\/([^/]+)\/participants\/([^/]+)\/(promote|demote)$/);
  const removeMatch = path.match(/^\/api\/rooms\/([^/]+)\/participants\/([^/]+)$/);
  const roomMatch = path.match(/^\/api\/rooms\/([^/]+)$/);

  if (lockMatch && request.method === 'PATCH') {
    const roomName = decodeURIComponent(lockMatch[1]);
    const state = await readRoom(env, roomName);
    if (!state) return json({ error: 'Meeting not found.' }, 404, origin, env);
    const body = await readBody(request);
    if (!await hostAuthorized(request, state, body)) return json({ error: 'Host permission required.' }, 403, origin, env);
    state.locked = Boolean(body.locked);
    await writeRoom(env, roomName, state);
    return json({ locked: state.locked }, 200, origin, env);
  }

  if (participantMatch && request.method === 'POST') {
    const roomName = decodeURIComponent(participantMatch[1]);
    const identity = decodeURIComponent(participantMatch[2]);
    const action = participantMatch[3];
    const state = await readRoom(env, roomName);
    if (!state) return json({ error: 'Meeting not found.' }, 404, origin, env);
    if (!await hostAuthorized(request, state)) return json({ error: 'Host permission required.' }, 403, origin, env);
    try {
      const service = getRoomService(env);
      if (action === 'promote') {
        const participants = await service.listParticipants(roomName);
        const publishingCount = participants.filter((person) => Boolean(person.permission?.canPublish)).length;
        const target = participants.find((person) => person.identity === identity);
        if (!target) return json({ error: 'That participant is no longer in the room.' }, 404, origin, env);
        if (!target.permission?.canPublish && publishingCount >= Number(state.maxSpeakers || env.SOULSWEB_MAX_SPEAKERS || 12)) {
          return json({ error: `This room is limited to ${Number(state.maxSpeakers || env.SOULSWEB_MAX_SPEAKERS || 12)} active speakers. Demote a speaker before promoting someone else.` }, 409, origin, env);
        }
        await service.updateParticipant(roomName, identity, {
          permission: { canPublish: true, canSubscribe: true, canPublishData: true },
          metadata: JSON.stringify({ role: 'speaker' }),
        });
        return json({ ok: true, role: 'speaker' }, 200, origin, env);
      }
      await service.updateParticipant(roomName, identity, {
        permission: { canPublish: false, canSubscribe: true, canPublishData: true },
        metadata: JSON.stringify({ role: 'audience' }),
      });
      return json({ ok: true, role: 'audience' }, 200, origin, env);
    } catch (error) {
      console.error(`${action} participant failed`, error);
      return json({ error: `Could not ${action} this participant.` }, 500, origin, env);
    }
  }

  if (removeMatch && request.method === 'DELETE') {
    const roomName = decodeURIComponent(removeMatch[1]);
    const identity = decodeURIComponent(removeMatch[2]);
    const state = await readRoom(env, roomName);
    if (!state) return json({ error: 'Meeting not found.' }, 404, origin, env);
    if (!await hostAuthorized(request, state)) return json({ error: 'Host permission required.' }, 403, origin, env);
    try {
      await getRoomService(env).removeParticipant(roomName, identity);
      return json({ ok: true }, 200, origin, env);
    } catch (error) {
      console.error('remove participant failed', error);
      return json({ error: 'Could not remove this participant.' }, 500, origin, env);
    }
  }

  if (roomMatch && request.method === 'DELETE') {
    const roomName = decodeURIComponent(roomMatch[1]);
    const state = await readRoom(env, roomName);
    if (!state) return json({ error: 'Meeting not found.' }, 404, origin, env);
    if (!await hostAuthorized(request, state)) return json({ error: 'Host permission required.' }, 403, origin, env);
    try {
      await getRoomService(env).deleteRoom(roomName);
      await env.SOULSWEB_ROOMS.delete(roomName);
      return json({ ok: true }, 200, origin, env);
    } catch (error) {
      console.error('end room failed', error);
      return json({ error: 'Could not end the meeting.' }, 500, origin, env);
    }
  }

  return json({ error: 'Not found.' }, 404, origin, env);
}

export default {
  async fetch(request, env) {
    try {
      return await handleApi(request, env);
    } catch (error) {
      console.error('unhandled worker error', error);
      return json({ error: 'The Soulsweb service encountered an unexpected error.' }, 500, request.headers.get('Origin') || '', env);
    }
  },
};

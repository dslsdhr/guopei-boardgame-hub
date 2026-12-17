import { useCallback, useEffect, useRef, useState } from 'react';

// 普通 HTTP 也提供 getRandomValues，但可能没有 randomUUID。
export const requestId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
  byte => byte.toString(16).padStart(2, '0')).join('');

export async function pokerApi(path, body, viewer) {
  const response = await fetch('/api/poker/' + path, {
    cache: 'no-store',
    headers: {
      ...(viewer && { 'X-Poker-Actor': encodeURIComponent(viewer) }),
      ...(body && { 'Content-Type': 'application/json' })
    },
    ...(body && { method: 'POST', body: JSON.stringify(body) })
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status });
  return data;
}

export default function usePokerRoom(actorName = '', initialRoomId = '') {
  const [session, setSession] = useState(null);
  const [lobby, setLobby] = useState({ rooms: [], sessions: [] });
  const [roomId, setRoomId] = useState(initialRoomId);
  const [room, setRoom] = useState(null);
  const [online, setOnline] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const lastCommit = useRef(null);
  const version = useRef(-1);
  const generation = useRef(0);

  const acceptRoom = useCallback((data, epoch, expectedId) => {
    if (epoch !== generation.current) return;
    if (expectedId && data.roomId !== expectedId) return;
    if (data.version < version.current) return;
    version.current = data.version;
    setRoom(data);
  }, []);

  const fail = useCallback(err => {
    if (err.status === 401) {
      generation.current++;
      version.current = -1;
      setRoom(null);
      setRoomId('');
      setSession({ enabled: true, authenticated: false, sessionDisplayName: '' });
    } else if (err.status === 404) {
      generation.current++;
      version.current = -1;
      setRoom(null);
      setRoomId('');
    }
    setError(err.message || '同步失败，请重试');
  }, []);

  const refreshLobby = useCallback(async () => {
    const epoch = generation.current;
    try {
      const data = await pokerApi('rooms');
      if (epoch === generation.current) setLobby(data);
    } catch (err) {
      if (epoch === generation.current) fail(err);
    }
  }, [fail]);

  const refreshRoom = useCallback(async (targetId = roomId) => {
    if (!targetId) return;
    const epoch = generation.current;
    try {
      const data = await pokerApi(`rooms/${encodeURIComponent(targetId)}/state`, null, actorName);
      acceptRoom(data, epoch, targetId);
    } catch (err) {
      if (epoch !== generation.current) return;
      if (err.status === 403) {
        generation.current++;
        setRoom(null);
        setRoomId('');
      }
      fail(err);
    }
  }, [roomId, acceptRoom, fail, actorName]);

  const status = useCallback(async () => {
    const epoch = ++generation.current;
    setError('');
    try {
      const info = await pokerApi('status');
      if (epoch === generation.current) setSession(info);
    } catch (err) {
      if (epoch === generation.current) fail(err);
    }
  }, [fail]);

  useEffect(() => { status(); }, [status]);

  // Subscribe to either Room SSE (when inside a room) or Lobby SSE (when viewing room list)
  useEffect(() => {
    if (!session?.authenticated) return;
    const activeId = roomId;
    version.current = -1;
    if (activeId) {
      setRoom(null);
      refreshRoom(activeId);
    } else {
      setRoom(null);
      refreshLobby();
    }

    let connected = false;
    const sseUrl = activeId
      ? `/api/poker/events?roomId=${encodeURIComponent(activeId)}`
      : '/api/poker/events';
    const source = new EventSource(sseUrl);
    source.onopen = () => { connected = true; setOnline(true); };
    source.onmessage = e => {
      const msg = JSON.parse(e.data);
      if (activeId) {
        if (msg.closed) {
          setError('该房间已归档关闭，已返回房间列表');
          setRoom(null);
          setRoomId('');
          return;
        }
        if (msg.version > version.current) refreshRoom(activeId);
      } else {
        refreshLobby();
      }
    };
    source.onerror = () => {
      connected = false;
      setOnline(false);
      if (activeId) refreshRoom(activeId);
      else refreshLobby();
    };
    const visible = () => {
      if (!document.hidden) {
        if (activeId) refreshRoom(activeId);
        else refreshLobby();
      }
    };
    const poll = setInterval(() => { if (!connected) visible(); }, 5000);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('online', visible);
    return () => {
      source.close();
      clearInterval(poll);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('online', visible);
    };
  }, [session?.authenticated, roomId, refreshLobby, refreshRoom]);

  async function run(work) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await work();
      return true;
    } catch (err) {
      fail(err);
      if (err.status === 409 || (!err.status && roomId)) await refreshRoom(roomId);
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const login = values => run(async () => {
    const info = await pokerApi('login', { ...values, displayName: actorName || values.displayName || '' });
    generation.current++;
    setSession(info);
  });

  const logout = () => run(async () => {
    await pokerApi('logout', {});
    generation.current++;
    version.current = -1;
    setRoom(null);
    setRoomId('');
    setSession({ enabled: true, authenticated: false, sessionDisplayName: '' });
  });

  const enterRoom = useCallback(id => {
    generation.current++;
    setError('');
    version.current = -1;
    setRoom(null);
    setRoomId(id);
  }, []);

  const leaveRoomView = useCallback(() => {
    generation.current++;
    setError('');
    version.current = -1;
    setRoom(null);
    setRoomId('');
  }, []);

  const createRoomAction = payload => run(async () => {
    const res = await pokerApi('rooms', { ...payload, actorName }, payload.mode === 'online' ? actorName : null);
    version.current = res.room.version;
    setRoom(res.room);
    setRoomId(res.roomId);
  });

  const joinByCode = code => run(async () => {
    const found = await pokerApi('rooms/join-code', { code });
    enterRoom(found.roomId);
  });

  const submit = async (type, payload = {}, expectedVersion = room?.version) => {
    if (!roomId) return false;
    const key = JSON.stringify([roomId, type === 'check' ? 'call' : type, payload]);
    if (lastCommit.current?.key === key && performance.now() < lastCommit.current.until) return false;
    return run(async () => {
      const epoch = generation.current;
      const action = { type, payload, expectedVersion, requestId: requestId(), actorName };
      const ep = `rooms/${encodeURIComponent(roomId)}/action`;
      let result;
      const viewer = room?.mode === 'online' ? actorName : null;
      try { result = await pokerApi(ep, action, viewer); }
      catch (err) {
        if (err.status) throw err;
        result = await pokerApi(ep, action, viewer);
      }
      lastCommit.current = { key, until: performance.now() + 350 };
      if (result.closed) {
        version.current = -1;
        setRoom(null);
        setRoomId('');
        return;
      }
      acceptRoom(result, epoch, roomId);
    });
  };

  return {
    room,
    roomId,
    lobby,
    session,
    online,
    busy,
    error,
    setError,
    submit,
    login,
    logout,
    enterRoom,
    leaveRoomView,
    createRoomAction,
    joinByCode,
    refreshLobby,
    refreshRoom,
    status
  };
}

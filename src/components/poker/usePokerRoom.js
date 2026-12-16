import { useCallback, useEffect, useRef, useState } from 'react';

// 普通 HTTP 也提供 getRandomValues，但可能没有 randomUUID。
export const requestId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
  byte => byte.toString(16).padStart(2,'0')).join('');

export async function pokerApi(path, body) {
  const response = await fetch('/api/poker/' + path, {
    cache:'no-store',
    ...(body && { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) })
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), { status:response.status });
  return data;
}

export default function usePokerRoom() {
  const [session,setSession] = useState(null);
  const [room,setRoom] = useState(null);
  const [online,setOnline] = useState(false);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const lock = useRef(false);
  const lastCommit = useRef(null);
  const version = useRef(-1);
  const generation = useRef(0);

  const accept = useCallback((data, epoch) => {
    if (epoch !== generation.current || data.version < version.current) return;
    version.current = data.version;
    setRoom(data);
  }, []);

  const fail = useCallback(err => {
    if (err.status === 401) {
      generation.current++;
      version.current = -1;
      setRoom(null);
      setSession({enabled:true,authenticated:false});
    }
    setError(err.message || '同步失败，请重试');
  }, []);

  const refresh = useCallback(async () => {
    const epoch = generation.current;
    try { accept(await pokerApi('state'),epoch); }
    catch (err) { if (epoch === generation.current) fail(err); }
  }, [accept,fail]);

  const status = useCallback(async () => {
    const epoch = ++generation.current;
    setError('');
    try {
      const info = await pokerApi('status');
      if (epoch === generation.current) setSession(info);
    } catch (err) { if (epoch === generation.current) fail(err); }
  }, [fail]);
  useEffect(() => { status(); },[status]);

  useEffect(() => {
    if (!session?.authenticated) return;
    refresh();
    let connected = false;
    const source = new EventSource('/api/poker/events');
    source.onopen = () => { connected = true; setOnline(true); };
    source.onmessage = e => {
      if (JSON.parse(e.data).version > version.current) refresh();
    };
    source.onerror = () => {
      connected = false;
      setOnline(false);
      refresh();
    };
    const visible = () => { if (!document.hidden) refresh(); };
    const poll = setInterval(() => { if (!connected) visible(); },5000);
    document.addEventListener('visibilitychange',visible);
    window.addEventListener('online',refresh);
    return () => {
      source.close();
      clearInterval(poll);
      document.removeEventListener('visibilitychange',visible);
      window.removeEventListener('online',refresh);
    };
  },[session,refresh]);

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
      if (err.status === 409 || (!err.status && room)) await refresh();
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const login = values => run(async () => {
    const info = await pokerApi('login',values);
    generation.current++;
    setSession(info);
  });
  const logout = () => run(async () => {
    await pokerApi('logout',{});
    generation.current++;
    version.current = -1;
    setRoom(null);
    setSession({enabled:true,authenticated:false});
  });
  const submit = async (type,payload={},expectedVersion=room.version) => {
    // 局域网可能在双击的第二次点击之前就完成第一次请求。
    const key = JSON.stringify([type === 'check' ? 'call' : type, payload]);
    if (lastCommit.current?.key === key && performance.now() < lastCommit.current.until) return false;
    return run(async () => {
      const epoch = generation.current;
      const action = { type,payload,expectedVersion,requestId:requestId() };
      let result;
      try { result = await pokerApi('action',action); }
      catch (err) {
        if (err.status) throw err;
        // 网络中断时只重试同一个请求，绝不生成新动作。
        result = await pokerApi('action',action);
      }
      lastCommit.current = { key, until:performance.now()+350 };
      accept(result,epoch);
    });
  };
  return { room,session,online,busy,error,setError,submit,login,logout,refresh,status };
}

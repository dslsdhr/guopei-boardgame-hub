import { useEffect, useState } from 'react';
import { Spade } from 'lucide-react';
import { requestId } from './usePokerRoom';

const endpoint = '/api/admin/poker/config';

export default function PokerAdminCard({ apiAdmin, showNotice }) {
  const [config,setConfig] = useState(null);
  const [password,setPassword] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  useEffect(() => {
    let current = true;
    apiAdmin(endpoint,'GET').then(data => { if (current) setConfig(data); })
      .catch(err => { if (current) setError(err.message); });
    return () => { current = false; };
  },[]);

  async function update(body,message) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      setConfig(await apiAdmin(endpoint,'POST',body));
      if (body.newPassword) setPassword('');
      showNotice(message);
    } catch (err) {
      setError(err.message);
      try { setConfig(await apiAdmin(endpoint,'GET')); } catch { setConfig(null); }
    } finally { setBusy(false); }
  }

  return <fieldset disabled={!config || busy} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 text-xs min-w-0">
    <div className="flex justify-between items-center">
      <h3 className="text-sm font-bold flex items-center gap-1.5"><Spade size={16}/>德州筹码台设置</h3>
      <label className="flex gap-2 items-center cursor-pointer">
        <input type="checkbox" checked={config?.enabled ?? false} onChange={e => {
          const enabled = e.target.checked;
          if (enabled || window.confirm('停用将立即注销所有筹码台设备，保留当前场次。确定停用？'))
            update({enabled},enabled ? '筹码台已启用' : '筹码台已停用');
        }}/>启用筹码台
      </label>
    </div>
    <div className="flex gap-2 max-w-sm">
      <input type="password" autoComplete="new-password" value={password} maxLength={128}
        onChange={e => setPassword(e.target.value)} placeholder="输入新工具密码"
        className="flex-1 min-w-0 px-3 py-2 bg-white border border-slate-300 rounded-xl"/>
      <button disabled={!password.trim()} className="px-3 py-2 bg-slate-900 rounded-xl text-white font-bold disabled:opacity-50 cursor-pointer"
        onClick={() => {
          if (window.confirm('修改后所有筹码台设备都需重新登录，确定继续？'))
            update({newPassword:password},'工具密码已更新，旧设备已注销');
        }}>修改工具密码</button>
    </div>
    <button className="text-rose-700 font-bold py-2 cursor-pointer" onClick={() => {
      if (window.confirm('结束场次并归档？本手未结算的投入将原路退回，保留房间设置。'))
        update({archive:true,requestId:requestId(),expectedVersion:config.version},'当前场次已归档，筹码台已重置');
    }}>归档并重置房间</button>
    {error && <p role="alert" className="text-rose-700">{error}</p>}
  </fieldset>;
}

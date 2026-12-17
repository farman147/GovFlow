import { useEffect, useState } from 'react';
import api from '../../api/axios';

export default function ReplacementRequests() {
  const [requests, setRequests] = useState([]);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const load = async () => { try { const result = await api.get('/api/staff/replacement-requests'); setRequests(result.data?.data?.requests || []); } catch { setMessage('Unable to load replacement requests.'); } };
  useEffect(() => { load(); const timer = window.setInterval(load, 15000); return () => window.clearInterval(timer); }, []);
  const respond = async (id, decision) => { setBusy(id); setMessage(''); try { await api.patch(`/api/staff/replacement-requests/${id}/respond`, { decision }); await load(); setMessage(`Response ${decision}d.`); } catch (err) { setMessage(err.response?.data?.message || 'Unable to send your response.'); } finally { setBusy(''); } };
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-lg font-bold">Replacement availability requests</h2>{message ? <p className="mt-2 text-sm text-slate-600">{message}</p> : null}<div className="mt-3 space-y-3">{requests.length ? requests.map((request) => <article key={request._id} className="rounded-xl border p-4"><h3 className="font-semibold">{request.service?.name} {request.counter ? `· Counter ${request.counter.counterNumber}` : ''}</h3><p className="mt-1 text-sm text-slate-600">Reason: {request.reason}</p><p className="text-xs text-slate-500">Respond by {new Date(request.responseDeadline).toLocaleTimeString()}</p><div className="mt-3 flex gap-2"><button disabled={busy === request._id} onClick={() => respond(request._id, 'accept')} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Accept</button><button disabled={busy === request._id} onClick={() => respond(request._id, 'decline')} className="rounded-lg border px-4 py-2 text-sm font-semibold disabled:opacity-50">Decline</button></div></article>) : <p className="text-sm text-slate-500">No open requests.</p>}</div></section>;
}

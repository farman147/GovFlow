import { useEffect, useState } from 'react';
import api from '../../api/axios';

export default function AdminReplacementRequests() {
  const [requests, setRequests] = useState([]);
  const [error, setError] = useState('');
  const load = async () => {
    try { const result = await api.get('/api/admin/replacement-requests'); setRequests(result.data?.data?.requests || []); setError(''); }
    catch { setError('Unable to load replacement requests.'); }
  };
  useEffect(() => { load(); const timer = window.setInterval(load, 8000); return () => window.clearInterval(timer); }, []);
  const confirm = async (id) => { try { await api.post(`/api/admin/replacement-requests/${id}/confirm`); await load(); } catch (err) { setError(err.response?.data?.message || 'Unable to confirm this assignment.'); } };
  const cancel = async (id) => { try { await api.post(`/api/admin/replacement-requests/${id}/cancel`); await load(); } catch (err) { setError(err.response?.data?.message || 'Unable to cancel this request.'); } };
  const retry = async (id) => { try { await api.post(`/api/admin/replacement-requests/${id}/retry`); await load(); } catch (err) { setError(err.response?.data?.message || 'Unable to start another request.'); } };
  return <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex items-center justify-between"><div><h2 className="text-lg font-bold text-slate-900">Staff Replacement Requests</h2><p className="text-sm text-slate-500">Review responses and confirm eligible coverage.</p></div><button onClick={load} className="rounded-lg border px-3 py-2 text-sm">Refresh</button></div>
    {error ? <p className="mt-3 text-sm text-rose-700">{error}</p> : null}
    <div className="mt-4 space-y-3">{requests.length ? requests.map((request) => <article key={request._id} className="rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{request.service?.name || 'Service'} · {request.status.replace('_', ' ')}</h3><p className="mt-1 text-sm text-slate-600">Original staff: {request.originalStaff?.name || '—'} · {request.counter ? `Counter ${request.counter.counterNumber}` : 'No counter'}</p><p className="text-sm text-slate-600">{request.reason}</p><p className="mt-1 text-xs text-slate-500">Created: {new Date(request.createdAt).toLocaleString()} · Deadline: {new Date(request.responseDeadline).toLocaleString()}{request.status === 'checking' ? ` · ${Math.max(0, Math.ceil((new Date(request.responseDeadline).getTime() - Date.now()) / 1000))} seconds remaining` : ''}</p><p className="text-xs text-slate-500">Contacted: {request.contactedStaff?.map((staff) => staff.name).join(', ') || 'No eligible staff found'}</p><p className="text-xs text-slate-500">Responses: {request.responses?.map((response) => `${response.staff?.name || 'Staff'} ${response.decision}`).join(', ') || 'Awaiting responses'}</p>{request.acceptedStaff ? <p className="mt-1 text-sm text-emerald-700">Accepted by {request.acceptedStaff.name}; awaiting admin confirmation.</p> : null}{request.confirmedBy ? <p className="mt-1 text-sm text-emerald-700">Confirmed by {request.confirmedBy.name} · {request.confirmedAt ? new Date(request.confirmedAt).toLocaleString() : ''}</p> : null}</div>
      <div className="flex gap-2">{request.status === 'accepted' ? <button onClick={() => confirm(request._id)} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">Confirm Assignment</button> : null}{['checking', 'accepted'].includes(request.status) ? <button onClick={() => cancel(request._id)} className="rounded-lg border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-700">Cancel Request</button> : null}{request.status === 'not_available' ? <button onClick={() => retry(request._id)} className="rounded-lg border border-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-800">Request Another Replacement</button> : null}</div></div>
    </article>) : <p className="text-sm text-slate-500">No replacement requests yet.</p>}</div>
  </section>;
}

import { useCallback, useEffect, useState } from 'react';
import { getApiErrorMessage } from '../../api/axios';
import api from '../../api/axios';

export default function AttendancePanel() {
  const [data, setData] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [requests, setRequests] = useState([]);

  const load = useCallback(async () => {
    try {
      const [response, requestsResponse] = await Promise.all([
        api.get('/api/staff/attendance', { params: { page: historyPage, limit: 20 } }),
        api.get('/api/staff/assignment-requests', { params: { page: 1, limit: 50 } }),
      ]);
      setData(response.data?.data || null);
      setRequests(requestsResponse.data?.data?.requests || []);
      setError('');
    } catch (loadError) {
      setError(getApiErrorMessage(loadError, 'Unable to load attendance.'));
    }
  }, [historyPage]);

  useEffect(() => { Promise.resolve().then(load); }, [load]);

  const submit = async (endpoint, payload = {}) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await api.post(`/api/staff/attendance/${endpoint}`, payload);
      setMessage(response.data?.message || 'Attendance updated.');
      setReason('');
      await load();
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to update attendance.'));
    } finally {
      setBusy(false);
    }
  };

  const respondToRequest = async (requestId, decision) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await api.patch(`/api/staff/assignment-requests/${requestId}/respond`, { decision });
      setMessage(response.data?.message || 'Coverage request updated.');
      await load();
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to respond to this coverage request.'));
    } finally {
      setBusy(false);
    }
  };

  const today = data?.today;
  const absenceOpen = ['pending', 'confirmed'].includes(data?.absence?.status);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Today · {data?.workDate || '...'}</p>
          <h2 className="mt-1 text-lg font-bold text-slate-900">Attendance</h2>
          <p className="mt-1 text-sm text-slate-500">
            {today ? `Checked in ${new Date(today.checkInAt).toLocaleTimeString()}${today.checkOutAt ? ` · Checked out ${new Date(today.checkOutAt).toLocaleTimeString()}` : ''}` : absenceOpen ? `Absence reported · ${data.absence.status}` : 'No attendance record yet.'}
          </p>
        </div>
        {data?.coverage?.alternateStaff && <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900"><strong>Today’s coverage:</strong> {data.coverage.alternateStaff.name} is covering your services/counter ({data.coverage.startDate} – {data.coverage.endDate}).</div>}
        <div className="flex flex-wrap gap-2">
          {!today && !absenceOpen && <button type="button" disabled={busy} onClick={() => submit('check-in')} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Check in</button>}
          {today && !today.checkOutAt && <button type="button" disabled={busy} onClick={() => submit('check-out')} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50">Check out</button>}
        </div>
      </div>
      {!today && !absenceOpen && (
        <form className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row" onSubmit={(event) => { event.preventDefault(); submit('absence', { reason }); }}>
          <label className="sr-only" htmlFor="absence-reason">Absence reason</label>
          <input id="absence-reason" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} required placeholder="Report an absence (reason)" className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
          <button type="submit" disabled={busy || !reason.trim()} className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900 disabled:opacity-50">Report absence</button>
        </form>
      )}
      {message && <p role="status" className="mt-3 text-sm text-emerald-700">{message}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      <div className="mt-4 border-t border-slate-100 pt-4">
        <h3 className="font-semibold text-slate-900">Coverage requests</h3>
        <p className="mt-1 text-sm text-slate-500">Review requests from your administrator and accept only if you are available.</p>
        <ul className="mt-3 space-y-3">
          {requests.map((request) => (
            <li key={request._id} className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-medium text-slate-900">Cover {request.absentStaff?.name || 'a staff member'}</p>
                <p className="text-sm text-slate-500">{request.absentStaff?.department || 'Department not set'} · {request.startDate} – {request.endDate}</p>
                <p className="mt-1 text-xs capitalize text-slate-500">Request {request.status}</p>
              </div>
              {request.status === 'pending' && <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={() => respondToRequest(request._id, 'accept')} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Accept</button>
                <button type="button" disabled={busy} onClick={() => respondToRequest(request._id, 'decline')} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">Decline</button>
              </div>}
            </li>
          ))}
          {!requests.length && <li className="text-sm text-slate-500">You have no coverage requests.</li>}
        </ul>
      </div>
      <details className="mt-4 border-t border-slate-100 pt-3">
        <summary className="cursor-pointer text-sm font-semibold text-slate-700">Attendance history ({data?.history?.total || 0})</summary>
        <ul className="mt-3 divide-y divide-slate-100">
          {(data?.history?.records || []).map((record) => <li key={record._id} className="flex justify-between gap-3 py-2 text-sm"><span>{record.workDate}</span><span className="text-slate-500">{new Date(record.checkInAt).toLocaleTimeString()} – {record.checkOutAt ? new Date(record.checkOutAt).toLocaleTimeString() : 'On duty'}</span></li>)}
          {!data?.history?.records?.length && <li className="py-2 text-sm text-slate-500">No previous attendance records.</li>}
        </ul>
        <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
          <span>Page {data?.history?.page || 1} of {data?.history?.pages || 1}</span>
          <div className="flex gap-2"><button type="button" disabled={historyPage <= 1} onClick={() => setHistoryPage((page) => page - 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-50">Previous</button><button type="button" disabled={historyPage >= (data?.history?.pages || 1)} onClick={() => setHistoryPage((page) => page + 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-50">Next</button></div>
        </div>
      </details>
    </section>
  );
}

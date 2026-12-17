import { useCallback, useEffect, useState } from 'react';
import api, { getApiErrorMessage } from '../../api/axios';

const actionButtons = 'rounded-lg px-3 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50';

export default function AdminAttendancePanel() {
  const [attendance, setAttendance] = useState([]);
  const [workDate, setWorkDate] = useState('');
  const [cases, setCases] = useState([]);
  const [staff, setStaff] = useState([]);
  const [assignmentForms, setAssignmentForms] = useState({});
  const [messages, setMessages] = useState({});
  const [attendancePage, setAttendancePage] = useState(1);
  const [casePage, setCasePage] = useState(1);
  const [attendancePaging, setAttendancePaging] = useState({ page: 1, pages: 1 });
  const [casePaging, setCasePaging] = useState({ page: 1, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [attendanceResponse, absencesResponse, staffResponse] = await Promise.all([
        api.get('/api/admin/attendance', { params: { page: attendancePage, limit: 25 } }),
        api.get('/api/admin/absences', { params: { page: casePage, limit: 25 } }),
        api.get('/api/admin/staff'),
      ]);
      setAttendance(attendanceResponse.data?.data?.records || []);
      setWorkDate(attendanceResponse.data?.data?.workDate || '');
      setAttendancePaging({ page: attendanceResponse.data?.data?.page || 1, pages: attendanceResponse.data?.data?.pages || 1 });
      setCases(absencesResponse.data?.data?.cases || []);
      setCasePaging({ page: absencesResponse.data?.data?.page || 1, pages: absencesResponse.data?.data?.pages || 1 });
      setStaff(staffResponse.data?.data?.staff || []);
    } catch (loadError) {
      setError(getApiErrorMessage(loadError, 'Unable to load attendance and absence cases.'));
    } finally {
      setLoading(false);
    }
  }, [attendancePage, casePage]);

  useEffect(() => { Promise.resolve().then(load); }, [load]);

  const runAction = async (absence, action, payload = {}, confirmText = '') => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusyId(absence._id);
    setError('');
    setNotice('');
    try {
      await api.post(`/api/admin/absences/${absence._id}/actions/${action}`, payload);
      setNotice(`Absence case ${action} completed.`);
      await load();
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, `Unable to ${action} this absence case.`));
    } finally {
      setBusyId('');
    }
  };

  const requestCoverage = async (absence) => {
    const form = assignmentForms[absence._id] || {};
    if (!form.staffId) {
      setError('Select a staff member to request coverage.');
      return;
    }
    setBusyId(absence._id);
    setError('');
    setNotice('');
    try {
      await api.post(`/api/admin/absences/${absence._id}/requests`, {
        staffId: form.staffId,
        startDate: form.startDate || absence.workDate,
        endDate: form.endDate || absence.workDate,
      });
      setNotice('Coverage request sent. The staff member must accept it from their dashboard.');
      await load();
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Unable to send coverage request.'));
    } finally {
      setBusyId('');
    }
  };

  const updateAssignmentForm = (absenceId, field, value) => {
    setAssignmentForms((current) => ({
      ...current,
      [absenceId]: { ...current[absenceId], [field]: value },
    }));
  };

  if (loading) return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading attendance records…</div>;

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4"><h2 className="font-bold text-slate-900">Today’s attendance</h2><p className="text-sm text-slate-500">Check-in records for {workDate || 'the configured current workday'}.</p></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Staff member</th><th className="px-5 py-3">Department</th><th className="px-5 py-3">Check-in</th><th className="px-5 py-3">Check-out</th><th className="px-5 py-3">Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {attendance.map((record) => <tr key={record._id}><td className="px-5 py-3 font-medium text-slate-900">{record.staff?.name || 'Staff account'}<span className="block text-xs font-normal text-slate-500">{record.staff?.email}</span></td><td className="px-5 py-3 text-slate-600">{record.staff?.department || '—'}</td><td className="px-5 py-3">{new Date(record.checkInAt).toLocaleTimeString()}</td><td className="px-5 py-3">{record.checkOutAt ? new Date(record.checkOutAt).toLocaleTimeString() : '—'}</td><td className="px-5 py-3">{record.checkOutAt ? 'Checked out' : 'On duty'}</td></tr>)}
              {!attendance.length && <tr><td colSpan="5" className="px-5 py-8 text-center text-slate-500">No attendance has been recorded today.</td></tr>}
            </tbody>
          </table>
        </div>
        <footer className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
          <span>Page {attendancePaging.page} of {attendancePaging.pages}</span>
          <div className="flex gap-2"><button type="button" disabled={attendancePage <= 1} onClick={() => setAttendancePage((page) => page - 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-50">Previous</button><button type="button" disabled={attendancePage >= attendancePaging.pages} onClick={() => setAttendancePage((page) => page + 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-50">Next</button></div>
        </footer>
      </section>
      <section className="space-y-3">
        <div><h2 className="font-bold text-slate-900">Absence cases</h2><p className="text-sm text-slate-500">Private reasons are visible to administrators only.</p></div>
        {cases.map((absence) => {
          const form = assignmentForms[absence._id] || {};
          const otherStaff = staff.filter((member) => member._id !== absence.staff?._id);
          const busy = busyId === absence._id;
          return (
            <article key={absence._id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-slate-900">{absence.staff?.name || 'Staff account'}</h3><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs capitalize text-slate-700">{absence.status}</span></div>
                  <p className="mt-1 text-xs text-slate-500">{absence.caseType === 'missed_check_in' ? 'Missed check-in alert · ' : ''}{absence.staff?.department || 'Department not set'} · {absence.workDate}</p>
                  <p className="mt-3 max-w-3xl whitespace-pre-wrap text-sm text-slate-700">{absence.reason}</p>
                  {absence.assignment && <p className="mt-2 text-xs text-slate-600">Temporary coverage by {absence.assignment.alternateStaff?.name || 'staff member'}: {absence.assignment.startDate} – {absence.assignment.endDate} · {absence.assignment.status}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {absence.status === 'pending' && <button disabled={busy} onClick={() => runAction(absence, 'confirm', {}, 'Confirm this absence case?')} className={`${actionButtons} bg-emerald-50 text-emerald-800`}>Confirm</button>}
                  {['pending', 'confirmed'].includes(absence.status) && <button disabled={busy} onClick={() => runAction(absence, 'dismiss', {}, 'Dismiss this absence case?')} className={`${actionButtons} bg-rose-50 text-rose-800`}>Dismiss</button>}
                  {['pending', 'confirmed'].includes(absence.status) && <button disabled={busy} onClick={() => runAction(absence, 'resolve', {}, 'Resolve this case without a temporary assignment?')} className={`${actionButtons} bg-slate-100 text-slate-700`}>Resolve</button>}
                  {absence.assignment?.status === 'active' && <button disabled={busy} onClick={() => runAction(absence, 'restore', {}, 'Restore the regular staffing arrangement and close this case?')} className={`${actionButtons} bg-blue-50 text-blue-800`}>Restore assignment</button>}
                </div>
              </div>
              {absence.status === 'confirmed' && !absence.assignment && (
                <div className="mt-4 grid gap-2 border-t border-slate-100 pt-4 md:grid-cols-[1fr_1fr_1fr_auto]">
                  <label className="sr-only" htmlFor={`coverage-staff-${absence._id}`}>Staff member to request</label>
                  <select id={`coverage-staff-${absence._id}`} value={form.staffId || ''} onChange={(event) => updateAssignmentForm(absence._id, 'staffId', event.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                    <option value="">Choose staff to request</option>
                    {otherStaff.map((member) => {
                      const eligible = member.department === absence.staff?.department;
                      return <option key={member._id} value={member._id} disabled={!eligible}>{member.name} · {member.department || 'No department'}{eligible ? '' : ' (different department)'}</option>;
                    })}
                  </select>
                  <input aria-label="Coverage start date" type="date" min={absence.workDate} value={form.startDate || absence.workDate} onChange={(event) => updateAssignmentForm(absence._id, 'startDate', event.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                  <input aria-label="Coverage end date" type="date" min={form.startDate || absence.workDate} value={form.endDate || absence.workDate} onChange={(event) => updateAssignmentForm(absence._id, 'endDate', event.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                  <button disabled={busy || !form.staffId} onClick={() => requestCoverage(absence)} className={`${actionButtons} bg-slate-900 text-white`}>Request coverage</button>
                </div>
              )}
              {(absence.assignmentRequests || []).length > 0 && <div className="mt-3 border-t border-slate-100 pt-3"><h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Coverage requests</h4><ul className="mt-2 space-y-1">{absence.assignmentRequests.map((request) => <li key={request._id} className="text-sm text-slate-700">{request.requestedStaff?.name || 'Staff member'} · {request.startDate} – {request.endDate} · <span className="capitalize">{request.status}</span></li>)}</ul></div>}
              {['pending', 'confirmed'].includes(absence.status) && (
                <div className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row">
                  <input aria-label="Notification message" maxLength={500} value={messages[absence._id] || ''} onChange={(event) => setMessages((current) => ({ ...current, [absence._id]: event.target.value }))} placeholder="Optional update for this staff member" className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                  <button disabled={busy || !messages[absence._id]?.trim()} onClick={() => runAction(absence, 'notify', { message: messages[absence._id] })} className={`${actionButtons} border border-slate-200 text-slate-700`}>Notify staff</button>
                </div>
              )}
            </article>
          );
        })}
        {!cases.length && <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No absence cases have been reported.</div>}
        {cases.length > 0 && <div className="flex items-center justify-between text-xs text-slate-500"><span>Page {casePaging.page} of {casePaging.pages}</span><div className="flex gap-2"><button type="button" disabled={casePage <= 1} onClick={() => setCasePage((page) => page - 1)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 disabled:opacity-50">Previous cases</button><button type="button" disabled={casePage >= casePaging.pages} onClick={() => setCasePage((page) => page + 1)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 disabled:opacity-50">Next cases</button></div></div>}
      </section>
    </div>
  );
}

import { CalendarDays, Clock3 } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function StaffAppointmentSummary({ appointments = [] }) {
  const upcoming = [...appointments]
    .filter((appointment) => ['scheduled', 'checked_in'].includes(appointment.status))
    .sort((a, b) => new Date(a.appointmentDate) - new Date(b.appointmentDate) || a.appointmentTime.localeCompare(b.appointmentTime))
    .slice(0, 5);

  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex items-center justify-between gap-3">
      <div><h2 className="text-lg font-bold text-slate-900">Appointments for your services</h2><p className="mt-1 text-sm text-slate-500">Bookings appear here when they match your assigned service roster.</p></div>
      <Link to="/staff/appointments" className="shrink-0 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">All appointments</Link>
    </div>
    {upcoming.length ? <ul className="mt-4 divide-y divide-slate-100">{upcoming.map((appointment) => <li key={appointment._id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"><div><p className="font-semibold text-slate-800">{appointment.applicantName || appointment.citizen?.name || 'Citizen'} <span className="font-normal text-slate-500">· {appointment.service?.name || 'Service'}</span></p><p className="mt-1 flex items-center gap-3 text-xs text-slate-500"><span className="inline-flex items-center gap-1"><CalendarDays size={13}/>{appointment.appointmentDateKey || new Date(appointment.appointmentDate).toISOString().slice(0, 10)}</span><span className="inline-flex items-center gap-1"><Clock3 size={13}/>{appointment.appointmentTime}</span></p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold capitalize text-slate-600">{appointment.status.replace('_', ' ')}</span></li>)}</ul> : <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No upcoming appointments are assigned to your services.</p>}
  </section>;
}

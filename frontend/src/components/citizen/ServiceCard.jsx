import { Clock3, FileText, MapPin, ShieldCheck, Ticket } from 'lucide-react';

const formatMinutes = (minutes) => {
  if (minutes === undefined || minutes === null || minutes === '') return 'Not specified';
  return `${minutes} min`;
};

export default function ServiceCard({ service, onTakeToken, onBookAppointment, onViewDetails, isTaking = false }) {
  const documents = Array.isArray(service?.requiredDocuments) ? service.requiredDocuments : [];
  const isAvailable = service?.availability?.status === 'available';
  const staffedCount = Number(service?.availability?.staffedCounters || 0);
  const estimatedTime = service?.estimatedProcessingTime ?? service?.averageServiceTime ?? service?.averageServiceDuration;
  const statusText = service?.isActive === false
    ? 'Service paused'
    : isAvailable
      ? `Available now · ${staffedCount} counter${staffedCount === 1 ? '' : 's'} staffed`
      : 'Check staff availability · staff has not checked in yet';

  return (
    <article className="flex min-h-[460px] flex-col justify-between rounded-[28px] border border-cyan-200 bg-slate-50 p-5 shadow-[0_10px_30px_rgba(15,23,42,0.04)] transition duration-200 hover:-translate-y-0.5 hover:border-cyan-300 hover:shadow-[0_12px_30px_rgba(14,116,144,0.08)]">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="mb-2 inline-flex rounded-full border border-cyan-200 bg-cyan-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-700">
              {service?.code || 'SERVICE'}
            </div>
            <h3 className="text-[2rem] font-semibold leading-tight tracking-[-0.04em] text-slate-900">
              {service?.name || 'Unnamed service'}
            </h3>
          </div>

          <span
            className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] ${
              service?.isActive === false ? 'bg-slate-200 text-slate-700' : 'bg-cyan-100 text-cyan-700'
            }`}
          >
            {service?.isActive === false ? 'Inactive' : 'Active'}
          </span>
        </div>

        <div className="mt-4 flex items-center gap-2 text-sm text-slate-500">
          <MapPin size={16} className="text-slate-400" />
          <span>{service?.department || 'Department information unavailable'}</span>
        </div>

        <p className={`mt-2 text-xs font-semibold ${service?.isActive === false ? 'text-slate-600' : isAvailable ? 'text-emerald-700' : 'text-amber-700'}`}>
          {statusText}
        </p>

        <p className="mt-4 text-sm leading-6 text-slate-600">
          {service?.description || 'No service description was provided by the backend.'}
        </p>

        <div className="mt-5 space-y-3 text-sm text-slate-600">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-slate-500">
              <Clock3 size={14} className="text-slate-400" />
              Estimated time
            </span>
            <strong className="font-medium text-slate-900">{formatMinutes(estimatedTime)}</strong>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-slate-500">
              <ShieldCheck size={14} className="text-slate-400" />
              Documents
            </span>
            <strong className="font-medium text-slate-900">{documents.length ? `${documents.length} required` : 'None listed'}</strong>
          </div>
        </div>

        {documents.length ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {documents.slice(0, 3).map((doc) => (
              <span key={doc} className="rounded-full bg-slate-200/80 px-2.5 py-1 text-xs text-slate-600">
                {doc}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <div className="mt-6 flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onBookAppointment?.(service)}
            disabled={!service?.isActive}
            className="inline-flex items-center justify-center gap-1.5 rounded-full border border-cyan-300 bg-cyan-50 px-3 py-2 text-xs font-semibold text-cyan-800 transition hover:bg-cyan-100 disabled:opacity-50"
          >
            Book Appointment
          </button>

          <button
            type="button"
            onClick={() => onTakeToken?.(service)}
            disabled={!service?.isActive || isTaking}
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <Ticket size={14} />
            <span>{isTaking ? 'Creating...' : 'Take Token'}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onViewDetails?.(service)}
          className="inline-flex items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
        >
          View AI Assistant
        </button>
      </div>
    </article>
  );
}

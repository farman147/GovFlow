import { Bell, CheckCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import api from '../../api/axios';

export default function NotificationBell() {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await api.get('/api/notifications', { params: { limit: 10 } });
      const data = response.data?.data;
      setNotifications(data?.notifications || []);
      setUnreadCount(data?.unreadCount || 0);
      setError('');
    } catch {
      setError('Notifications could not be loaded.');
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(load);
    const intervalId = setInterval(load, 30000);
    return () => clearInterval(intervalId);
  }, [load]);

  const markRead = async (notification) => {
    if (notification.readAt) return;
    try {
      await api.patch(`/api/notifications/${notification._id}/read`);
      await load();
    } catch {
      setError('Unable to mark this notification as read.');
    }
  };

  const markAllRead = async () => {
    try {
      await api.patch('/api/notifications/read-all');
      await load();
    } catch {
      setError('Unable to mark notifications as read.');
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={open}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
      >
        <Bell size={18} />
        {unreadCount > 0 && <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-rose-600 px-1 text-center text-[10px] font-bold leading-5 text-white">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>
      {open && (
        <section className="absolute right-0 z-50 mt-2 w-[min(24rem,90vw)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl" aria-label="Notifications">
          <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div><h2 className="text-sm font-bold text-slate-900">Notifications</h2><p className="text-xs text-slate-500">{unreadCount} unread</p></div>
            <button type="button" onClick={markAllRead} disabled={!unreadCount} className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 disabled:text-slate-400"><CheckCheck size={14} /> Mark all read</button>
          </header>
          {error && <p role="alert" className="px-4 py-2 text-xs text-rose-700">{error}</p>}
          <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {notifications.map((notification) => (
              <li key={notification._id}>
                <button type="button" onClick={() => markRead(notification)} className={`w-full px-4 py-3 text-left hover:bg-slate-50 ${notification.readAt ? '' : 'bg-emerald-50/40'}`}>
                  <span className="flex items-start justify-between gap-3"><strong className="text-sm text-slate-900">{notification.title}</strong>{!notification.readAt && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-emerald-600" aria-label="Unread" />}</span>
                  <span className="mt-1 block text-xs leading-5 text-slate-600">{notification.message}</span>
                  <time className="mt-1 block text-[11px] text-slate-400" dateTime={notification.createdAt}>{new Date(notification.createdAt).toLocaleString()}</time>
                </button>
              </li>
            ))}
            {!notifications.length && !error && <li className="px-4 py-8 text-center text-sm text-slate-500">You’re all caught up.</li>}
          </ul>
        </section>
      )}
    </div>
  );
}

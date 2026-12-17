# GovFlow Backend

Production-oriented API for government service queues, appointments, counters, and operational dashboards. It uses Express, MongoDB/Mongoose, JWT authentication, and Socket.IO. The architecture keeps HTTP concerns in controllers, queue rules in `services/queueService.js`, and leaves `services/ai/` free for future AI capabilities.

## Setup

```bash
cd backend
npm install
copy .env.example .env
# Set MONGODB_URI and a strong JWT_SECRET in .env
npm run seed
npm run dev
```

The development seed creates `admin@govflow.com`; its password is the `SEED_ADMIN_PASSWORD` value in your private `.env`. Sample staff use `SEED_STAFF_PASSWORD` (or the admin password if omitted). Never commit `.env`.

## Environment

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port (default 5000) |
| `MONGODB_URI` | MongoDB connection string |
| `JWT_SECRET` | Long random JWT signing secret |
| `JWT_EXPIRES_IN` | Token lifetime, e.g. `7d` |
| `CLIENT_URL` | Comma-separated permitted browser origins |
| `SEED_ADMIN_PASSWORD` | Development-only admin password |
| `SEED_STAFF_PASSWORD` | Development-only staff password |
| `ATTENDANCE_TIME_ZONE` | IANA timezone used to assign attendance work dates (default `UTC`) |
| `ATTENDANCE_CHECKIN_DEADLINE` | Optional local-time `HH:mm` cutoff for detecting missed check-ins |
| `ATTENDANCE_WORKDAYS` | Optional comma-separated ISO weekdays (`1` Monday through `7` Sunday); enables missed-check-in detection with the cutoff |

## Authentication and roles

Register/login responses return a bearer JWT. Send it as `Authorization: Bearer <token>`. Public registration creates citizens only; include a valid admin bearer token to create `staff` or `admin` accounts. Citizens manage their own appointments/tokens, staff manage only assigned counters, and admins have full operational control.

## API endpoints

All API responses use `{ success, message, data }`; errors use `{ success: false, message }`.

| Area | Endpoints |
| --- | --- |
| Health | `GET /` |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `GET/PUT /api/auth/profile` |
| Services | `GET /api/services`, `GET /api/services/:id`, `POST/PUT/DELETE /api/services/:id` (admin writes) |
| Tokens | `POST /api/tokens`, `GET /api/tokens/my`, `GET /api/tokens/:id`, `GET /api/tokens/:id/status`, `GET /api/tokens/queue/:serviceId`, `POST /api/tokens/:id/call`, `/start`, `/complete`, `/skip`, `/cancel` |
| Queue convenience | `POST /api/tokens/queue/:serviceId/call-next` |
| Counters | `GET /api/counters`, `GET /api/counters/:id`, `POST/PUT /api/counters/:id`, `POST /api/counters/:id/assign`, `POST /api/counters/:id/status` |
| Appointments | `POST /api/appointments`, `GET /api/appointments/my`, `GET /api/appointments/:id`, `PUT /api/appointments/:id/cancel`, `POST /api/appointments/:id/check-in` |
| Admin | `GET /api/admin/dashboard`, `GET /api/admin/services/:id/statistics` |
| Staff attendance | `GET /api/staff/attendance`, `POST /api/staff/attendance/check-in`, `POST /api/staff/attendance/check-out`, `POST /api/staff/attendance/absence`, `GET /api/staff/assignment-requests`, `PATCH /api/staff/assignment-requests/:id/respond` |
| Admin attendance | `GET /api/admin/attendance`, `GET /api/admin/absences`, `GET /api/admin/staff`, `POST /api/admin/absences/:id/requests`, `POST /api/admin/absences/:id/alternate`, `POST /api/admin/absences/:id/actions/:action` |
| Staff availability and replacement | Citizen: `POST /api/services/:serviceId/availability/check`, `GET /api/services/:serviceId/availability`; staff: `GET /api/staff/replacement-requests`, `PATCH /api/staff/replacement-requests/:id/respond`; admin: `GET /api/admin/replacement-requests`, `POST /api/admin/replacement-requests/:id/confirm`, `/cancel`, `/retry` |
| Notifications | `GET /api/notifications`, `GET /api/notifications/unread-count`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all` |

Attendance endpoints use the authenticated staff identity; clients cannot supply another user's ID. Admin attendance and absence endpoints require the `admin` role. Absence reports notify administrators individually. Assignments require a confirmed case, a same-department staff alternate, a valid date range, and no overlapping active assignment for that alternate. Regular service/counter rosters are not overwritten; active assignments and day reservations are stored separately. Notification reads are scoped to the authenticated recipient.

Check-in and check-out endpoints need no identity fields; absence reporting accepts a non-empty `{ "reason": "..." }` up to 1000 characters. After confirming an absence case, an admin can request same-department coverage with `{ "staffId": "...", "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD" }` (dates default to the absence date), or assign a direct alternate with `{ "alternateStaffId": "...", "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD" }`. The requested staff member can review their own inbox and respond with `{ "decision": "accept" }` or `{ "decision": "decline" }`. An accepted request creates the temporary assignment; overlapping assignments and regular service/counter conflicts are rejected, and competing requests for that absence are cancelled. The absent staff member's attendance response includes the active cover's name for the current workday. The admin action route accepts `confirm`, `dismiss`, `resolve`, or `restore`; `notify` accepts `{ "message": "..." }`. Attendance/absence and notification list endpoints accept bounded `page` and `limit` query parameters.

Automatic missed-check-in cases are generated when an admin opens the attendance or absence view, not by a background scheduler. Set both `ATTENDANCE_CHECKIN_DEADLINE` and `ATTENDANCE_WORKDAYS` to enable this lazy detection. With either value unset, missed-check-in generation is disabled; staff-reported absences remain available.

`GET /api/services` includes `availability.status` and `availability.staffedCounters`, calculated from current-day check-ins and active temporary assignments. Configure `ATTENDANCE_TIME_ZONE` to match the office's local workday.

Staff replacement requests are deduplicated for the service and workday. The server sets `responseDeadline` to exactly ten minutes after creation and a background worker expires overdue requests after database startup. Staff can respond only when contacted, checked in, eligible for the service, and free of conflicting assignments. Admin confirmation revalidates attendance, eligibility, service state, and conflicts before creating the temporary assignment. A timed-out request can be retried from the admin replacement request panel. Citizens see request status and a countdown based on the server deadline; the countdown does not authorize a late response.

The new replacement request collection/indexes are created by Mongoose when the API starts. Ensure the database account can create indexes. The replacement processor runs in every API instance, while atomic MongoDB state transitions prevent two instances from expiring or confirming the same request twice.

For call operations send `{ "counterId": "..." }`. `call-next` takes the service in the URL and the same body. Token creation accepts `{ "serviceId": "...", "priority": "normal", "notes": "..." }`. Priority is limited to `normal` or `priority`.

## Queue and appointment flow

Token numbers use the service code plus a daily sequence (for example `RTO-001`), resetting for each service each UTC calendar day. A unique compound index and retry-on-conflict protect issuance when concurrent requests arrive. Queue order is priority first, then issuance time—not token number. The lifecycle is `waiting → called → in_service → completed`; skips/cancellation are restricted to valid source states.

Appointment check-in is available only on the appointment date and creates the token: appointment → check-in → token → queue → counter → service. Walk-ins create a token directly.

## Socket.IO

Clients emit `joinServiceQueue` with a service ID to join `service:<serviceId>`. They receive `queueUpdated`, `tokenCalled`, `tokenStarted`, `tokenCompleted`, and `tokenSkipped`. Emit `leaveServiceQueue` when no longer watching.

## Quick test

Run backend unit tests with `npm test` from `backend/`. For the API workflow:

1. Start MongoDB and configure `.env`, then run `npm run seed` and `npm run dev`.
2. `POST /api/auth/login` with the seeded admin credentials; save the bearer token.
3. `GET /api/services` to select a service ID, or create one as admin.
4. Register a citizen, log in as that citizen, and `POST /api/tokens`.
5. Log in as the staff assigned to the selected counter. Call the token, then start and complete it.
6. As the citizen, request `GET /api/tokens/:id/status` and watch Socket.IO events from the service room.
7. Create an appointment for today and call its check-in endpoint to verify the appointment path.
8. Test staff replacement using a service with an assigned staff absence, a same-department staff account that has checked in, and an admin account. Check availability as a citizen; accept as staff; confirm or retry from the admin attendance section.

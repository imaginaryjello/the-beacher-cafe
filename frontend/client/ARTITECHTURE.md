# The Beacher Café — Architecture Guide

A plain-language tour of how the app is built: what the pieces are, how they talk to each other, and why it was built this way.

---

## 1. The big picture

The Beacher Café app serves two groups of people:

- **Customers** use the public website. They can browse the menu, see today's specials and the gallery, check whether the café is open, and request a table.
- **Staff** use a private dashboard. They can edit the menu, manage photos and specials, confirm reservations, change opening hours, and manage the team.

Both are parts of **one React app**, and both talk to **one Express API**. Data lives in MongoDB. Images go to Cloudinary and emails go out through Resend.

It is a **monolith arranged in three tiers**:

| Tier | What it is | Where it runs |
|---|---|---|
| **Client** | React single-page app (public site + dashboard) | Vercel |
| **API** | Node.js + Express REST server | Render |
| **Data** | MongoDB Atlas, plus Cloudinary for images | Cloud services |

---

## 2. How the pieces connect

```
                Customer / Staff browser
                          │
          1. loads the    │   2. calls the API directly
             website      │      (fetch / axios → VITE_API_URL)
                ▼         │
     ┌──────────────────┐ │
     │      Vercel      │ │
     │ static React app │ │
     └──────────────────┘ │
                          ▼
              ┌──────────────────────┐
              │   Render (Express)   │
              │  /api/* REST routes  │
              └──────────────────────┘
               │          │          │
               ▼          ▼          ▼
         MongoDB Atlas  Cloudinary   Resend
          (all data)    (images)    (emails)
```

**What happens when someone visits the site:**

1. The browser asks **Vercel** for the website. Vercel returns the built React app (HTML, JS, CSS). Vercel only hosts files. It runs no server logic.
2. React starts in the browser and decides which page to show. Every URL is sent back to `index.html` (see `vercel.json`), so refreshing `/menu` still works.
3. When a page needs data, such as the menu, it calls the API on **Render**. The address comes from `VITE_API_URL`, which is set when the app is built.
4. Express checks the request (security headers, CORS, rate limits, login token). Then it reads or writes **MongoDB**, uploads to **Cloudinary**, or sends an email through **Resend**.
5. The API replies with JSON, and React updates only the part of the page that changed.

> **Note:** On Render's free tier the API goes to sleep after about 15 minutes without traffic. The first request after that can take up to a minute while it wakes up.

---

## 3. Tech stack and why each piece was chosen

The core is the **MERN** stack (MongoDB, Express, React, Node), with a few services around it.

| Layer | Technology | Why it's here |
|---|---|---|
| UI | **React 19** + **React Router 7** | The UI is built from components, and only the part that changes re-renders, so the site feels like an app. Routing happens in the browser, so moving between pages doesn't reload everything. |
| Styling | **Tailwind CSS 4** | Styles are written as utility classes next to the markup, which keeps the café's look consistent. |
| Build | **Vite 7** | Fast dev server and a small production build. |
| Server | **Node.js** + **Express 5** | Uses JavaScript on both ends. Node's non-blocking, event-driven I/O lets one small server handle many requests at once. Express adds routing and a simple middleware chain for security checks. |
| Database | **MongoDB Atlas** + **Mongoose 9** | Data is stored as JSON-like documents, which fits the app well. For example, weekly hours sit inside the settings document. Mongoose adds schemas, validation and defaults. |
| Images | **Cloudinary** (via `multer`) | Images are stored and resized outside the server, then served from a CDN. Uploads are converted to WebP and capped at 1200px wide. |
| Email | **Resend** | Sends reservation emails (received, confirmed, declined) and password resets. |
| Auth | **JWT** + **bcrypt** | Logins don't need server-side sessions, and passwords are stored only as hashes. |
| Security | **helmet**, **cors**, **express-rate-limit** | Sets safe HTTP headers, accepts requests only from the café's own frontend, and blocks brute-force attempts and spam. |
| Jobs | **node-cron** | Runs a nightly cleanup of expired sign-up requests. |

---

## 4. Project layout

```
the-beacher-cafe/
├── backend/                 → the API (deployed to Render)
│   ├── index.js             → entry point: env checks, middleware, mounts routes
│   ├── routes/              → one file per feature (menu, reservations, users…)
│   ├── model/               → Mongoose schemas (the shape of the data)
│   ├── middleware/auth.js   → login + role checks used by the routes
│   ├── config/              → Cloudinary and Resend setup, email templates
│   ├── utils/               → cron jobs, safe error responses
│   └── scripts/createAdmin.js → creates the first owner account
│
└── frontend/client/         → the website (deployed to Vercel)
    ├── src/App.jsx          → every page route in one place
    ├── src/pages/           → public pages (home, menu, gallery, reservation…)
    ├── src/pages/Dashboard/ → staff pages (menu editor, reservations, settings…)
    ├── src/pages/context/   → AuthContext: who is logged in
    ├── src/utils/PrivateRoute.jsx → guards the dashboard
    ├── src/components/      → shared pieces (banner, notification bell, uploader…)
    └── public/              → static photos bundled with the site
```

**How the backend is organized:** each route file handles one feature. Inside a route, a request passes through a short chain of steps:

```
request → rate limit (some routes) → verifyToken → role check → handler → MongoDB → JSON response
```

---

## 5. Who can do what (role-based access)

There are three roles. Each one can do everything the role below it can, plus more.

| Role | Who | Can do |
|---|---|---|
| **admin** | The owner | Everything, including approving, rejecting, promoting and deactivating staff |
| **coadmin** | Managers | Edit the menu, specials, gallery, hours and blocked dates; manage reservations |
| **employee** | Staff | View the dashboard, their profile and notifications |

Accounts also have a **status**, which describes where the person is in the hiring process:

```
 register ──► pending ──(owner approves)──► accepted ──(owner deactivates)──► inactive
                 │
                 └──(owner rejects, or nobody acts within 3 days)──► deleted
```

- New sign-ups are always `employee` + `pending`. The server ignores any role sent in the request body.
- A cron job deletes pending requests older than 3 days. It runs every night at midnight Toronto time, and also each time the server starts, so it catches up if the server was asleep.
- On a fresh database there is no owner yet to approve anyone, so you create the first owner with `npm run create-admin`.

**Access is checked in two places:**

1. **Frontend:** `PrivateRoute` reads the logged-in user. Pending and inactive users see a waiting or locked screen, and users with the wrong role are sent to `/unauthorized`. This is for a better experience only, not for security.
2. **Backend:** this is the real lock. `verifyToken` checks the JWT, then looks up the employee's *current* role and status in the database, and refuses anyone who isn't `accepted`. `requireCoAdminOrAdmin` and `requireAdmin` then check the role. Because the role comes from the database rather than the 7-day token, deactivating or demoting someone takes effect on their very next request. Even if someone bypasses the UI, the API refuses the request.

   When the app loads, the frontend also asks the API for the current role and status (`AuthContext`). That way a deactivated person sees the "account deactivated" screen instead of a broken dashboard.

---

## 6. Key flows, step by step

### Logging in
1. The staff member submits their email and password to `POST /api/login` (rate limited).
2. The server compares the password with the bcrypt hash and signs a **JWT valid for 7 days**. The token contains `id`, `role`, `status` and `email`.
3. The browser saves the token and user in `localStorage` through `AuthContext`.
4. Every dashboard request sends `Authorization: Bearer <token>`.

### Making a reservation (public)
1. The customer fills in the form, which calls `POST /api/reservations`.
2. The server runs several checks:
   - **Rate limit:** at most 3 requests per IP per hour.
   - **Honeypot:** a hidden field that only bots fill in. Bots get a fake "success" response.
   - **Rules from Settings:** the date isn't blocked, the café is open that day and at that time, the date is within the allowed booking window, and the party isn't too large.
3. The reservation is saved as `pending`. A notification goes to managers, and a "we received your request" email goes to the customer.
4. A manager confirms or declines it in the dashboard, and the customer automatically gets a matching email.

### Uploading an image (two steps)
1. The dashboard sends the file to `POST /api/upload?type=menu|gallery|specials…`. Multer keeps it in memory (5 MB max, jpg/png/webp only) and streams it to Cloudinary.
2. Cloudinary returns `imageUrl` and `publicId`. The dashboard then saves those on the menu item, special or gallery entry. The `publicId` is kept so the image can be deleted from Cloudinary later.

### Notifications
- Staff actions such as editing the menu, booking a reservation or a new sign-up create a notification. It is sent without waiting, so it never slows down the main request.
- `visibleTo` decides who sees it: `owner`, `coadmin` or `all`.
- `readBy` is a list of user ids, so every person has their own read/unread state for the same notification.

### Settings drive the public site
The single `Settings` document holds the hours for each day, café info, the announcement banner, blocked dates, reservation limits, and the **neon OPEN sign** mode (`auto` / `on` / `off`). Public pages read it through `useSettings()`. In `auto` mode, the sign works out "open now" in **Toronto time**, so visitors in other time zones see the café's real status.

---

## 7. Data model at a glance

| Collection | Holds | Notes |
|---|---|---|
| `Employee` | Staff accounts | `password` and reset token are hidden by default (`select: false`); the reset token is stored hashed |
| `Menu` | Menu items | `category`, `available` (to mark an item sold out), `displayOrder` |
| `Special` | Featured cards on the home page | `active` toggle, separate from the menu |
| `Gallery` | Home-page photo grid | Stores the Cloudinary `publicId` for deletion |
| `GalleryPage` | Photos on the `/gallery` page | Kept separate so each section is managed on its own |
| `Reservation` | Table requests | `pending → confirmed / cancelled / completed` |
| `Notification` | Dashboard alerts | `visibleTo` + per-user `readBy` |
| `Settings` | One document for café config | Hours, blocked dates, announcement, open-sign mode |

---

## 8. Security, in short

- **Passwords** are hashed with bcrypt and never returned by the API.
- **JWTs** must use HS256. The server refuses to start without `JWT_SECRET` and `MONGO_URL`.
- **CORS** only accepts requests from `FRONTEND_URL`.
- **helmet** sets safe HTTP headers.
- **Rate limits** protect login, registration, password reset and reservations. `trust proxy` makes the limit count each visitor separately instead of everyone behind Render's proxy as one.
- **Errors** are logged on the server, and the client only gets a generic message, so database details never leak.
- **Password reset** links are single-use and expire after 1 hour. The forgot-password endpoint gives the same reply whether or not the email exists.
- **Secrets** stay in `.env` files and host dashboards. Every `VITE_*` variable ends up in the public bundle, so none of them contain secrets.

---

## 9. Configuration

| Where | Variable | Purpose |
|---|---|---|
| Backend | `MONGO_URL` | MongoDB Atlas connection string |
| Backend | `JWT_SECRET` | Signs login tokens (changing it logs everyone out) |
| Backend | `CLOUDINARY_*` | Image hosting credentials |
| Backend | `RESEND_API_KEY` | Email sending |
| Backend | `EMAIL_FROM` | Sender address on a Resend-verified domain (required for launch) |
| Backend | `FRONTEND_URL` | Allowed CORS origin and the base for password-reset links |
| Frontend | `VITE_API_URL` | Where the website finds the API (set at build time) |

See `backend/.env.example`, `frontend/client/.env.example` and [DEPLOYMENT.md](DEPLOYMENT.md) for setup and hosting steps.

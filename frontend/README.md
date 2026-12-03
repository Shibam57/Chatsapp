# ChatVerse — React frontend

A WhatsApp-inspired direct messaging client, rebuilt from `frontend(3).zip` and matched to the accompanying `whatsapp-style-backend-fixed.zip`. This is not an official WhatsApp application and does not implement WhatsApp's end-to-end encryption.

## Quick start (local development)

Use Node.js 22 LTS (22.12+) and npm. Extract both ZIP archives into separate sibling directories (`backend` and `frontend`). Configure the backend first using its `.env.example` and README; MongoDB is required, and Cloudinary is required for image uploads. Start it at port **8000** with `npm ci` then `npm run dev` from the backend folder. Verify `http://localhost:8000/health` before opening the frontend.

In a second terminal, enter the extracted `frontend` folder and run:

```sh
npm ci
npm run dev
```

Open **http://localhost:5173**. There is no need for a frontend `.env` file with the default local setup: Vite proxies `/api` and `/socket.io` to `http://localhost:8000`. Its strict port setting avoids silently changing the origin. Keep the backend CORS origin `http://localhost:5173`. If your backend port differs, copy `.env.example` to `.env` and change `BACKEND_PROXY_TARGET`. Restart Vite after environment changes. Do not put database or JWT secrets in frontend variables; Vite's `VITE_*` variables are public.

## Features

- Register with optional avatar; explicitly log in after registration (the backend registration endpoint does not return tokens).
- Sign in with username or email, restore authenticated sessions, sign out on the server, update profile/avatar and change password.
- Responsive desktop and mobile interface, light/dark appearance, contact initials fallback, recent chats, unread counts and filters.
- Debounced contact and conversation-message search; text and image sending, preview, emoji picker, replies, edits, deletion for everyone, reactions.
- Real-time online/last seen, typing indicators, delivery and read receipt indicators; reconnect and reload the latest history and sidebar.
- Cursor-based older history loading, chronological message merge, ID deduplication between REST and socket responses, request error handling. Retry a failed send using the same client message ID while its draft is unchanged. Switching conversations discards the local composer draft; draft persistence and an offline send queue are not implemented.

## How it is connected

This frontend deliberately uses the backend's HttpOnly access and refresh cookies, rather than storing tokens in localStorage. The API client sets `credentials: 'include'`, refreshes and retries one time on protected HTTP 401 responses, and coalesces simultaneous refresh attempts. Browsers supporting Web Locks serialize refresh/login/logout across tabs; browsers without Web Locks can still race when simultaneous tabs rotate the same refresh token. Socket.IO uses cookie authentication, never a user ID as credentials. Refresh/reconnect attempts are bounded. The UI does not claim end-to-end encryption.

All REST paths are relative to `/api/v1` and match the new backend's actual controller return values. In particular:

- `POST /users/register` returns the user, not an authenticated session; then call `POST /users/login`.
- `GET /users/profile` returns the user directly in `data`; `/users/check` is not a profile endpoint.
- `GET /messages/users-with-messages` returns `filteredUsers`, `unseenMessages`, `lastMessages`.
- `GET /messages/:peerId` returns a data array plus top-level `pagination`; `POST /messages/send/:peerId` returns the message directly in `data`.
- `PUT /messages/mark-as-seen/:peerId` takes a **peer** ID, with the newest loaded message ID in `through`.
- `PATCH /messages/:messageId`, `DELETE /messages/:messageId`, `PATCH /messages/:messageId/reaction` are message-ID endpoints.
- Socket events: `getOnlineUsers`, `presence:lastSeen`, `newMessage`, `message:updated`, `message:deleted`, `message:delivered`, `messages:seen`, `typing:start`, `typing:stop`, `auth:expired`.
- Image uploads use multipart FormData with the `image` or `avatar` field, no manually set boundary. The backend supports JPEG, PNG, WebP and GIF up to 5 MB.

## Folder guide

```text
frontend/
  public/favicon.svg
  src/
    components/   Avatar, Icon, LeftSidebar, RightSidebar, Profile
    pages/        AuthPage, Home
    services/     api.js (fetch, cookies, refresh, timeout)
    store/        AuthContext, ChatContext
    utils/        chat.js (merge, validation, formatting)
    App.jsx       protected routing and theme
    main.jsx      React entry point
    index.css     responsive styles and themes
  test/          API and chat utility tests
  .env.example
  eslint.config.js
  vite.config.js
  package.json
  package-lock.json
```

Removed redundant dependencies (server-side Socket.IO, Axios, GSAP, Tailwind, Framer Motion and Zustand), default Vite branding and unused login/signup/animation components; retained React, Vite, React Router, Socket.IO client and React Hot Toast. Styles are external CSS. No `.env`, node_modules, or generated build output is included.

## Production deployment

`npm ci && npm run build` outputs `dist/`. Serve it through HTTPS with SPA fallback to `index.html` for client routes. Recommended: serve the frontend and reverse proxy `/api/` and `/socket.io/` (including WebSocket upgrades) on the **same public origin**, and configure backend CORS to that origin. The Vite development proxy is not a production server. If using a separate API origin, set `VITE_BACKEND_URL` to the HTTPS origin before building; configure backend CORS to the exact frontend origin, and cookie options appropriate to the deployment. Cross-site cookies may be blocked by browser settings; same-origin deployment is more reliable. Never use wildcard CORS with credentialed requests. Use HTTPS, correct cookie security settings, and review the backend deployment/security notes before publishing. `npm run preview` is for local build inspection, not production.

## Validation and smoke tests

Automated tests: `npm test` (Node built-in runner, no third-party packages needed). 18 tests passed during preparation. All 13 source modules passed a JSX/JS transpilation syntax check. The package lock was regenerated offline using the original pinned dependency versions. The environment could not resolve registry.npmjs.org; dependency installation failed, so `npm run build`, ESLint and live browser integration were not verified. Run these locally after installing dependencies:

```sh
npm ci
npm test
npm run lint
npm run build
```

With the fixed backend running, use two separate browser profiles or a normal and private window (different users cannot use the same cookie jar):

1. Register Alice and Bob, sign in and refresh both browser tabs; verify protected pages are inaccessible after logout.
2. Search by username or full name, open the other user's conversation and send a text. Check both clients for a single copy and receipt changes when the other user views the conversation.
3. Send a supported image with a caption; verify upload/preview and check errors for an unsupported type and oversized file.
4. Reply, react, remove reaction, edit and delete a sent message; verify both clients update. Search message history; load older messages after creating 51+ messages.
5. Type in one client and check the indicator on the other; check last seen when a client disconnects. Disconnect/reconnect network and confirm latest messages reload. Test token expiry with a short access lifetime in a disposable local environment.
6. Test profile updates, avatar and password change, sign-out, mobile navigation and light/dark mode. Check browser console and network requests for runtime errors.

## Limits

This client is for one-to-one messaging. Groups, voice/video calls, voice notes, documents, status stories, phone OTP, push notifications, blocking/reporting, end-to-end encryption and offline message delivery queues require additional backend support and are not implemented. Delivery acknowledgments mean a recipient client received the message; read receipts indicate the conversation was viewed by that client, not proof of human attention. The sidebar currently requests up to 100 recent contacts and message search up to the backend's default limit. Full production security, accessibility, multi-device and load testing remain necessary.

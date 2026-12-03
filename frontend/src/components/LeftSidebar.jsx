import { useEffect, useState } from "react";
import { useAuth } from "../store/AuthContext";
import { useChat } from "../store/ChatContext";
import { api } from "../services/api";
import { idOf, nameOf, preview, timeLabel, dayLabel } from "../utils/chat";
import Avatar from "./Avatar";
import Icon from "./Icon";
export default function LeftSidebar({ theme, toggleTheme, openProfile }) {
  const { user, online, connected, reconnect } = useAuth();
  const { chats, unread, last, active, select, sidebarError, reloadSidebar } =
    useChat();
  const [query, setQuery] = useState(""),
    [results, setResults] = useState([]),
    [searching, setSearching] = useState(false),
    [error, setError] = useState(""),
    [filter, setFilter] = useState("all");
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      setSearching(false);
      setError("");
      return;
    }
    const c = new AbortController();
    setSearching(true);
    setError("");
    setResults([]);
    const timer = setTimeout(async () => {
      try {
        const r = await api.request(
          "/users/search?q=" + encodeURIComponent(q),
          { signal: c.signal },
        );
        if (!c.signal.aborted) setResults(r.data);
      } catch (e) {
        if (!c.signal.aborted) setError(e.message);
      } finally {
        if (!c.signal.aborted) setSearching(false);
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [query]);
  const q = query.trim().toLowerCase();
  const matching = chats.filter(
    (u) =>
      (!q || `${nameOf(u)} ${u.username}`.toLowerCase().includes(q)) &&
      (filter === "all" || unread[u._id] > 0),
  );
  const contacts = results.filter(
    (u) => !matching.some((c) => c._id === u._id),
  );
  const choose = (u) => {
    select(u);
    setQuery("");
  };
  const row = (u, isContact = false) => {
    const m = last[u._id],
      count = unread[u._id] || 0;
    return (
      <button
        key={u._id}
        className={`chat-row ${active === u._id ? "active" : ""}`}
        onClick={() => choose(u)}
        aria-current={active === u._id ? "true" : undefined}
      >
        <Avatar user={u} online={online.includes(u._id)} />
        <span className="chat-row-body">
          <span className="chat-row-title">
            <strong>{nameOf(u)}</strong>
            {m && (
              <small>
                {new Date(m.createdAt).toDateString() ===
                new Date().toDateString()
                  ? timeLabel(m.createdAt)
                  : dayLabel(m.createdAt)}
              </small>
            )}
          </span>
          <span className="chat-row-sub">
            <span>
              {isContact
                ? "@" + u.username
                : (m && idOf(m.senderId) === idOf(user) ? "You: " : "") +
                  preview(m)}
            </span>
            {count > 0 && (
              <b className="unread">{count > 99 ? "99+" : count}</b>
            )}
          </span>
        </span>
      </button>
    );
  };
  return (
    <aside className="sidebar">
      <header className="brand-bar">
        <div className="brand">
          <span className="brand-logo">
            <Icon name="chat" size={23} />
          </span>
          <span>
            ChatVerse<small>MESSENGER</small>
          </span>
        </div>
        <button
          className="icon-button"
          title="Switch appearance"
          aria-label="Switch appearance"
          onClick={toggleTheme}
        >
          <Icon name={theme === "dark" ? "sun" : "moon"} />
        </button>
        <button
          className="avatar-button"
          onClick={openProfile}
          aria-label="Open your profile"
        >
          <Avatar user={user} size="small" />
        </button>
      </header>
      <div className="sidebar-title">
        <div>
          <h1>Chats</h1>
          <p>Keep the conversation going.</p>
        </div>
        <button
          className="icon-button accent"
          aria-label="Find a new contact"
          title="Find a new contact"
          onClick={() => document.getElementById("contact-search")?.focus()}
        >
          <Icon name="plus" />
        </button>
      </div>
      <div className="search-field">
        <Icon name="search" />
        <input
          id="contact-search"
          aria-label="Search chats or users"
          placeholder="Search chats or find people"
          value={query}
          maxLength={80}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            className="icon-button"
            aria-label="Clear search"
            onClick={() => setQuery("")}
          >
            <Icon name="close" size={16} />
          </button>
        )}
      </div>
      <div className="filters">
        <button
          className={filter === "all" ? "selected" : ""}
          onClick={() => setFilter("all")}
        >
          All chats
        </button>
        <button
          className={filter === "unread" ? "selected" : ""}
          onClick={() => setFilter("unread")}
        >
          Unread
        </button>
      </div>
      <div className="chat-list">
        {sidebarError && (
          <div className="inline-error">
            {sidebarError} <button onClick={reloadSidebar}>Retry</button>
          </div>
        )}
        {matching.length > 0 && (
          <div className="list-label">Recent conversations</div>
        )}
        {matching.map((u) => row(u))}
        {q && (
          <>
            <div className="list-label">People</div>
            {searching ? (
              <p className="muted-list">Searching…</p>
            ) : error ? (
              <p className="inline-error">{error}</p>
            ) : contacts.length ? (
              contacts.map((u) => row(u, true))
            ) : (
              <p className="muted-list">No other matches.</p>
            )}
          </>
        )}
        {!q && !matching.length && (
          <div className="empty-sidebar">
            <Icon name="chat" size={35} />
            <strong>
              {filter === "unread" ? "All caught up" : "No conversations yet"}
            </strong>
            <p>
              {filter === "unread"
                ? "Unread chats will appear here."
                : "Search for a username or full name to start chatting."}
            </p>
          </div>
        )}
      </div>
      <footer className="sidebar-footer">
        <span className={`connection-dot ${connected ? "online" : ""}`} />
        {connected ? "Connected" : "Live connection offline"}
        {!connected && <button onClick={reconnect}>Reconnect</button>}
        <span className="footer-brand">ChatVerse</span>
      </footer>
    </aside>
  );
}

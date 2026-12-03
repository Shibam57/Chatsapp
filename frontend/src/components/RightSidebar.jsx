import { useEffect, useLayoutEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { useAuth } from "../store/AuthContext";
import { useChat } from "../store/ChatContext";
import { api } from "../services/api";
import {
  idOf,
  nameOf,
  preview,
  timeLabel,
  dayLabel,
  validateImage,
  imageTypes,
  newMessageId,
} from "../utils/chat";
import Avatar from "./Avatar";
import Icon from "./Icon";
const emojis = [
  "❤️",
  "👍",
  "😂",
  "😮",
  "😢",
  "🙏",
  "😊",
  "🎉",
  "🔥",
  "👋",
  "✅",
  "💚",
];

function ImagePreview({ file }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!file) return;
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url && <img src={url} alt="Attachment preview" />;
}

function Message({
  message,
  mine,
  quoted,
  onReply,
  onEdit,
  onDelete,
  onReact,
}) {
  const [menu, setMenu] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e) => {
      if (!ref.current?.contains(e.target)) setMenu(false);
    };
    const key = (e) => {
      if (e.key === "Escape") setMenu(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", key);
    };
  }, [menu]);
  const run = (fn) => {
    setMenu(false);
    fn();
  };


  return (
    <div className={`message-row ${mine ? "mine" : "theirs"}`}>
      <div className={`bubble ${message.deletedAt ? "deleted" : ""}`}>
        {message.deletedAt ? (
          <span>⊘ This message was deleted</span>
        ) : (
          <>
            {message.replyTo && (
              <div className="quote">
                <b>Reply</b>
                <span>{quoted ? preview(quoted) : "Earlier message"}</span>
              </div>
            )}
            {message.image && (
              <a href={message.image} target="_blank" rel="noreferrer">
                <img
                  className="message-image"
                  src={message.image}
                  alt="Shared photo"
                  loading="lazy"
                />
              </a>
            )}
            {message.content && (
              <div className="message-text">{message.content}</div>
            )}
          </>
        )}
        <div className="message-meta">
          {message.editedAt && !message.deletedAt && <span>edited</span>}
          <span>{timeLabel(message.createdAt)}</span>
          {mine && !message.deletedAt && (
            <span
              title={
                message.seen || message.seenAt
                  ? "Read"
                  : message.deliveredAt
                    ? "Delivered"
                    : "Sent"
              }
              className={message.seen || message.seenAt ? "read-receipt" : ""}
            >
              <Icon
                name={
                  message.seen || message.seenAt || message.deliveredAt
                    ? "double"
                    : "check"
                }
                size={16}
              />
            </span>
          )}
        </div>
        {!message.deletedAt && message.reactions?.length > 0 && (
          <div className="reactions">
            {Object.entries(
              message.reactions.reduce(
                (acc, r) => ({ ...acc, [r.emoji]: (acc[r.emoji] || 0) + 1 }),
                {},
              ),
            ).map(([emoji, n]) => (
              <span key={emoji}>
                {emoji} {n > 1 ? n : ""}
              </span>
            ))}
          </div>
        )}
      </div>
      {!message.deletedAt && (
        <div className="message-actions" ref={ref}>
          <button
            className="icon-button action-trigger"
            title="Message actions"
            aria-label="Message actions"
            aria-expanded={menu}
            onClick={() => setMenu((v) => !v)}
          >
            <Icon name="more" size={18} />
          </button>
          {menu && (
            <div className="message-menu">
              <button onClick={() => run(onReply)}>Reply</button>
              {mine && (
                <>
                  <button onClick={() => run(onEdit)}>Edit message</button>
                  <button className="danger-text" onClick={() => run(onDelete)}>
                    Delete for everyone
                  </button>
                </>
              )}
              <div className="reaction-picker">
                {emojis.slice(0, 6).map((e) => (
                  <button
                    key={e}
                    aria-label={`React ${e}`}
                    onClick={() => run(() => onReact(e))}
                  >
                    {e}
                  </button>
                ))}
              </div>
              <button onClick={() => run(() => onReact(null))}>
                Remove my reaction
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}


export default function RightSidebar() {
  const { user, online, lastSeen, socket, connected } = useAuth();
  const chat = useChat();
  const {
    selected,
    active,
    select,
    messages,
    typing,
    loading,
    error,
    hasMore,
    older,
    reload,
    send,
    mutate,
  } = chat;
  const [draft, setDraft] = useState(""),
    [file, setFile] = useState(null),
    [reply, setReply] = useState(null),
    [editing, setEditing] = useState(null),
    [sending, setSending] = useState(false),
    [sendError, setSendError] = useState(""),
    [emojiOpen, setEmojiOpen] = useState(false),
    [searchOpen, setSearchOpen] = useState(false),
    [query, setQuery] = useState(""),
    [results, setResults] = useState([]),
    [searchState, setSearchState] = useState("");
  const list = useRef(null),
    input = useRef(null),
    fileInput = useRef(null),
    retry = useRef(null),
    typingTimer = useRef(),
    lastTyping = useRef(0),
    scrollRestore = useRef(null),
    lastCount = useRef(0),
    nearBottom = useRef(true),
    mounted = useRef(true);
  const stopTyping = () => {
    clearTimeout(typingTimer.current);
    if (lastTyping.current && socket?.connected)
      socket.emit("typing:stop", { receiverId: active });
    lastTyping.current = 0;
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(typingTimer.current);
      if (lastTyping.current && socket?.connected)
        socket.emit("typing:stop", { receiverId: active });
      lastTyping.current = 0;
    };
  }, [active, socket]);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    if (scrollRestore.current !== null) {
      el.scrollTop = el.scrollHeight - scrollRestore.current;
      scrollRestore.current = null;
    } else if (nearBottom.current || !lastCount.current) {
      el.scrollTop = el.scrollHeight;
    }
    lastCount.current = messages.length;
  }, [messages]);
  useEffect(() => {
    if (!searchOpen || !query.trim()) {
      setResults([]);
      setSearchState("");
      return;
    }
    const c = new AbortController();
    setResults([]);
    setSearchState("Searching…");
    const timer = setTimeout(async () => {
      try {
        const r = await api.request(
          `/messages/search/${active}?q=${encodeURIComponent(query.trim())}`,
          { signal: c.signal },
        );
        if (!c.signal.aborted) {
          setResults(r.data);
          setSearchState(r.data.length ? "" : "No matching messages.");
        }
      } catch (e) {
        if (!c.signal.aborted) setSearchState(e.message);
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [searchOpen, query, active]);
  const changeDraft = (value) => {
    setDraft(value);
    retry.current = null;
    setSendError("");
    if (!editing && socket?.connected) {
      if (!value.trim()) {
        stopTyping();
        return;
      }
      const now = Date.now();
      if (now - lastTyping.current > 2000) {
        socket.emit("typing:start", { receiverId: active });
        lastTyping.current = now;
      }
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(stopTyping, 2400);
    }
  };
  const chooseFile = (e) => {
    try {
      const f = e.target.files?.[0];
      if (!f) return;
      validateImage(f);
      setFile(f);
      retry.current = null;
      setSendError("");
    } catch (err) {
      toast.error(err.message);
    } finally {
      e.target.value = "";
    }
  };
  const reset = () => {
    setDraft("");
    setFile(null);
    setReply(null);
    setEditing(null);
    setSendError("");
    retry.current = null;
    setEmojiOpen(false);
  };
  const submit = async (e) => {
    e.preventDefault();
    if (sending || (!draft.trim() && !file)) return;
    if (editing && !draft.trim()) return;
    setSending(true);
    setSendError("");
    stopTyping();
    try {
      if (editing) {
        if (!(await mutate(editing, "PATCH", { content: draft.trim() })))
          return;
      } else {
        const payload = retry.current || {
          content: draft.trim(),
          file,
          replyTo: reply?._id,
          clientMessageId: newMessageId(),
        };
        retry.current = payload;
        nearBottom.current = true;
        await send(active, payload);
      }
      if (mounted.current) reset();
    } catch (err) {
      if (mounted.current)
        setSendError(
          err.message + " Your draft is preserved; press Send to retry.",
        );
    } finally {
      if (mounted.current) setSending(false);
    }
  };
  const own = (m) => idOf(m.senderId) === idOf(user);
  const replyTo = (m) => {
    if (sending) return;
    setEditing(null);
    setReply(m);
    retry.current = null;
    setSendError("");
    input.current?.focus();
  };
  const edit = (m) => {
    if (sending) return;
    reset();
    setEditing(m);
    setDraft(m.content || "");
    input.current?.focus();
  };
  const remove = (m) => {
    if (window.confirm("Delete this message for everyone?"))
      mutate(m, "DELETE");
  };
  const react = (m, emoji) => mutate(m, "PATCH", { emoji }, "/reaction");
  const presence = online.includes(active)
    ? "Online"
    : lastSeen[active] || selected.lastSeen
      ? "Last seen " +
        dayLabel(lastSeen[active] || selected.lastSeen) +
        " at " +
        timeLabel(lastSeen[active] || selected.lastSeen)
      : "Offline";

      
  return (
    <section className="conversation">
      <header className="conversation-header">
        <button
          className="icon-button mobile-back"
          aria-label="Back to chats"
          onClick={() => select(null)}
        >
          <Icon name="back" />
        </button>
        <Avatar user={selected} online={online.includes(active)} />
        <div className="peer-details">
          <h2>{nameOf(selected)}</h2>
          <p className={typing[active] ? "typing" : ""}>
            {typing[active] ? "typing…" : presence}
          </p>
        </div>
        <button
          className="icon-button"
          aria-label="Search messages"
          title="Search messages"
          onClick={() => setSearchOpen((v) => !v)}
        >
          <Icon name="search" />
        </button>
        <button
          className="icon-button desktop-close"
          aria-label="Close conversation"
          onClick={() => select(null)}
        >
          <Icon name="close" />
        </button>
      </header>
      {!connected && (
        <div className="connection-banner">
          Live updates disconnected. You can still send messages if the server
          is reachable.
        </div>
      )}
      {searchOpen && (
        <div className="message-search">
          <div className="search-field">
            <Icon name="search" />
            <input
              autoFocus
              value={query}
              maxLength={100}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search this conversation"
              aria-label="Search this conversation"
            />
            <button
              className="icon-button"
              aria-label="Close search"
              onClick={() => setSearchOpen(false)}
            >
              <Icon name="close" />
            </button>
          </div>
          {searchState && <p>{searchState}</p>}
          {results.map((m) => (
            <div key={m._id} className="search-result">
              <small>
                {dayLabel(m.createdAt)} · {timeLabel(m.createdAt)}
              </small>
              <p>{m.content}</p>
            </div>
          ))}
        </div>
      )}
      <div
        className="messages"
        ref={list}
        onScroll={() => {
          const el = list.current;
          nearBottom.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 140;
        }}
        role="log"
        aria-label="Conversation messages"
        aria-live="polite"
      >
        <div className="conversation-note">
          <Icon name="lock" size={15} /> Private conversation · Sign in required
        </div>
        {hasMore && (
          <button
            className="load-older"
            disabled={loading}
            onClick={async () => {
              const el = list.current;
              scrollRestore.current = el.scrollHeight - el.scrollTop;
              await older();
            }}
          >
            {loading ? "Loading…" : "Load earlier messages"}
          </button>
        )}
        {error && (
          <div className="inline-error">
            {error} <button onClick={reload}>Retry</button>
          </div>
        )}
        {!messages.length && !error && (
          <div className="empty-messages">
            <Avatar user={selected} size="large" />
            <h3>
              {loading
                ? "Loading conversation…"
                : `Say hello to ${nameOf(selected)}`}
            </h3>
            <p>{loading ? "" : "Send a message to start your conversation."}</p>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={m._id}>
            {(!i ||
              dayLabel(m.createdAt) !==
                dayLabel(messages[i - 1].createdAt)) && (
              <div className="date-divider">
                <span>{dayLabel(m.createdAt)}</span>
              </div>
            )}
            <Message
              message={m}
              mine={own(m)}
              quoted={messages.find((x) => idOf(x) === idOf(m.replyTo))}
              onReply={() => replyTo(m)}
              onEdit={() => edit(m)}
              onDelete={() => remove(m)}
              onReact={(emoji) => react(m, emoji)}
            />
          </div>
        ))}
      </div>
      <div className="composer-area">
        {sendError && (
          <p className="inline-error" role="alert">
            {sendError}
          </p>
        )}
        {(reply || editing || file) && (
          <div className="draft-preview">
            {file && <ImagePreview file={file} />}
            <div>
              <b>
                {editing
                  ? "Editing message"
                  : reply
                    ? "Replying to message"
                    : "Image attachment"}
              </b>
              <span>
                {editing || reply ? preview(editing || reply) : file?.name}
              </span>
              {file && reply && <span>{file.name}</span>}
            </div>
            <button
              disabled={sending}
              className="icon-button"
              aria-label="Cancel edit, reply or attachment"
              onClick={() => {
                if (editing) reset();
                else {
                  setFile(null);
                  setReply(null);
                  retry.current = null;
                }
              }}
            >
              <Icon name="close" />
            </button>
          </div>
        )}
        {emojiOpen && (
          <div className="emoji-picker">
            {emojis.map((e) => (
              <button
                key={e}
                aria-label={`Insert ${e}`}
                disabled={sending}
                onClick={() => {
                  changeDraft(draft + e);
                  input.current?.focus();
                }}
              >
                {e}
              </button>
            ))}
          </div>
        )}
        <form className="composer" onSubmit={submit}>
          <button
            type="button"
            className="icon-button"
            aria-label="Emoji picker"
            aria-expanded={emojiOpen}
            disabled={sending}
            onClick={() => setEmojiOpen((v) => !v)}
          >
            <Icon name="smile" size={23} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Attach image"
            disabled={sending || !!editing}
            onClick={() => fileInput.current?.click()}
          >
            <Icon name="attach" size={23} />
          </button>
          <input
            ref={fileInput}
            type="file"
            accept={imageTypes}
            hidden
            onChange={chooseFile}
          />
          <textarea
            ref={input}
            aria-label="Message"
            rows={1}
            maxLength={4000}
            disabled={sending}
            placeholder={editing ? "Edit message" : "Type a message"}
            value={draft}
            onChange={(e) => changeDraft(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                e.currentTarget.form.requestSubmit();
              }
            }}
          />
          <button
            className="send-button"
            aria-label={editing ? "Save edited message" : "Send message"}
            title={editing ? "Save edit" : "Send message"}
            disabled={sending || (!draft.trim() && !file)}
          >
            {sending ? (
              <span className="spinner" />
            ) : (
              <Icon name={editing ? "check" : "send"} size={20} />
            )}
          </button>
        </form>
        <div className="composer-caption">
          Enter to send · Shift + Enter for a new line
        </div>
      </div>
    </section>
  );
}

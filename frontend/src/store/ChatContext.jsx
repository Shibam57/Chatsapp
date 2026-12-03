import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
} from "react";
import toast from "react-hot-toast";
import { useAuth } from "./AuthContext";
import { api } from "../services/api";
import {
  idOf,
  peerOf,
  mergeMessages,
  receipt,
  compareMessages,
} from "../utils/chat";
const ChatContext = createContext(null);
export const useChat = () => useContext(ChatContext);
export function ChatProvider({ children }) {
  const { user, socket, connected } = useAuth();
  const me = idOf(user);
  const [selected, setSelected] = useState(null),
    [chats, setChats] = useState([]),
    [unread, setUnread] = useState({}),
    [last, setLast] = useState({}),
    [sidebarError, setSidebarError] = useState("");
  const [byPeer, setByPeer] = useState({}),
    [pages, setPages] = useState({}),
    [loading, setLoading] = useState({}),
    [errors, setErrors] = useState({}),
    [typing, setTyping] = useState({}),
    [readRevision, setReadRevision] = useState(0);
  const active = idOf(selected),
    activeRef = useRef(""),
    seq = useRef(0),
    timers = useRef({}),
    reloadTimer = useRef(),
    readTimer = useRef(),
    readInFlight = useRef(new Set()),
    readDone = useRef({}),
    historyBusy = useRef(new Set()),
    mounted = useRef(true),
    deliveryQueue = useRef(new Map());
  const upsert = useCallback(
    (messages) => {
      setByPeer((prev) => {
        const groups = {};
        for (const m of messages) {
          if (!m?._id || ![idOf(m.senderId), idOf(m.receiverId)].includes(me))
            continue;
          const p = peerOf(m, me);
          (groups[p] ??= []).push(m);
        }
        const next = { ...prev };
        for (const p in groups)
          next[p] = mergeMessages(prev[p] || [], groups[p]);
        return next;
      });
    },
    [me],
  );
  const reloadSidebar = useCallback(async () => {
    const n = ++seq.current;
    try {
      const { data } = await api.request(
        "/messages/users-with-messages?limit=100",
      );
      if (!mounted.current || n !== seq.current) return;
      setChats(data.filteredUsers || []);
      setUnread(data.unseenMessages || {});
      setLast(data.lastMessages || {});
      setSidebarError("");
    } catch (e) {
      if (mounted.current && n === seq.current) setSidebarError(e.message);
    }
  }, []);
  const scheduleReload = useCallback(() => {
    clearTimeout(reloadTimer.current);
    reloadTimer.current = setTimeout(reloadSidebar, 300);
  }, [reloadSidebar]);
  const queueDelivery = useCallback(
    (messages) => {
      for (const m of messages) {
        if (
          idOf(m.receiverId) === me &&
          !m.deliveredAt &&
          !m.seen &&
          !m.deletedAt &&
          !deliveryQueue.current.has(m._id)
        )
          deliveryQueue.current.set(m._id, 0);
      }
    },
    [me],
  );
  const loadHistory = useCallback(
    async (peer, before) => {
      if (!peer) return;
      const key = peer + ":" + (before || "latest");
      if (historyBusy.current.has(key)) return;
      historyBusy.current.add(key);
      setLoading((p) => ({ ...p, [peer]: true }));
      setErrors((p) => ({ ...p, [peer]: "" }));
      try {
        const result = await api.request(
          `/messages/${peer}?limit=50${before ? "&before=" + encodeURIComponent(before) : ""}`,
        );
        if (!mounted.current) return;
        upsert(result.data);
        queueDelivery(result.data);
        setPages((p) => {
          const old = p[peer];
          return {
            ...p,
            [peer]:
              !before && old?.loadedOlder
                ? old
                : { ...result.pagination, loadedOlder: !!before },
          };
        });
      } catch (e) {
        if (mounted.current) setErrors((p) => ({ ...p, [peer]: e.message }));
      } finally {
        historyBusy.current.delete(key);
        if (mounted.current) setLoading((p) => ({ ...p, [peer]: false }));
      }
    },
    [upsert, queueDelivery],
  );
  const select = useCallback((peer) => {
    activeRef.current = idOf(peer);
    setSelected(peer);
  }, []);
  useEffect(() => {
    mounted.current = true;
    reloadSidebar();
    return () => {
      mounted.current = false;
      seq.current++;
      clearTimeout(reloadTimer.current);
      clearTimeout(readTimer.current);
      Object.values(timers.current).forEach(clearTimeout);
    };
  }, [reloadSidebar]);
  useEffect(() => {
    activeRef.current = active;
    if (active) loadHistory(active);
  }, [active, loadHistory]);
  useEffect(() => {
    if (!socket) return;
    const onMessage = (m) => {
      upsert([m]);
      queueDelivery([m]);
      scheduleReload();
    };
    const onUpdate = (m) => {
      upsert([m]);
      scheduleReload();
    };
    const onDelivered = ({ messageId, deliveredAt }) => {
      deliveryQueue.current.delete(messageId);
      setByPeer((prev) =>
        Object.fromEntries(
          Object.entries(prev).map(([p, ms]) => [
            p,
            receipt(ms, [messageId], { deliveredAt }),
          ]),
        ),
      );
    };
    const onSeen = ({ messageIds, seenAt }) => {
      messageIds.forEach((id) => deliveryQueue.current.delete(id));
      setByPeer((prev) =>
        Object.fromEntries(
          Object.entries(prev).map(([p, ms]) => [
            p,
            receipt(ms, messageIds, {
              seen: true,
              seenAt,
              deliveredAt: seenAt,
            }),
          ]),
        ),
      );
      scheduleReload();
    };
    const onTyping = ({ senderId }) => {
      clearTimeout(timers.current[senderId]);
      setTyping((p) => ({ ...p, [senderId]: true }));
      timers.current[senderId] = setTimeout(
        () => setTyping((p) => ({ ...p, [senderId]: false })),
        3500,
      );
    };
    const offTyping = ({ senderId }) => {
      clearTimeout(timers.current[senderId]);
      setTyping((p) => ({ ...p, [senderId]: false }));
    };
    const events = {
      newMessage: onMessage,
      "message:updated": onUpdate,
      "message:deleted": onUpdate,
      "message:delivered": onDelivered,
      "messages:seen": onSeen,
      "typing:start": onTyping,
      "typing:stop": offTyping,
    };
    Object.entries(events).forEach(([e, f]) => socket.on(e, f));
    return () => Object.entries(events).forEach(([e, f]) => socket.off(e, f));
  }, [socket, upsert, queueDelivery, scheduleReload]);
  useEffect(() => {
    if (!connected || !socket) return;
    reloadSidebar();
    if (activeRef.current) loadHistory(activeRef.current);
    let busy = false,
      disposed = false;
    const timer = setInterval(() => {
      if (busy || disposed || !socket.connected) return;
      const entry = deliveryQueue.current.entries().next().value;
      if (!entry) return;
      const [messageId, tries] = entry;
      deliveryQueue.current.delete(messageId);
      busy = true;
      socket
        .timeout(4000)
        .emit("message:delivered", { messageId }, (err, res) => {
          busy = false;
          if (!disposed && (err || !res?.success) && tries < 2)
            deliveryQueue.current.set(messageId, tries + 1);
        });
    }, 300);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [connected, socket, reloadSidebar, loadHistory]);
  const messages = byPeer[active] || [];
  const through = messages.at(-1)?._id;
  const needsRead = messages.some(
    (m) => idOf(m.receiverId) === me && !m.seen && !m.deletedAt,
  );
  const markRead = useCallback(
    async (peer, anchor) => {
      if (
        !peer ||
        !anchor ||
        document.hidden ||
        activeRef.current !== peer ||
        readDone.current[peer] === anchor ||
        readInFlight.current.has(peer)
      )
        return;
      readInFlight.current.add(peer);
      try {
        let more = true;
        while (
          more &&
          mounted.current &&
          !document.hidden &&
          activeRef.current === peer
        ) {
          const r = await api.request(`/messages/mark-as-seen/${peer}`, {
            method: "PUT",
            body: { through: anchor },
          });
          more = r.data.hasMore;
        }
        if (!more && mounted.current) {
          readDone.current[peer] = anchor;
          setByPeer((prev) => {
            const ms = prev[peer] || [],
              boundary = ms.find((m) => m._id === anchor);
            if (!boundary) return prev;
            return {
              ...prev,
              [peer]: ms.map((m) =>
                idOf(m.receiverId) === me &&
                compareMessages(m, boundary) <= 0 &&
                !m.deletedAt
                  ? { ...m, seen: true }
                  : m,
              ),
            };
          });
          scheduleReload();
          setReadRevision((v) => v + 1);
        }
      } catch {
        /* retry on visibility/reconnect/new message */
      } finally {
        readInFlight.current.delete(peer);
      }
    },
    [scheduleReload, me],
  );
  useEffect(() => {
    if (!active || !through || !needsRead) return;
    const read = () => {
      clearTimeout(readTimer.current);
      readTimer.current = setTimeout(() => markRead(active, through), 250);
    };
    read();
    document.addEventListener("visibilitychange", read);
    window.addEventListener("focus", read);
    return () => {
      clearTimeout(readTimer.current);
      document.removeEventListener("visibilitychange", read);
      window.removeEventListener("focus", read);
    };
  }, [active, through, needsRead, connected, markRead, readRevision]);
  const send = async (peer, { content, file, replyTo, clientMessageId }) => {
    let body = { content, clientMessageId, ...(replyTo ? { replyTo } : {}) };
    if (file) {
      const form = new FormData();
      Object.entries(body).forEach(([k, v]) => form.append(k, v));
      form.append("image", file);
      body = form;
    }
    const result = await api.request(`/messages/send/${peer}`, {
      method: "POST",
      body,
      timeout: 60000,
    });
    upsert([result.data]);
    scheduleReload();
    return result.data;
  };
  const mutate = async (message, method, body, suffix = "") => {
    try {
      const r = await api.request(`/messages/${idOf(message)}${suffix}`, {
        method,
        body,
      });
      upsert([r.data]);
      scheduleReload();
      return true;
    } catch (e) {
      toast.error(e.message);
      return false;
    }
  };
  const older = () => {
    if (pages[active]?.hasMore && !loading[active])
      return loadHistory(active, pages[active].nextCursor);
  };
  return (
    <ChatContext.Provider
      value={{
        selected,
        select,
        active,
        chats,
        unread,
        last,
        sidebarError,
        reloadSidebar,
        messages,
        loading: !!loading[active],
        error: errors[active],
        hasMore: pages[active]?.hasMore,
        older,
        reload: () => loadHistory(active),
        typing,
        send,
        mutate,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
}

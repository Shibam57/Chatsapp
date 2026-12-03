import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
} from "react";
import { io } from "socket.io-client";
import { api, backendOrigin } from "../services/api";
const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null),
    [status, setStatus] = useState("loading"),
    [error, setError] = useState("");
  const [socket, setSocket] = useState(null),
    [connected, setConnected] = useState(false),
    [online, setOnline] = useState([]),
    [lastSeen, setLastSeen] = useState({});
  const version = useRef(0);
  const clear = useCallback(() => {
    version.current++;
    api.invalidate();
    setUser(null);
    setStatus("guest");
    setOnline([]);
    setLastSeen({});
    setConnected(false);
  }, []);
  const restore = useCallback(async () => {
    const v = ++version.current;
    setStatus("loading");
    setError("");
    try {
      const r = await api.request("/users/profile");
      if (v === version.current) {
        setUser(r.data);
        setStatus("ready");
      }
    } catch (e) {
      if (v !== version.current) return;
      if (e.status === 401) clear();
      else {
        setError(e.message);
        setStatus("error");
      }
    }
  }, [clear]);
  useEffect(() => {
    const off = api.onExpired(clear);
    restore();
    return () => {
      version.current++;
      off();
    };
  }, [clear, restore]);
  const login = async (credentials) => {
    const r = await api.sessionRequest("/users/login", {
      method: "POST",
      body: credentials,
    });
    version.current++;
    setUser(r.data.user);
    setStatus("ready");
  };
  const signup = async (form, credentials) => {
    await api.request("/users/register", {
      method: "POST",
      body: form,
      public: true,
      timeout: 60000,
    });
    try {
      await login(credentials);
    } catch (e) {
      throw Error(
        "Account created. Switch to Sign in to continue. " + e.message,
      );
    }
  };
  const logout = async () => {
    await api.sessionRequest("/users/logout", { method: "POST" });
    clear();
  };
  const uid = user?._id;
  useEffect(() => {
    if (!uid) return;
    const client = io(backendOrigin || window.location.origin, {
      autoConnect: false,
      withCredentials: true,
      reconnection: true,
      reconnectionAttempts: 8,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });
    let disposed = false,
      recovering = false,
      attempts = 0,
      retryTimer;
    const recover = async () => {
      if (disposed || recovering || attempts >= 3) return;
      recovering = true;
      attempts++;
      try {
        await api.refresh();
        if (!disposed) client.connect();
      } catch (e) {
        if (!disposed && e.status !== 401 && attempts < 3)
          retryTimer = setTimeout(recover, attempts * 2000);
      } finally {
        recovering = false;
      }
    };
    const onConnect = () => {
      attempts = 0;
      setConnected(true);
    };
    const onDisconnect = (reason) => {
      setConnected(false);
      setOnline([]);
      if (reason === "io server disconnect") recover();
    };
    const onError = (e) => {
      setConnected(false);
      if (e.message === "Unauthorized") recover();
    };
    client.on("connect", onConnect);
    client.on("disconnect", onDisconnect);
    client.on("connect_error", onError);
    client.on("auth:expired", () => {
      setConnected(false);
      recover();
    });
    client.on("getOnlineUsers", (ids) => setOnline(ids));
    client.on("presence:lastSeen", ({ userId, lastSeen }) =>
      setLastSeen((prev) => ({ ...prev, [userId]: lastSeen })),
    );
    const onOnline = () => {
      attempts = 0;
      if (!client.connected) client.connect();
    };
    window.addEventListener("online", onOnline);
    setSocket(client);
    client.connect();
    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      window.removeEventListener("online", onOnline);
      client.removeAllListeners();
      client.disconnect();
      setSocket(null);
      setConnected(false);
      setOnline([]);
    };
  }, [uid]);
  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        status,
        error,
        restore,
        login,
        signup,
        logout,
        clear,
        socket,
        connected,
        online,
        lastSeen,
        reconnect: () => socket?.connect(),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

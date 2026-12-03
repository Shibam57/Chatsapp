import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./store/AuthContext";
import { ChatProvider } from "./store/ChatContext";
import AuthPage from "./pages/AuthPage";
import Home from "./pages/Home";
import Icon from "./components/Icon";
export default function App() {
  const { status, user, error, restore } = useAuth();
  const [theme, setTheme] = useState(() => {
    try {
      return (
        localStorage.getItem("chatverse-theme") ||
        (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
      );
    } catch {
      return "light";
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("chatverse-theme", theme);
      localStorage.removeItem("token");
    } catch {
      /* storage disabled */
    }
  }, [theme]);
  if (status === "loading" || status === "error")
    return (
      <main className="loading-screen">
        <span className="brand-logo">
          <Icon name="chat" size={28} />
        </span>
        <h2>{status === "error" ? "Unable to connect" : "ChatVerse"}</h2>
        <p>{status === "error" ? error : "Restoring your session…"}</p>
        {status === "error" ? (
          <button className="primary-button" onClick={restore}>
            Try again
          </button>
        ) : (
          <span className="spinner" />
        )}
      </main>
    );
  const home = user ? (
    <ChatProvider key={user._id}>
      <Home
        theme={theme}
        toggleTheme={() => setTheme((v) => (v === "dark" ? "light" : "dark"))}
      />
    </ChatProvider>
  ) : (
    <Navigate to="/auth" replace />
  );
  return (
    <Routes>
      <Route
        path="/auth"
        element={user ? <Navigate to="/" replace /> : <AuthPage />}
      />
      <Route path="/" element={home} />
      <Route path="/home" element={<Navigate to="/" replace />} />
      <Route path="/profile" element={<Navigate to="/" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

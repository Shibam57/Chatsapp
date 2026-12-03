import { useState } from "react";
import { useAuth } from "../store/AuthContext";
import { validateImage, validatePassword, imageTypes } from "../utils/chat";
import Icon from "../components/Icon";
export default function AuthPage() {
  const { login, signup } = useAuth();
  const [register, setRegister] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [show, setShow] = useState(false),
    [avatar, setAvatar] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    try {
      const password = String(form.get("password"));
      if (register) {
        validatePassword(password);
        if (password !== form.get("confirm"))
          throw Error("Passwords do not match.");
        form.delete("confirm");
        form.delete("avatar");
        if (avatar) form.append("avatar", avatar);
        await signup(form, { email: form.get("email"), password });
      } else {
        const value = String(form.get("identity")).trim();
        await login({
          ...(value.includes("@") ? { email: value } : { username: value }),
          password,
        });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="auth-page">
      <div className="auth-art">
        <div className="auth-brand">
          <span className="brand-logo">
            <Icon name="chat" size={27} />
          </span>
          ChatVerse
        </div>
        <div className="auth-art-content">
          <span className="eyebrow">YOUR WORLD, ONE CHAT AT A TIME</span>
          <h1>Good conversations start here.</h1>
          <p>
            Stay close to the people who matter. Share moments, send messages,
            and make connections in real time.
          </p>
          <div className="demo-chat">
            <div className="demo-bubble">Hey! How's your day going? 👋</div>
            <div className="demo-bubble outgoing">
              Great! Let's catch up later. <span>✓✓</span>
            </div>
            <div className="demo-bubble">Absolutely 💚</div>
          </div>
        </div>
        <div className="auth-art-footer">
          Real-time messages · Personal conversations
        </div>
      </div>
      <div className="auth-main">
        <div className="auth-card">
          <div className="mobile-brand">
            <span className="brand-logo">
              <Icon name="chat" />
            </span>
            ChatVerse
          </div>
          <div className="eyebrow">
            {register ? "GET STARTED" : "WELCOME BACK"}
          </div>
          <h2>{register ? "Create your account" : "Sign in to ChatVerse"}</h2>
          <p>
            {register
              ? "Join your friends and start a conversation."
              : "Enter your details to continue to your chats."}
          </p>
          <form key={String(register)} onSubmit={submit} className="form-stack">
            {register ? (
              <>
                <label>
                  Full name
                  <input
                    name="fullname"
                    autoComplete="name"
                    required
                    minLength={3}
                    maxLength={80}
                    placeholder="Your full name"
                  />
                </label>
                <label>
                  Username
                  <input
                    name="username"
                    autoComplete="username"
                    required
                    pattern="[A-Za-z0-9_.]{3,30}"
                    title="3–30 letters, numbers, dots or underscores"
                    placeholder="your_username"
                  />
                </label>
                <label>
                  Email address
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                    placeholder="you@example.com"
                  />
                </label>
              </>
            ) : (
              <label>
                Email or username
                <input
                  name="identity"
                  required
                  autoComplete="username"
                  placeholder="Email or username"
                />
              </label>
            )}
            <label>
              Password
              <div className="password-field">
                <input
                  name="password"
                  type={show ? "text" : "password"}
                  autoComplete={register ? "new-password" : "current-password"}
                  required
                  minLength={register ? 8 : 1}
                  placeholder={
                    register ? "At least 8 characters" : "Your password"
                  }
                />
                <button type="button" onClick={() => setShow((v) => !v)}>
                  {show ? "Hide" : "Show"}
                </button>
              </div>
            </label>
            {register && (
              <>
                <label>
                  Confirm password
                  <input
                    name="confirm"
                    type={show ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Repeat your password"
                  />
                </label>
                <label>
                  Profile photo <small>(optional)</small>
                  <input
                    type="file"
                    accept={imageTypes}
                    onChange={(e) => {
                      try {
                        const f = e.target.files?.[0];
                        validateImage(f);
                        setAvatar(f || null);
                        setError("");
                      } catch (err) {
                        e.target.value = "";
                        setAvatar(null);
                        setError(err.message);
                      }
                    }}
                  />
                </label>
              </>
            )}
            {error && (
              <div role="alert" className="inline-error">
                {error}
              </div>
            )}
            <button className="primary-button" disabled={busy}>
              {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
            </button>
          </form>
          <p className="auth-switch">
            {register ? "Already have an account?" : "New to ChatVerse?"}{" "}
            <button
              disabled={busy}
              onClick={() => {
                setRegister((v) => !v);
                setError("");
                setAvatar(null);
                setShow(false);
              }}
            >
              {register ? "Sign in" : "Create an account"}
            </button>
          </p>
        </div>
      </div>
    </main>
  );
}

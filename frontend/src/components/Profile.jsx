import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { useAuth } from "../store/AuthContext";
import { api } from "../services/api";
import { validateImage, validatePassword, imageTypes } from "../utils/chat";
import Avatar from "./Avatar";
import Icon from "./Icon";
export default function Profile({ close }) {
  const { user, setUser, logout, clear } = useAuth();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const dialog = useRef(null);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  const run = async (fn) => {
    setError("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const save = (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    run(async () => {
      const r = await api.request("/users/profile", { method: "PATCH", body });
      setUser(r.data);
      toast.success("Profile saved");
    });
  };
  const avatar = (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    run(async () => {
      validateImage(f);
      const body = new FormData();
      body.append("avatar", f);
      const r = await api.request("/users/avatar", {
        method: "PUT",
        body,
        timeout: 60000,
      });
      setUser(r.data);
      toast.success("Profile photo updated");
    });
  };
  const password = (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    run(async () => {
      validatePassword(body.newPassword);
      if (body.newPassword !== body.confirmNewPassword)
        throw Error("Passwords do not match.");
      await api.request("/users/change-password", { method: "PUT", body });
      clear();
      toast.success("Password changed. Sign in again.");
    });
  };
  return (
    <dialog
      ref={dialog}
      className="profile-dialog"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <div>
          <span className="eyebrow">YOUR ACCOUNT</span>
          <h2>Profile & settings</h2>
        </div>
        <button
          className="icon-button"
          aria-label="Close profile"
          disabled={busy}
          onClick={close}
        >
          <Icon name="close" />
        </button>
      </header>
      <div className="profile-body">
        <div className="profile-avatar">
          <Avatar user={user} size="large" />
          <label className="secondary-button upload-label">
            Change photo
            <input
              type="file"
              accept={imageTypes}
              disabled={busy}
              onChange={avatar}
              hidden
            />
          </label>
        </div>
        <form className="form-stack" onSubmit={save}>
          <label>
            Full name
            <input
              name="fullname"
              defaultValue={user.fullname}
              minLength={3}
              maxLength={80}
              required
            />
          </label>
          <label>
            Username
            <input
              name="username"
              defaultValue={user.username}
              pattern="[A-Za-z0-9_.]{3,30}"
              required
            />
          </label>
          <label>
            Email
            <input value={user.email || ""} readOnly />
          </label>
          <label>
            About
            <textarea
              name="about"
              defaultValue={user.about || ""}
              maxLength={140}
              rows={2}
            />
          </label>
          <button className="primary-button" disabled={busy}>
            Save profile
          </button>
        </form>
        <details className="password-section">
          <summary>Change password</summary>
          <p>Changing your password signs you out of all devices.</p>
          <form className="form-stack" onSubmit={password}>
            <label>
              Current password
              <input
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                required
              />
            </label>
            <label>
              New password
              <input
                name="newPassword"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
              />
            </label>
            <label>
              Confirm new password
              <input
                name="confirmNewPassword"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
              />
            </label>
            <button className="secondary-button" disabled={busy}>
              Update password
            </button>
          </form>
        </details>
        {error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}
        <button
          className="logout-button"
          disabled={busy}
          onClick={() => run(logout)}
        >
          <Icon name="logout" /> Sign out
        </button>
      </div>
    </dialog>
  );
}

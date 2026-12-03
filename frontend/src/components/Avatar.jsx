import { useState } from "react";
import { nameOf } from "../utils/chat";
export default function Avatar({ user, size = "normal", online = false }) {
  const [failed, setFailed] = useState("");
  const name = nameOf(user);
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((v) => v[0]?.toUpperCase())
    .join("");
  return (
    <span className={`avatar avatar-${size}`} aria-hidden="true">
      {user?.avatar && failed !== user.avatar ? (
        <img src={user.avatar} alt="" onError={() => setFailed(user.avatar)} />
      ) : (
        <span>{initials}</span>
      )}
      {online && <i />}
    </span>
  );
}

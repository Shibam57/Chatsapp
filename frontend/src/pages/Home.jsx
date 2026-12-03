import { useState } from "react";
import { useChat } from "../store/ChatContext";
import LeftSidebar from "../components/LeftSidebar";
import RightSidebar from "../components/RightSidebar";
import Profile from "../components/Profile";
import Icon from "../components/Icon";
export default function Home({ theme, toggleTheme }) {
  const { active } = useChat();
  const [profile, setProfile] = useState(false);
  return (
    <main className={`app-shell ${active ? "has-conversation" : ""}`}>
      <LeftSidebar
        theme={theme}
        toggleTheme={toggleTheme}
        openProfile={() => setProfile(true)}
      />
      {active ? (
        <RightSidebar key={active} />
      ) : (
        <section className="welcome-pane">
          <div className="welcome-icon">
            <Icon name="chat" size={65} />
          </div>
          <span className="eyebrow">CHATVERSE MESSENGER</span>
          <h2>Make every conversation count.</h2>
          <p>
            Choose a conversation from your chats or search for a friend to
            start something new.
          </p>
          <button
            className="primary-button"
            onClick={() => document.getElementById("contact-search")?.focus()}
          >
            Start a conversation <Icon name="plus" size={18} />
          </button>
          <div className="welcome-footer">
            <Icon name="lock" size={16} /> Your chats require an authenticated
            account.
          </div>
        </section>
      )}
      {profile && <Profile close={() => setProfile(false)} />}
    </main>
  );
}

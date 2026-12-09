import { BOT_NAME, INVITE_URL, SITE_URL, SUPPORT_URL } from "./config";

export function Topbar() {
  return (
    <header className="topbar">
      <div className="topbar-in">
        <a className="brand" href="/" aria-label="Your servers">
          <img src="/favicon.png" alt="" width={30} height={30} />
          {BOT_NAME}
          <span>dashboard</span>
        </a>
        <nav className="topnav" aria-label="Links">
          <a href={`${SITE_URL}/commands`}>Commands</a>
          <a href={`${SITE_URL}/embeds`}>Embeds</a>
          <a href={`${SITE_URL}/status`}>Status</a>
          <a className="keep" href={SUPPORT_URL}>Support</a>
          <a className="invite" href={INVITE_URL} target="_blank" rel="noreferrer">Invite</a>
        </nav>
      </div>
    </header>
  );
}

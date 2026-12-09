import { BOT_NAME, SITE_URL, SUPPORT_URL } from "./config";

export function Footer() {
  return (
    <footer className="foot">
      <div className="foot-in">
        <p>© {new Date().getFullYear()} {BOT_NAME}. Not affiliated with Discord Inc.</p>
        <nav aria-label="Legal and help">
          <a href={SUPPORT_URL}>Support server</a>
          <a href={`${SITE_URL}/terms`}>Terms</a>
          <a href={`${SITE_URL}/privacy`}>Privacy</a>
        </nav>
      </div>
    </footer>
  );
}

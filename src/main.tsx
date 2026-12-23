import { createRoot } from "react-dom/client";
import { Admin } from "./Admin";
import { Backdrop } from "./Backdrop";
import { BackToTop } from "./BackToTop";
import { Footer } from "./Footer";
import { Home } from "./Home";
import { Server } from "./Server";
import "@fontsource-variable/geist/index.css";
import "./styles.css";
import "./pages.css";

const params = new URLSearchParams(location.search);
const server = params.get("server");
const admin = params.has("admin");

// only the home page has the website's moving background, everything else is plain black
if (server || admin) document.body.classList.add("plain");
if (server) document.body.classList.add("with-side");

createRoot(document.getElementById("root")!).render(
  <>
    {!server && !admin && <Backdrop />}
    <main>{server ? <Server id={server} /> : admin ? <Admin /> : <Home />}</main>
    <Footer />
    <BackToTop />
  </>,
);

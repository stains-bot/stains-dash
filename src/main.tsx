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

createRoot(document.getElementById("root")!).render(
  <>
    <Backdrop strength={server || admin ? 0.7 : 1} />
    <main>{server ? <Server id={server} /> : admin ? <Admin /> : <Home />}</main>
    <Footer />
    <BackToTop />
  </>,
);

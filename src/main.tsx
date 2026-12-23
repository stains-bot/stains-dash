import { createRoot } from "react-dom/client";
import { Admin } from "./Admin";
import { BackToTop } from "./BackToTop";
import { Footer } from "./Footer";
import { Home } from "./Home";
import { Server } from "./Server";
import "@fontsource-variable/geist/index.css";
import "@fontsource/dela-gothic-one/latin.css";
import "@fontsource/dela-gothic-one/latin-ext.css";
import "./styles.css";
import "./pages.css";

const params = new URLSearchParams(location.search);
const server = params.get("server");
const admin = params.has("admin");

createRoot(document.getElementById("root")!).render(
  <>
    <main>{server ? <Server id={server} /> : admin ? <Admin /> : <Home />}</main>
    <Footer />
    <BackToTop />
  </>,
);

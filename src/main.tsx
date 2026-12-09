import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import { createRoot } from "react-dom/client";
import { Footer } from "./Footer";
import { Home } from "./Home";
import { Server } from "./Server";
import "./styles.css";
import "./fill.css";

const server = new URLSearchParams(location.search).get("server");

createRoot(document.getElementById("root")!).render(
  <>
    <main>{server ? <Server id={server} /> : <Home />}</main>
    <Footer />
  </>,
);

import { createRoot } from "react-dom/client";
import { Admin } from "./Admin";
import { BackToTop } from "./BackToTop";
import { Footer } from "./Footer";
import { Home } from "./Home";
import { Server } from "./Server";
import "./styles.css";

const params = new URLSearchParams(location.search);
const server = params.get("server");
const admin = params.has("admin");
// same as the website: the blue glow background on the front page, plain black elsewhere
document.body.classList.toggle("home", !server && !admin);

createRoot(document.getElementById("root")!).render(
  <>
    <main>{server ? <Server id={server} /> : admin ? <Admin /> : <Home />}</main>
    <Footer />
    <BackToTop />
  </>,
);

import { createRoot } from "react-dom/client";
import { Footer } from "./Footer";
import { Home } from "./Home";
import { MorphingScrollNavbar } from "./Navbar";
import { Server } from "./Server";
import "./styles.css";

const server = new URLSearchParams(location.search).get("server");
// same as the website: the blue glow background on the front page, plain black elsewhere
document.body.classList.toggle("home", !server);

createRoot(document.getElementById("root")!).render(
  <>
    <MorphingScrollNavbar />
    <main>{server ? <Server id={server} /> : <Home />}</main>
    <Footer />
  </>,
);

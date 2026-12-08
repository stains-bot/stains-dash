import { createRoot } from "react-dom/client";
import { Home } from "./Home";
import { Server } from "./Server";
import "./styles.css";

const server = new URLSearchParams(location.search).get("server");
createRoot(document.getElementById("root")!).render(server ? <Server id={server} /> : <Home />);

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./styles/tokens.css";
import "./styles.css";
import "./styles/rail.css";
import "./styles/kit.css";
import "./styles/schedule.css";
import "./styles/family.css";
import App from "./App";
import { SessionProvider } from "./session";
import { applyTheme, readTheme } from "./lib/theme";

applyTheme(readTheme());

const root = document.getElementById("root");
if (!root) throw new Error("index.html is missing #root");
createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <App />
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
);

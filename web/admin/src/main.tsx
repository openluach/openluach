import React from "react";
import ReactDOM from "react-dom/client";
import "./styles.css";
import App from "./App";
import { REMOTE, start, watchLinks } from "./lib/remote";

// Avant tout affichage : l'adresse du QR code doit être lue, puis effacée, avant que les pages ne s'en servent.
if (REMOTE) {
  void start();
  watchLinks();
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

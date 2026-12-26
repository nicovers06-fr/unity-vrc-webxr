import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme.css";

// Aucune dépendance au SDK privé de l'espace hébergé : le même point
// d'entrée sert l'espace Muse et le serveur standalone du repo public.
// L'éditeur ne fait pas de requêtes via un cache partagé (appels directs
// via client/src/api.ts), donc pas de QueryClient ici.
const rootEl = document.querySelector<HTMLElement>("[data-generated-space-root]");
if (!rootEl) {
  throw new Error("missing generated space root element");
}

createRoot(rootEl).render(
  <StrictMode>
    <div className="hatch-space-root" data-hatch-space-root>
      <App />
    </div>
  </StrictMode>,
);

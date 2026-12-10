import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles/global.css";
import "./styles/enhancements.css";
import "./styles/clinic-refresh.css";
import "./styles/future.css";
import './styles/conversion.css';
import './styles/everyday.css';
import './styles/seasonal.css';

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

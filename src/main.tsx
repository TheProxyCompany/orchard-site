import { render } from "preact";
import App from "./App";
import "./index.css";

const app = document.getElementById("app")!;
const snapshot = app.querySelector("#prerendered-benchmarks")?.innerHTML;
app.replaceChildren();
render(<App snapshot={snapshot} />, app);

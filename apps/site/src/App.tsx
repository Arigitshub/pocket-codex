import { useEffect, useMemo, useState } from "react";
import {
  APP_DESCRIPTION,
  APP_NAME,
  APP_SEO_KEYWORDS,
  APP_TAGLINE,
  defaultTurnInput,
  type PocketBridgeEvent
} from "@pocket-codex/protocol";

type ThreadSummary = {
  id: string;
  name: string;
  status: string;
};

const sampleConsole = [
  "$ pocket-codex start --host 0.0.0.0",
  "Pocket Codex host is live.",
  "Bridge URL: ws://192.168.1.11:9784/bridge?token=••••",
  "Pairing code: 8F3C9D10",
  "Codex upstream: ws://127.0.0.1:8787"
];

const installSteps = [
  "npm install",
  "npm run dev:host",
  "npm run dev:site",
  "npm run dev:mobile"
];

const features = [
  {
    title: "Official Codex transport, not terminal scraping",
    body: "Pocket Codex wraps the built-in Codex app-server websocket so approvals, turns, and thread updates arrive as first-class JSON-RPC events."
  },
  {
    title: "Windows host, Android-first client",
    body: "Keep Codex logged in on your desktop, pair your phone, and continue steering long-running work without inventing a second account."
  },
  {
    title: "Browser cockpit included",
    body: "The landing site doubles as a live browser controller. Pair against your host bridge and drive thread list, start prompts, and interrupts in one place."
  }
];

const demoThreads: ThreadSummary[] = [
  { id: "thread_local_build", name: "Ship Android bridge MVP", status: "active" },
  { id: "thread_docs", name: "Rewrite README for launch", status: "idle" },
  { id: "thread_landing", name: "Design viral landing page", status: "active" }
];

function App() {
  const [host, setHost] = useState("ws://127.0.0.1:9784/bridge");
  const [token, setToken] = useState("");
  const [socketState, setSocketState] = useState<"idle" | "connecting" | "open" | "closed">("idle");
  const [activity, setActivity] = useState<string[]>([]);
  const [threads, setThreads] = useState<ThreadSummary[]>(demoThreads);
  const [prompt, setPrompt] = useState("Summarize the current repo state and propose the next step.");

  useEffect(() => {
    document.title = `${APP_NAME} | Control Codex from Your Phone`;
  }, []);

  const keywordLabel = useMemo(() => APP_SEO_KEYWORDS.join(" / "), []);

  const connect = () => {
    setSocketState("connecting");
    const url = new URL(host);
    if (token) {
      url.searchParams.set("token", token);
    }
    const ws = new WebSocket(url);

    ws.addEventListener("open", () => {
      setSocketState("open");
      setActivity((prev) => [`Connected to ${url.host}`, ...prev].slice(0, 10));
    });

    ws.addEventListener("message", (event) => {
      try {
        const envelope = JSON.parse(event.data) as PocketBridgeEvent;
        if (envelope.type === "status") {
          setActivity((prev) => [
            `Bridge healthy: codex=${String(envelope.payload.codexConnected)} clients=${envelope.payload.clientCount}`,
            ...prev
          ].slice(0, 10));
        }
        if (envelope.type === "rpc" && "method" in envelope.payload && envelope.payload.method === "thread/started") {
          const params = envelope.payload.params as Record<string, unknown>;
          setThreads((prev) => [
            {
              id: String(params.threadId ?? crypto.randomUUID()),
              name: "New remote thread",
              status: "active"
            },
            ...prev
          ].slice(0, 8));
        }
      } catch {
        setActivity((prev) => [`Received raw payload from bridge`, ...prev].slice(0, 10));
      }
    });

    ws.addEventListener("close", () => {
      setSocketState("closed");
    });
  };

  const sendPrompt = () => {
    const url = new URL(host);
    if (token) {
      url.searchParams.set("token", token);
    }
    const ws = new WebSocket(url);
    ws.addEventListener("open", () => {
      const threadId = threads[0]?.id ?? "thread_local_build";
      ws.send(
        JSON.stringify({
          type: "rpc",
          payload: {
            id: crypto.randomUUID(),
            method: "turn/start",
            params: {
              threadId,
              input: defaultTurnInput(prompt)
            }
          }
        } satisfies PocketBridgeEvent)
      );
      setActivity((prev) => [`Prompt sent to ${threadId}`, ...prev].slice(0, 10));
      ws.close();
    });
  };

  return (
    <main className="page-shell">
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">Windows + Android launch repo</div>
          <h1>Control Codex from your phone without leaving the same machine.</h1>
          <p>{APP_DESCRIPTION}</p>
          <div className="hero-actions">
            <a className="primary-button" href="#bridge-console">
              Open bridge console
            </a>
            <a className="secondary-button" href="#launch-plan">
              View launch plan
            </a>
          </div>
          <p className="keyword-strip">{keywordLabel}</p>
        </div>

        <div className="hero-visual">
          <div className="terminal-card">
            {sampleConsole.map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
          <div className="phone-card">
            <div className="phone-notch" />
            <div className="phone-screen">
              <div className="status-pill">Approval needed</div>
              <h3>Allow network access for `npm install`?</h3>
              <button>Approve once</button>
              <button>Approve for session</button>
              <button className="ghost">Decline</button>
            </div>
          </div>
        </div>
      </section>

      <section className="feature-grid">
        {features.map((feature) => (
          <article className="feature-card" key={feature.title}>
            <h2>{feature.title}</h2>
            <p>{feature.body}</p>
          </article>
        ))}
      </section>

      <section className="bridge-console" id="bridge-console">
        <div className="section-heading">
          <span>Live web cockpit</span>
          <h2>Pair the browser to the host bridge.</h2>
        </div>

        <div className="console-grid">
          <div className="control-card">
            <label>
              Host websocket
              <input value={host} onChange={(event) => setHost(event.target.value)} />
            </label>
            <label>
              Pairing token
              <input value={token} onChange={(event) => setToken(event.target.value)} placeholder="Paste token from the host QR manifest" />
            </label>
            <div className="button-row">
              <button onClick={connect}>Connect</button>
              <button className="secondary" onClick={sendPrompt}>
                Send prompt
              </button>
            </div>
            <div className="socket-state">Socket state: {socketState}</div>
          </div>

          <div className="control-card">
            <label>
              Prompt
              <textarea rows={4} value={prompt} onChange={(event) => setPrompt(event.target.value)} />
            </label>
            <div className="thread-list">
              {threads.map((thread) => (
                <div className="thread-row" key={thread.id}>
                  <strong>{thread.name}</strong>
                  <span>{thread.status}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="control-card">
            <h3>Recent activity</h3>
            <ul className="activity-list">
              {activity.map((entry) => (
                <li key={entry}>{entry}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="launch-plan" id="launch-plan">
        <div className="section-heading">
          <span>Launch path</span>
          <h2>Free deploy, fast demo, real SEO.</h2>
        </div>
        <div className="launch-columns">
          <article className="launch-card">
            <h3>Run locally</h3>
            <ol>
              {installSteps.map((step) => (
                <li key={step}>
                  <code>{step}</code>
                </li>
              ))}
            </ol>
          </article>
          <article className="launch-card">
            <h3>Ship the site</h3>
            <p>Use `npm --workspace @pocket-codex/site run build` then `surge ./apps/site/dist pocket-codex.surge.sh` for a free static launch.</p>
          </article>
          <article className="launch-card">
            <h3>SEO wedge</h3>
            <p>Own the phrases the reference sites are aiming at: remote Codex control, control Codex from phone, Codex Android app, and Codex approval from mobile.</p>
          </article>
        </div>
      </section>
    </main>
  );
}

export default App;

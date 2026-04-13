import os from "node:os";
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import http from "node:http";
import express from "express";
import cors from "cors";
import QRCode from "qrcode";
import { Command } from "commander";
import { WebSocket, WebSocketServer } from "ws";
import {
  APP_DESCRIPTION,
  APP_NAME,
  APP_SEO_KEYWORDS,
  APP_TAGLINE,
  createPairingManifest,
  type BridgeHelloPayload,
  type BridgeStatusPayload,
  type PocketBridgeEvent,
  type PocketRpcNotification,
  type PocketRpcRequest,
  type PocketRpcResponse
} from "@pocket-codex/protocol";

type UpstreamMessage = PocketRpcRequest | PocketRpcResponse | PocketRpcNotification;

type ClientState = {
  id: string;
  socket: WebSocket;
};

type StartOptions = {
  bridgePort: number;
  codexPort: number;
  cwd: string;
  bindHost: string;
  publicHost: string;
};

class PocketCodexBridge {
  private clients = new Map<string, ClientState>();
  private pendingClientRequests = new Map<string | number, string>();
  private qrSvg = "";
  private codexProcess?: ChildProcess;
  private codexSocket?: WebSocket;
  private launchedAt = new Date().toISOString();
  private lastCodexMessageAt?: string;
  private readonly token = randomBytes(24).toString("hex");
  private readonly pairingCode = randomBytes(4).toString("hex").toUpperCase();
  private readonly codexWsUrl: string;
  private readonly publicWsUrl: string;
  private readonly configDir: string;
  private readonly helloPayload: BridgeHelloPayload;
  private readonly statusPayload: BridgeStatusPayload;

  constructor(private readonly options: StartOptions) {
    this.codexWsUrl = `ws://127.0.0.1:${options.codexPort}`;
    this.publicWsUrl = `ws://${options.publicHost}:${options.bridgePort}/bridge?token=${this.token}`;
    this.configDir = path.join(process.cwd(), ".pocket-codex");
    this.helloPayload = {
      appName: APP_NAME,
      brand: APP_TAGLINE,
      version: "0.1.0",
      wsUrl: this.publicWsUrl,
      codexUrl: this.codexWsUrl,
      machineName: os.hostname(),
      cwd: options.cwd,
      pairingCode: this.pairingCode,
      qrText: "",
      seoKeywords: APP_SEO_KEYWORDS
    };
    this.statusPayload = {
      bridgeConnected: false,
      codexConnected: false,
      clientCount: 0,
      launchedAt: this.launchedAt
    };
  }

  async start() {
    await mkdir(this.configDir, { recursive: true });
    await writeFile(
      path.join(this.configDir, "pairing.json"),
      JSON.stringify(createPairingManifest(this.publicWsUrl, this.token, this.codexWsUrl), null, 2),
      "utf8"
    );

    this.qrSvg = await QRCode.toString(
      JSON.stringify(createPairingManifest(this.publicWsUrl, this.token, this.codexWsUrl)),
      { type: "svg", margin: 1, color: { dark: "#0A0A0A", light: "#F5F0E8" } }
    );
    this.helloPayload.qrText = JSON.stringify(
      createPairingManifest(this.publicWsUrl, this.token, this.codexWsUrl)
    );

    this.spawnCodexAppServer();
    this.connectToCodex();
    await this.startHttpServer();
    this.printBootSummary();
  }

  private spawnCodexAppServer() {
    const codexCommand = resolveCodexCommand();
    this.codexProcess = spawn(
      codexCommand,
      ["app-server", "--listen", this.codexWsUrl],
      {
        cwd: this.options.cwd,
        env: process.env,
        stdio: ["ignore", "pipe", "pipe"],
        shell: process.platform === "win32"
      }
    );

    this.codexProcess?.stdout?.on("data", (chunk) => {
      this.broadcast({ type: "toast", payload: { level: "info", title: "Codex app-server", body: chunk.toString().trim() } });
    });
    this.codexProcess?.stderr?.on("data", (chunk) => {
      this.broadcast({ type: "toast", payload: { level: "warning", title: "Codex warning", body: chunk.toString().trim() } });
    });
    this.codexProcess?.on("exit", (code) => {
      this.statusPayload.codexConnected = false;
      this.broadcastStatus();
      this.broadcast({
        type: "toast",
        payload: {
          level: code === 0 ? "info" : "error",
          title: "Codex app-server stopped",
          body: `The upstream Codex process exited with code ${code ?? "unknown"}.`
        }
      });
    });
    this.codexProcess?.on("error", (error) => {
      this.broadcast({
        type: "error",
        payload: { message: `Failed to start Codex app-server: ${error.message}` }
      });
    });
  }

  private connectToCodex() {
    const socket = new WebSocket(this.codexWsUrl);
    this.codexSocket = socket;

    socket.on("open", () => {
      this.statusPayload.codexConnected = true;
      this.broadcastStatus();
      this.sendToCodex({
        id: "initialize-pocket-codex",
        method: "initialize",
        params: {
          clientInfo: {
            name: "pocket-codex-host",
            version: "0.1.0",
            title: APP_NAME
          },
          capabilities: {
            experimentalApi: true
          }
        }
      });
    });

    socket.on("message", (raw) => {
      this.lastCodexMessageAt = new Date().toISOString();
      this.statusPayload.lastCodexMessageAt = this.lastCodexMessageAt;
      const text = raw.toString();
      try {
        const payload = JSON.parse(text) as UpstreamMessage;
        if ("id" in payload && payload.id !== undefined && this.pendingClientRequests.has(payload.id)) {
          this.broadcast({ type: "rpc", payload });
          this.pendingClientRequests.delete(payload.id);
          return;
        }

        this.broadcast({ type: "rpc", payload });
      } catch (error) {
        this.broadcast({
          type: "error",
          payload: { message: `Failed to parse Codex payload: ${(error as Error).message}` }
        });
      }
    });

    socket.on("close", () => {
      this.statusPayload.codexConnected = false;
      this.broadcastStatus();
      setTimeout(() => this.connectToCodex(), 1500);
    });

    socket.on("error", () => {
      this.statusPayload.codexConnected = false;
      this.broadcastStatus();
    });
  }

  private sendToCodex(message: UpstreamMessage) {
    if (this.codexSocket?.readyState === WebSocket.OPEN) {
      this.codexSocket.send(JSON.stringify(message));
    }
  }

  private async startHttpServer() {
    const app = express();
    app.use(cors());
    app.use(express.json({ limit: "2mb" }));

    app.get("/health", (_req, res) => {
      res.json({
        ok: true,
        name: APP_NAME,
        description: APP_DESCRIPTION,
        tagline: APP_TAGLINE,
        keywords: APP_SEO_KEYWORDS,
        status: this.statusPayload
      });
    });

    app.get("/api/pairing", (_req, res) => {
      res.json({
        manifest: createPairingManifest(this.publicWsUrl, this.token, this.codexWsUrl),
        qrSvg: this.qrSvg,
        pairingCode: this.pairingCode
      });
    });

    const server = http.createServer(app);
    const wss = new WebSocketServer({ server, path: "/bridge" });

    wss.on("connection", (socket, request) => {
      const url = new URL(request.url ?? "", `http://${request.headers.host}`);
      const token = url.searchParams.get("token") ?? request.headers.authorization?.replace(/^Bearer\s+/i, "");
      if (token !== this.token) {
        socket.close(4001, "Unauthorized");
        return;
      }

      const clientId = randomBytes(6).toString("hex");
      this.clients.set(clientId, { id: clientId, socket });
      this.statusPayload.bridgeConnected = true;
      this.statusPayload.clientCount = this.clients.size;
      this.broadcastStatus();
      socket.send(JSON.stringify({ type: "hello", payload: this.helloPayload } satisfies PocketBridgeEvent));

      socket.on("message", (raw) => {
        try {
          const envelope = JSON.parse(raw.toString()) as PocketBridgeEvent;
          if (envelope.type !== "rpc") {
            return;
          }

          const payload = envelope.payload as UpstreamMessage;
          if ("id" in payload && payload.id !== undefined) {
            this.pendingClientRequests.set(payload.id, clientId);
          }
          this.sendToCodex(payload);
        } catch (error) {
          socket.send(
            JSON.stringify({
              type: "error",
              payload: { message: `Bad client payload: ${(error as Error).message}` }
            } satisfies PocketBridgeEvent)
          );
        }
      });

      socket.on("close", () => {
        this.clients.delete(clientId);
        this.statusPayload.clientCount = this.clients.size;
        this.statusPayload.bridgeConnected = this.clients.size > 0;
        this.broadcastStatus();
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(this.options.bridgePort, this.options.bindHost, () => resolve());
    });
  }

  private broadcast(event: PocketBridgeEvent) {
    const payload = JSON.stringify(event);
    for (const client of this.clients.values()) {
      if (client.socket.readyState === WebSocket.OPEN) {
        client.socket.send(payload);
      }
    }
  }

  private broadcastStatus() {
    this.broadcast({ type: "status", payload: this.statusPayload });
  }

  private printBootSummary() {
    const lines = [
      "",
      `${APP_NAME} host is live.`,
      `Bridge URL: ${this.publicWsUrl}`,
      `Pairing code: ${this.pairingCode}`,
      `Codex upstream: ${this.codexWsUrl}`,
      `Landing copy target: control Codex from your phone without leaving the same machine.`,
      ""
    ];
    console.log(lines.join("\n"));
  }
}

const program = new Command();

program
  .name("pocket-codex")
  .description("Windows-first bridge that exposes Codex app-server to Android and the browser.")
  .version("0.1.0");

program
  .command("start")
  .option("--bridge-port <port>", "Public websocket and HTTP port", "9784")
  .option("--codex-port <port>", "Local Codex app-server port", "8787")
  .option("--host <host>", "Host/IP to bind the bridge to", "0.0.0.0")
  .option("--public-host <host>", "Host/IP advertised to phones and browsers", "")
  .option("--cwd <cwd>", "Working directory passed to spawned Codex app-server", process.cwd())
  .action(async (rawOptions) => {
    const options: StartOptions = {
      bridgePort: Number(rawOptions.bridgePort),
      codexPort: Number(rawOptions.codexPort),
      cwd: path.resolve(rawOptions.cwd),
      bindHost: rawOptions.host,
      publicHost: rawOptions.publicHost || detectPreferredIp()
    };

    const bridge = new PocketCodexBridge(options);
    await bridge.start();
  });

program.parseAsync(process.argv);

function detectPreferredIp() {
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) {
        return entry.address;
      }
    }
  }

  return "127.0.0.1";
}

function resolveCodexCommand() {
  if (process.env.POCKET_CODEX_BIN) {
    return process.env.POCKET_CODEX_BIN;
  }

  return process.platform === "win32" ? "codex.cmd" : "codex";
}

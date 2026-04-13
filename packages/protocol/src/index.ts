export type JsonPrimitive = boolean | number | string | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export type PocketRpcRequest = {
  id: string | number;
  method: string;
  params?: JsonValue;
};

export type PocketRpcResponse = {
  id: string | number;
  result?: JsonValue;
  error?: {
    code: number;
    message: string;
    data?: JsonValue;
  };
};

export type PocketRpcNotification = {
  method: string;
  params?: JsonValue;
};

export type PocketBridgeEvent =
  | { type: "hello"; payload: BridgeHelloPayload }
  | { type: "status"; payload: BridgeStatusPayload }
  | { type: "rpc"; payload: PocketRpcRequest | PocketRpcResponse | PocketRpcNotification }
  | { type: "toast"; payload: BridgeToast }
  | { type: "error"; payload: { message: string } };

export type BridgeHelloPayload = {
  appName: string;
  brand: string;
  version: string;
  wsUrl: string;
  codexUrl: string;
  machineName: string;
  cwd: string;
  pairingCode: string;
  qrText: string;
  seoKeywords: string[];
};

export type BridgeStatusPayload = {
  bridgeConnected: boolean;
  codexConnected: boolean;
  clientCount: number;
  launchedAt: string;
  lastCodexMessageAt?: string;
};

export type BridgeToast = {
  level: "info" | "success" | "warning" | "error";
  title: string;
  body: string;
};

export type PairingManifest = {
  scheme: "pocket-codex";
  version: 1;
  wsUrl: string;
  token: string;
  label: string;
  codexUrl: string;
};

export const APP_NAME = "Pocket Codex";
export const APP_TAGLINE = "Control Codex from your phone without leaving the same machine.";
export const APP_DESCRIPTION =
  "Pocket Codex is a local-first Windows to Android bridge for Codex CLI. Launch a secure websocket, pair from your phone, approve commands, watch turns stream live, and steer long-running sessions away from your desk.";
export const APP_SEO_KEYWORDS = [
  "codex remote control",
  "control codex from phone",
  "codex android app",
  "codex websocket bridge",
  "windows codex remote",
  "codex approval from mobile",
  "codex cli android bridge",
  "pocket codex"
];

export const defaultTurnInput = (text: string) => [
  {
    type: "text",
    text
  }
];

export const createPairingManifest = (wsUrl: string, token: string, codexUrl: string): PairingManifest => ({
  scheme: "pocket-codex",
  version: 1,
  wsUrl,
  token,
  label: "Primary bridge",
  codexUrl
});

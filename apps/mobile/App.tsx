import { useEffect, useMemo, useRef, useState } from "react";
import {
  Linking,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import {
  APP_NAME,
  APP_TAGLINE,
  defaultTurnInput,
  type PairingManifest,
  type PocketBridgeEvent
} from "@pocket-codex/protocol";

type ThreadSummary = {
  id: string;
  name: string;
  status: string;
};

const initialThreads: ThreadSummary[] = [
  { id: "ship-bridge", name: "Ship Android bridge MVP", status: "active" },
  { id: "launch-page", name: "Tighten landing page SEO", status: "idle" }
];

export default function App() {
  const socketRef = useRef<WebSocket | null>(null);
  const [host, setHost] = useState("ws://192.168.1.11:9784/bridge");
  const [token, setToken] = useState("");
  const [manifestInput, setManifestInput] = useState("");
  const [prompt, setPrompt] = useState("Check the repo and keep working.");
  const [status, setStatus] = useState("idle");
  const [logs, setLogs] = useState<string[]>(["Ready to pair with the Windows host bridge."]);
  const [threads, setThreads] = useState(initialThreads);

  const heroText = useMemo(() => `${APP_NAME} keeps the same Codex machine alive while you move.`, []);

  useEffect(() => {
    const applyUrl = ({ url }: { url: string }) => {
      try {
        const parsed = new URL(url);
        const manifest = parsed.searchParams.get("manifest");
        if (manifest) {
          applyManifest(JSON.parse(decodeURIComponent(manifest)) as PairingManifest, "Loaded pairing manifest from deep link");
        }
      } catch {
        pushLog("Ignored invalid pairing deep link");
      }
    };

    Linking.getInitialURL().then((url) => {
      if (url) {
        applyUrl({ url });
      }
    });

    const subscription = Linking.addEventListener("url", applyUrl);
    return () => subscription.remove();
  }, []);

  const connect = () => {
    const url = new URL(host);
    if (token) {
      url.searchParams.set("token", token);
    }

    const socket = new WebSocket(url.toString());
    socketRef.current = socket;
    setStatus("connecting");
    pushLog(`Connecting to ${url.host}`);

    socket.onopen = () => {
      setStatus("connected");
      pushLog("Bridge connected");
    };

    socket.onmessage = (event) => {
      try {
        const envelope = JSON.parse(event.data) as PocketBridgeEvent;
        if (envelope.type === "status") {
          pushLog(`Codex connected: ${String(envelope.payload.codexConnected)}`);
        }
        if (envelope.type === "rpc" && "method" in envelope.payload) {
          pushLog(`RPC: ${envelope.payload.method}`);
        }
      } catch {
        pushLog("Received raw bridge payload");
      }
    };

    socket.onclose = () => {
      setStatus("closed");
      pushLog("Bridge closed");
    };
  };

  const applyManifest = (manifest: PairingManifest, source: string) => {
    setHost(manifest.wsUrl.replace(/\?token=.*$/, ""));
    setToken(manifest.token);
    pushLog(source);
  };

  const importManifest = () => {
    try {
      const parsed = JSON.parse(manifestInput) as PairingManifest;
      if (parsed.scheme !== "pocket-codex" || parsed.version !== 1) {
        pushLog("Manifest shape is not valid for Pocket Codex");
        return;
      }

      applyManifest(parsed, "Imported pairing manifest");
    } catch {
      pushLog("Manifest is not valid JSON");
    }
  };

  const fetchManifest = async () => {
    try {
      const httpBase = toHttpBase(host);
      const response = await fetch(`${httpBase}/api/pairing`);
      const payload = (await response.json()) as { manifest: PairingManifest };
      applyManifest(payload.manifest, "Fetched pairing manifest from host");
    } catch {
      pushLog("Could not fetch pairing manifest from host");
    }
  };

  const sendPrompt = () => {
    if (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) {
      pushLog("Connect first before sending a prompt");
      return;
    }

    socketRef.current.send(
      JSON.stringify({
        type: "rpc",
        payload: {
          id: `${Date.now()}`,
          method: "turn/start",
          params: {
            threadId: threads[0]?.id ?? "ship-bridge",
            input: defaultTurnInput(prompt)
          }
        }
      } satisfies PocketBridgeEvent)
    );
    pushLog("Prompt sent");
  };

  const interrupt = () => {
    if (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) {
      pushLog("No live turn to interrupt");
      return;
    }

    socketRef.current.send(
      JSON.stringify({
        type: "rpc",
        payload: {
          id: `${Date.now()}-interrupt`,
          method: "turn/interrupt",
          params: {
            threadId: threads[0]?.id ?? "ship-bridge"
          }
        }
      } satisfies PocketBridgeEvent)
    );
    pushLog("Interrupt requested");
  };

  const pushLog = (entry: string) => {
    setLogs((current) => [entry, ...current].slice(0, 12));
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <ScrollView contentContainerStyle={styles.page}>
        <Text style={styles.eyebrow}>Android launch client</Text>
        <Text style={styles.title}>{heroText}</Text>
        <Text style={styles.subtitle}>{APP_TAGLINE}</Text>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Pairing</Text>
          <Text style={styles.helper}>
            Paste the full pairing JSON from the host, or fetch it from `http://host:port/api/pairing`.
          </Text>
          <TextInput
            value={manifestInput}
            onChangeText={setManifestInput}
            style={[styles.input, styles.textarea]}
            multiline
            autoCapitalize="none"
            placeholder='{"scheme":"pocket-codex","version":1,...}'
            placeholderTextColor="#688195"
          />
          <View style={styles.row}>
            <Pressable style={styles.primaryButton} onPress={importManifest}>
              <Text style={styles.primaryText}>Import manifest</Text>
            </Pressable>
            <Pressable style={styles.secondaryButton} onPress={fetchManifest}>
              <Text style={styles.secondaryText}>Fetch from host</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Bridge websocket</Text>
          <TextInput value={host} onChangeText={setHost} style={styles.input} autoCapitalize="none" />
          <Text style={styles.label}>Pairing token</Text>
          <TextInput value={token} onChangeText={setToken} style={styles.input} autoCapitalize="none" />
          <View style={styles.row}>
            <Pressable style={styles.primaryButton} onPress={connect}>
              <Text style={styles.primaryText}>Connect</Text>
            </Pressable>
            <Pressable style={styles.secondaryButton} onPress={interrupt}>
              <Text style={styles.secondaryText}>Interrupt</Text>
            </Pressable>
          </View>
          <Text style={styles.status}>Status: {status}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Quick prompt</Text>
          <TextInput
            value={prompt}
            onChangeText={setPrompt}
            style={[styles.input, styles.textarea]}
            multiline
          />
          <Pressable style={styles.primaryButton} onPress={sendPrompt}>
            <Text style={styles.primaryText}>Send to Codex</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Threads</Text>
          {threads.map((thread) => (
            <View style={styles.threadRow} key={thread.id}>
              <Text style={styles.threadName}>{thread.name}</Text>
              <Text style={styles.threadStatus}>{thread.status}</Text>
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Activity</Text>
          {logs.map((entry) => (
            <Text style={styles.logRow} key={entry}>
              {entry}
            </Text>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#09131c"
  },
  page: {
    padding: 20,
    gap: 16
  },
  eyebrow: {
    color: "#ff8a5b",
    textTransform: "uppercase",
    letterSpacing: 2,
    fontSize: 12
  },
  title: {
    color: "white",
    fontSize: 36,
    fontWeight: "800",
    lineHeight: 38
  },
  subtitle: {
    color: "#aec0cf",
    fontSize: 15,
    lineHeight: 22
  },
  helper: {
    color: "#aec0cf",
    lineHeight: 20
  },
  card: {
    backgroundColor: "#112231",
    borderRadius: 26,
    padding: 18,
    gap: 12
  },
  label: {
    color: "#aec0cf",
    fontSize: 13,
    fontWeight: "600"
  },
  input: {
    backgroundColor: "#0c1822",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    color: "white"
  },
  textarea: {
    minHeight: 110,
    textAlignVertical: "top"
  },
  row: {
    flexDirection: "row",
    gap: 10
  },
  primaryButton: {
    backgroundColor: "#ff5a36",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 999
  },
  secondaryButton: {
    backgroundColor: "#203443",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 999
  },
  primaryText: {
    color: "white",
    fontWeight: "800"
  },
  secondaryText: {
    color: "white",
    fontWeight: "700"
  },
  status: {
    color: "#7bdcb5"
  },
  sectionTitle: {
    color: "white",
    fontSize: 18,
    fontWeight: "800"
  },
  threadRow: {
    backgroundColor: "#0c1822",
    borderRadius: 18,
    padding: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10
  },
  threadName: {
    color: "white",
    flex: 1,
    fontWeight: "700"
  },
  threadStatus: {
    color: "#ffb64d",
    textTransform: "uppercase",
    fontSize: 12
  },
  logRow: {
    color: "#dce8f2",
    lineHeight: 21
  }
});

function toHttpBase(wsUrl: string) {
  const parsed = new URL(wsUrl);
  parsed.protocol = parsed.protocol === "wss:" ? "https:" : "http:";
  parsed.pathname = "";
  parsed.search = "";
  parsed.hash = "";
  return parsed.toString().replace(/\/$/, "");
}

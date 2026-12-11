import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, BackHandler, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { boot, getRelay, logout, type Boot, type Mode, type SessionUser } from "./src/api";
import { flushOutbox, readOutbox } from "./src/relay";
import { fetchHome, useLoad, type Access } from "./src/modules";
import type { Nav, Route, Tab } from "./src/nav";
import LoginScreen from "./src/LoginScreen";
import StockListScreen from "./src/StockListScreen";
import StockLevelsScreen from "./src/StockLevelsScreen";
import StockEntryScreen from "./src/StockEntryScreen";
import SyncScreen from "./src/SyncScreen";
import TabBar from "./src/TabBar";
import HomeScreen from "./src/screens/HomeScreen";
import MoreScreen from "./src/screens/MoreScreen";
import StockScreen from "./src/screens/StockScreen";
import {
  BalancesScreen,
  DaybookScreen,
  GroupSummaryScreen,
  IndentsScreen,
  ItemLedgerScreen,
  LiveStockScreen,
} from "./src/screens/ReportScreens";
import SerialsScreen from "./src/screens/SerialsScreen";
import { MaterialDetailScreen, MaterialsScreen } from "./src/screens/MaterialsScreen";
import { CommitteeDetailScreen, CommitteesScreen } from "./src/screens/CommitteesScreen";
import { FdpDetailScreen, FdpScreen } from "./src/screens/FdpScreen";
import { ChatListScreen, ChatThreadScreen } from "./src/screens/ChatScreen";
import { MAX_WIDTH, useInsets } from "./src/kit";
import { Banner, t } from "./src/ui";

/**
 * GPCN Stock — the phone client for the college stock and campus system.
 *
 * Two ways in:
 *  - "server": on the college Wi-Fi (or USB), talking to the PC directly —
 *    dashboard, stock, study materials, chat, committees and FDP.
 *  - "relay":  anywhere else, through the Google Sheet — stock levels and
 *    stock entries only; the PC applies entries on its next sync.
 *
 * App handles boot and sign-in; Shell is everything after.
 */
export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [mode, setMode] = useState<Mode>("server");
  const [bootMessage, setBootMessage] = useState("");
  /** Bumped on reconnect so the shell remounts and reloads everything. */
  const [session, setSession] = useState(0);

  /** Take in what boot() found: a session (server or relay), or a reason to sign in. */
  const apply = useCallback(async (result: Boot) => {
    if (result.user) {
      setUser(result.user);
      setMode(result.mode);
      setBootMessage("");
      // Anything queued while out of reach goes now, whichever way we got in.
      if (getRelay()) await flushOutbox();
    } else {
      setUser(null);
      setBootMessage(result.message);
    }
    setSession((n) => n + 1);
    setBooting(false);
  }, []);

  // `booting` starts true, so the first run needs no state change before it.
  useEffect(() => {
    boot().then(apply);
  }, [apply]);

  const retry = useCallback(() => {
    setBooting(true);
    boot().then(apply);
  }, [apply]);

  const signOut = useCallback(async () => {
    await logout();
    setUser(null);
  }, []);

  // Android draws edge to edge, so keep content clear of the status and
  // gesture bars; the background still runs behind them.
  const insets = useInsets();
  return (
    <View style={{ flex: 1, backgroundColor: t.surface, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <StatusBar style="light" />
      {booting ? (
        <ActivityIndicator color={t.accent} size="large" style={{ marginTop: 80 }} />
      ) : !user ? (
        <LoginScreen
          notice={bootMessage}
          onSignedIn={(u) => {
            setUser(u);
            setMode("server");
            setSession((n) => n + 1);
          }}
        />
      ) : (
        <Shell key={session} user={user} mode={mode} onRetryServer={retry} onSignOut={signOut} />
      )}
    </View>
  );
}

const RELAY_ACCESS: Access = {
  stock: true,
  studyMaterial: false,
  committee: false,
  fdp: false,
  chat: false,
  reports: false,
  indent: false,
  daybook: false,
};

function Shell({
  user,
  mode,
  onRetryServer,
  onSignOut,
}: {
  user: SessionUser;
  mode: Mode;
  onRetryServer: () => void;
  onSignOut: () => void;
}) {
  const home = useLoad(fetchHome);
  const [tab, setTab] = useState<Tab>("home");
  const [stack, setStack] = useState<Route[]>([]);
  const [flash, setFlash] = useState("");
  const [waiting, setWaiting] = useState(0);
  /** Bumped after a stock entry so the stock tab refetches. */
  const [stockKey, setStockKey] = useState(0);

  const countWaiting = useCallback(() => readOutbox().then((o) => setWaiting(o.length)), []);

  useEffect(() => {
    countWaiting();
  }, [countWaiting]);

  // Before the dashboard answers, offer only what every signed-in user has.
  const access: Access = mode === "relay" ? RELAY_ACCESS : home.data?.access ?? { ...RELAY_ACCESS, stock: false };

  const tabs = useMemo(() => {
    const list: Tab[] = ["home"];
    if (access.stock) list.push("stock");
    if (access.studyMaterial) list.push("study");
    if (access.chat) list.push("chat");
    list.push("more");
    return list;
  }, [access.stock, access.studyMaterial, access.chat]);

  const nav: Nav = useMemo(
    () => ({
      push: (route) => setStack((s) => [...s, route]),
      pop: () => setStack((s) => s.slice(0, -1)),
      setTab: (next) => {
        setStack([]);
        setTab(next);
      },
    }),
    []
  );

  // Android back: close the top screen, then return to Home, then leave the app.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (stack.length) {
        nav.pop();
        return true;
      }
      if (tab !== "home") {
        setTab("home");
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [stack.length, tab, nav]);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(""), 5000);
    return () => clearTimeout(timer);
  }, [flash]);

  const top = stack[stack.length - 1];
  const userName = user.fullName || user.username;

  const routeScreen = (route: Route) => {
    switch (route.name) {
      case "entry":
        return (
          <StockEntryScreen
            mode={mode}
            onCancel={nav.pop}
            onDone={async (message) => {
              setFlash(message);
              await countWaiting();
              setStockKey((k) => k + 1);
              home.reload();
              nav.pop();
            }}
          />
        );
      case "edit":
        return (
          <StockEntryScreen
            key={route.id}
            mode={mode}
            editId={route.id}
            onCancel={nav.pop}
            onDone={(message) => {
              setFlash(message);
              setStockKey((k) => k + 1);
              home.reload();
              nav.pop();
            }}
          />
        );
      case "sync":
        return <SyncScreen onBack={nav.pop} onChanged={countWaiting} />;
      case "material":
        return <MaterialDetailScreen key={route.id} id={route.id} nav={nav} />;
      case "committees":
        return <CommitteesScreen nav={nav} />;
      case "committee":
        return <CommitteeDetailScreen key={route.id} id={route.id} nav={nav} />;
      case "fdps":
        return <FdpScreen nav={nav} />;
      case "fdp":
        return <FdpDetailScreen key={route.id} id={route.id} nav={nav} />;
      case "thread":
        return (
          <ChatThreadScreen key={route.id} id={route.id} title={route.title} online={route.online} me={user.id} nav={nav} />
        );
      case "ledger":
        return (
          <StockListScreen
            key={stockKey}
            userName={userName}
            waiting={waiting}
            onBack={nav.pop}
            onAdd={() => nav.push({ name: "entry" })}
            onOpen={(id) => nav.push({ name: "edit", id })}
            onSync={getRelay() ? () => nav.push({ name: "sync" }) : undefined}
            onSignOut={onSignOut}
          />
        );
      case "balances":
        return <BalancesScreen key={stockKey} nav={nav} />;
      case "stockbook":
        return <ItemLedgerScreen key={`${route.id}-${stockKey}`} id={route.id} nav={nav} />;
      case "live":
        return <LiveStockScreen nav={nav} />;
      case "groups":
        return <GroupSummaryScreen nav={nav} />;
      case "indents":
        return <IndentsScreen nav={nav} />;
      case "serials":
        return <SerialsScreen nav={nav} />;
      case "daybook":
        return <DaybookScreen nav={nav} />;
    }
  };

  const tabScreen = () => {
    switch (tab) {
      case "stock":
        return mode === "relay" ? (
          <StockLevelsScreen
            key={stockKey}
            userName={userName}
            waiting={waiting}
            onAdd={() => nav.push({ name: "entry" })}
            onSync={() => nav.push({ name: "sync" })}
            onSignOut={onSignOut}
            onRetryServer={onRetryServer}
          />
        ) : (
          <StockScreen key={stockKey} access={access} nav={nav} />
        );
      case "study":
        return <MaterialsScreen nav={nav} />;
      case "chat":
        return <ChatListScreen nav={nav} />;
      case "more":
        return (
          <MoreScreen
            user={user}
            mode={mode}
            access={access}
            waiting={waiting}
            nav={nav}
            onRetryServer={onRetryServer}
            onSignOut={onSignOut}
          />
        );
      default:
        return (
          <HomeScreen user={user} mode={mode} waiting={waiting} nav={nav} home={home} onRetryServer={onRetryServer} />
        );
    }
  };

  return (
    <View style={{ flex: 1 }}>
      {flash ? (
        <View style={{ position: "absolute", top: 8, left: 12, right: 12, zIndex: 10 }}>
          <Banner tone="success" text={flash} />
        </View>
      ) : null}
      {/* On tablets and in landscape the content keeps a readable width, centred. */}
      <View style={{ flex: 1, width: "100%", maxWidth: MAX_WIDTH, alignSelf: "center" }}>
        {top ? routeScreen(top) : tabScreen()}
      </View>
      {top ? null : (
        <TabBar tabs={tabs} active={tab} onChange={nav.setTab} badges={{ chat: home.data?.unread ?? 0 }} />
      )}
    </View>
  );
}

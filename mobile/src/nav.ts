/**
 * Navigation without a router library: five tabs, plus a stack of detail
 * screens pushed over them. App.tsx owns the state; screens get a `Nav`.
 */
export type Tab = "home" | "stock" | "study" | "chat" | "more";

export type Route =
  | { name: "entry" }
  | { name: "sync" }
  | { name: "material"; id: number }
  | { name: "committees" }
  | { name: "committee"; id: number }
  | { name: "fdps" }
  | { name: "fdp"; id: number }
  | { name: "thread"; id: number; title: string; online: boolean }
  | { name: "ledger" }
  | { name: "balances" }
  | { name: "stockbook"; id: number }
  | { name: "live" }
  | { name: "groups" }
  | { name: "indents" }
  | { name: "daybook" }
  | { name: "serials" }
  | { name: "edit"; id: number };

export type Nav = {
  push: (route: Route) => void;
  pop: () => void;
  setTab: (tab: Tab) => void;
};

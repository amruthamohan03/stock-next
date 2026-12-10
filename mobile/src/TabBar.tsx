import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { IconName } from "./kit";
import type { Tab } from "./nav";
import { t } from "./ui";

const TABS: Record<Tab, { label: string; icon: IconName; iconOn: IconName }> = {
  home: { label: "Home", icon: "grid-outline", iconOn: "grid" },
  stock: { label: "Stock", icon: "cube-outline", iconOn: "cube" },
  study: { label: "Study", icon: "book-outline", iconOn: "book" },
  chat: { label: "Chat", icon: "chatbubbles-outline", iconOn: "chatbubbles" },
  more: { label: "More", icon: "menu-outline", iconOn: "menu" },
};

/** Bottom navigation. The active tab sits in a cyan pill; chat shows its unread count. */
export default function TabBar({
  tabs,
  active,
  onChange,
  badges,
}: {
  tabs: Tab[];
  active: Tab;
  onChange: (tab: Tab) => void;
  badges: Partial<Record<Tab, number>>;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        backgroundColor: t.card,
        borderTopWidth: 1,
        borderTopColor: t.line,
        paddingTop: 8,
        paddingBottom: 10,
      }}
    >
      {tabs.map((key) => {
        const on = key === active;
        const tab = TABS[key];
        const badge = badges[key];
        return (
          <Pressable key={key} onPress={() => onChange(key)} style={{ flex: 1, alignItems: "center" }} hitSlop={4}>
            <View
              style={{
                paddingHorizontal: 18,
                paddingVertical: 5,
                borderRadius: 999,
                backgroundColor: on ? t.accentSoft : "transparent",
              }}
            >
              <Ionicons name={on ? tab.iconOn : tab.icon} size={22} color={on ? t.accent : t.faint} />
              {badge ? (
                <View
                  style={{
                    position: "absolute",
                    top: 0,
                    right: 8,
                    backgroundColor: t.danger,
                    borderRadius: 999,
                    minWidth: 17,
                    height: 17,
                    paddingHorizontal: 4,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ color: "#fff", fontSize: 10, fontWeight: "800" }}>{badge > 99 ? "99+" : badge}</Text>
                </View>
              ) : null}
            </View>
            <Text style={{ color: on ? t.accent : t.faint, fontSize: 11, fontWeight: on ? "800" : "600", marginTop: 2 }}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

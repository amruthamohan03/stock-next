import { useState } from "react";
import { ActivityIndicator, Image, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  attachmentUrl,
  authHeaders,
  fileIcon,
  fileSize,
  isImage,
  openAttachment,
  shareAttachment,
} from "./files";
import { EmptyState, SectionTitle, k, useColumns } from "./kit";
import type { FileRow } from "./modules";
import { Banner, t } from "./ui";

/** Attachment categories, as the website labels them. */
const CATEGORY: Record<string, string> = {
  ORDER: "Appointment Order",
  MINUTES: "Minutes",
  PHOTO: "Photo",
  REPORT: "Report",
  MATERIAL: "Material",
  SOLUTION: "Answer Key",
  CERTIFICATE: "Certificate",
  SCHEDULE: "Schedule",
  INTERPOLY: "Inter-Poly",
  OTHER: "File",
};

const nameOf = (f: FileRow) => f.file_name || f.title || `file-${f.id}`;

/**
 * The files uploaded against a record.
 *
 * Photos are shown right here as a thumbnail grid (loaded with the session
 * token); tap one to open it full size. Documents get a row each with Open —
 * in the phone's PDF reader / viewer — and Share, to save or send a copy.
 */
export default function FilesSection({ files, title = "Files" }: { files: FileRow[]; title?: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const cols = useColumns(3, 5);

  const run = async (key: string, action: () => Promise<{ ok: boolean; message: string }>) => {
    setError("");
    setBusy(key);
    const result = await action();
    setBusy(null);
    if (!result.ok) setError(result.message);
  };
  const open = (f: FileRow) => run(`open-${f.id}`, () => openAttachment(f.id, nameOf(f), f.file_type));
  const share = (f: FileRow) => run(`share-${f.id}`, () => shareAttachment(f.id, nameOf(f), f.file_type));

  const photos = files.filter((f) => isImage(f.file_type, f.file_name));
  const docs = files.filter((f) => !isImage(f.file_type, f.file_name));
  const headers = authHeaders();

  return (
    <View>
      <SectionTitle>
        {title} ({files.length})
      </SectionTitle>
      <Banner tone="error" text={error} />

      {files.length === 0 ? (
        <EmptyState icon="document-attach-outline" title="No files yet" text="Files uploaded on the website appear here." />
      ) : null}

      {photos.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4, marginBottom: 6 }}>
          {photos.map((f) => (
            <Pressable key={f.id} onPress={() => open(f)} style={{ width: `${100 / cols}%`, padding: 4 }}>
              <View style={{ aspectRatio: 1, borderRadius: 14, overflow: "hidden", backgroundColor: t.elevated }}>
                <Image source={{ uri: attachmentUrl(f.id), headers }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
                {busy === `open-${f.id}` ? (
                  <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.35)" }}>
                    <ActivityIndicator color="#fff" />
                  </View>
                ) : null}
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}

      {docs.map((f) => (
        <View key={f.id} style={[k.listCard, { flexDirection: "row", alignItems: "center" }]}>
          <Pressable onPress={() => open(f)} style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
            <View style={[k.infoIcon, { width: 44, height: 44, borderRadius: 12 }]}>
              <Ionicons name={fileIcon(f.file_type, f.file_name)} size={22} color={t.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: t.fg, fontWeight: "600" }} numberOfLines={2}>
                {f.title || f.file_name || "Untitled file"}
              </Text>
              <Text style={{ color: t.faint, fontSize: 11, marginTop: 2 }}>
                {[CATEGORY[f.category] ?? f.category, fileSize(f.file_size)].filter(Boolean).join(" · ")}
              </Text>
            </View>
          </Pressable>
          <IconButton icon="share-social-outline" busy={busy === `share-${f.id}`} onPress={() => share(f)} />
          <IconButton icon="eye-outline" busy={busy === `open-${f.id}`} onPress={() => open(f)} filled />
        </View>
      ))}
    </View>
  );
}

function IconButton({
  icon,
  busy,
  onPress,
  filled,
}: {
  icon: "share-social-outline" | "eye-outline";
  busy: boolean;
  onPress: () => void;
  filled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 12,
        marginLeft: 8,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: filled ? t.accentDeep : t.elevated,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      {busy ? (
        <ActivityIndicator size="small" color={filled ? "#fff" : t.accent} />
      ) : (
        <Ionicons name={icon} size={19} color={filled ? "#fff" : t.accent} />
      )}
    </Pressable>
  );
}

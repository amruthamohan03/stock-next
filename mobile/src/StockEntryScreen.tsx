import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import {
  createStockEntry,
  fetchStockEntry,
  fetchStockOptions,
  updateStockEntry,
  type Mode,
  type StockOptions,
  type NewStockEntry,
  type StoredStockEntry,
} from "./api";
import { flushOutbox, loadSnapshot, newUuid, optionsFromSnapshot, queueEntry } from "./relay";
import { MAX_SERIALS, expandRange } from "./serials";
import { Banner, Button, Card, Field, PickerField, SegmentField, Screen, s, t } from "./ui";

/** One unit's row: its serial, and where it is kept ("" = the stock book's location). */
type Unit = { id?: number; serial_no: string; location_id: string };
const blankUnit = (): Unit => ({ serial_no: "", location_id: "" });

const TYPES = [
  { value: "RECEIPT", label: "Receipt" },
  { value: "ISSUE", label: "Issue" },
  { value: "ADJUSTMENT", label: "Adjust" },
];

const STATUSES = [
  { value: "WORKING", label: "Working" },
  { value: "NOT_WORKING", label: "Not working" },
  { value: "CONDEMNED", label: "Condemned" },
];

const SERIAL_MODES = [
  { value: "none", label: "None" },
  { value: "continuous", label: "Continuous" },
  { value: "individual", label: "Individual" },
];

const today = () => new Date().toISOString().slice(0, 10);

/**
 * A new stock entry.
 *
 * The same `POST /api/stock` the web form posts to, so the server does all the
 * validating and the ledger recompute — this screen only has to collect the
 * fields and show whatever the server says back.
 *
 * In relay mode (office PC out of reach) the lists come from the Google Sheet
 * and the entry is queued there instead; the PC applies it on its next sync
 * with the same validation, and the Sync screen reports the outcome.
 */
export default function StockEntryScreen({
  mode,
  editId,
  onDone,
  onCancel,
}: {
  mode: Mode;
  /** Edit this stored entry instead of making a new one (office server only). */
  editId?: number;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  /** The stored entry being edited — fields this screen doesn't show go back as they were. */
  const [base, setBase] = useState<StoredStockEntry | null>(null);
  const [options, setOptions] = useState<StockOptions | null>(null);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const [group, setGroup] = useState("");
  const [item, setItem] = useState("");
  const [location, setLocation] = useState("");
  const [department, setDepartment] = useState("");
  const [type, setType] = useState("RECEIPT");
  const [date, setDate] = useState(today());
  const [qty, setQty] = useState("");
  const [register, setRegister] = useState("");
  const [pageNo, setPageNo] = useState("");
  const [issuedTo, setIssuedTo] = useState("");
  const [status, setStatus] = useState("WORKING");
  const [remarks, setRemarks] = useState("");
  const [description, setDescription] = useState("");
  const [serialMode, setSerialMode] = useState("none");
  const [prefix, setPrefix] = useState("");
  const [start, setStart] = useState("1");
  const [rangeError, setRangeError] = useState("");
  const [units, setUnits] = useState<Unit[]>([]);

  useEffect(() => {
    (async () => {
      if (mode === "relay") {
        if (editId) return setLoadError("Entries can only be edited on the office Wi-Fi.");
        const { snapshot, message } = await loadSnapshot();
        if (!snapshot) return setLoadError(message || "The item lists haven't been synced to the Sheet yet.");
        setOptions(optionsFromSnapshot(snapshot));
        return;
      }
      const [result, stored] = await Promise.all([
        fetchStockOptions(),
        editId ? fetchStockEntry(editId) : Promise.resolve(null),
      ]);
      if (!result.success || !result.data) return setLoadError(result.message);
      if (stored) {
        const e = stored.data?.entry;
        if (!stored.success || !e) return setLoadError(stored.message || "That entry could not be loaded.");
        setBase(e);
        setItem(e.stock_book_id);
        setDepartment(e.department_id);
        setType(e.transaction_type);
        setDate(e.transaction_date);
        setQty(e.qty);
        setRegister(e.stock_book_master_id);
        setPageNo(e.stock_book_page_no);
        setIssuedTo(e.issued_to_location_id);
        setStatus(e.item_status || "WORKING");
        setRemarks(e.remarks);
        setDescription(e.description);
        setUnits(e.serials);
        if (e.serials.length) setSerialMode("individual");
      }
      setOptions(result.data);
    })();
  }, [mode, editId]);

  // Choosing a group narrows the item list, exactly as the web form does.
  const itemChoices = useMemo(() => {
    const all = options?.stockBooks ?? [];
    const list = group ? all.filter((b) => String(b.group_id) === group) : all;
    return list.map((b) => ({ value: b.key, label: b.name }));
  }, [options, group]);

  /** An "item:" key has no ledger row yet, so it needs a location to open one. */
  const needsLocation = item.startsWith("item:");

  // Serial numbers belong to units coming in, and only the office server stores
  // them (the Google Sheet relay carries no per-unit rows).
  const qtyNum = Number(qty.trim());
  const unitCount =
    (type === "RECEIPT" || type === "ADJUSTMENT") && Number.isInteger(qtyNum) && qtyNum > 0 ? qtyNum : 0;
  const canSerial = mode === "server" && unitCount > 0;
  const serialsOn = canSerial && serialMode !== "none";
  /** One row per unit: the stored/typed ones, padded with blanks up to the quantity. */
  const rows = Array.from({ length: Math.min(unitCount, MAX_SERIALS) }, (_, i) => units[i] ?? blankUnit());
  const setRow = (i: number, patch: Partial<Unit>) =>
    setUnits(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const fillRange = () => {
    const serials = expandRange(prefix, start, rows.length);
    if (!serials) return setRangeError("The starting number must be digits only, e.g. 001.");
    setRangeError("");
    setUnits(rows.map((r, i) => ({ ...r, serial_no: serials[i] })));
  };

  const save = async () => {
    setError("");
    if (!item) return setError("Choose an item.");
    if (needsLocation && !location) return setError("Choose where this item is kept.");
    if (!department) return setError("Choose a department.");
    if (!qty.trim()) return setError("Enter a quantity.");
    if (serialsOn) {
      if (unitCount > MAX_SERIALS) return setError(`Serial numbers can be recorded for at most ${MAX_SERIALS} units.`);
      const missing = rows.findIndex((r) => !r.serial_no.trim());
      if (missing >= 0) return setError(`Enter the serial number of unit ${missing + 1}.`);
    }

    const entry: NewStockEntry = {
      stock_book_id: item,
      department_id: department,
      transaction_type: type,
      transaction_date: date.trim(),
      qty: qty.trim(),
      item_status: status,
      remarks: remarks.trim(),
    };
    if (needsLocation) entry.new_location_id = location;
    if (register) entry.stock_book_master_id = register;
    if (pageNo.trim()) entry.stock_book_page_no = pageNo.trim();
    if (type === "ISSUE" && issuedTo) entry.issued_to_location_id = issuedTo;
    if (description.trim()) entry.description = description.trim();
    if (serialsOn)
      entry.serials = rows.map((r) => ({ id: r.id, serial_no: r.serial_no.trim(), location_id: r.location_id || undefined }));

    setSaving(true);
    if (mode === "relay") {
      onDone(await sendViaSheet(entry));
      return;
    }
    const result = base
      ? await updateStockEntry({
          // Everything the phone doesn't show (indent, voucher, make, model…)
          // goes back unchanged; PUT rewrites the whole entry.
          ...base,
          ...entry,
          id: base.id,
          stock_book_master_id: register,
          stock_book_page_no: pageNo.trim(),
          issued_to_location_id: type === "ISSUE" ? issuedTo : "",
          description: description.trim(),
          // The full list each time, so turning serials off removes the units.
          serials: entry.serials ?? [],
          // The one-line summary is rebuilt from the units when there are any.
          serial_no: entry.serials ? "" : base.serials.length ? "" : base.serial_no,
        })
      : await createStockEntry(entry);
    setSaving(false);

    if (!result.success) {
      setError(result.message);
      return;
    }
    onDone(result.message || "Stock entry saved.");
  };

  /** Queue on the phone, then try to hand it to the Sheet straight away. */
  const sendViaSheet = async (entry: NewStockEntry) => {
    const nameOf = (list: { id: number; name: string }[] | undefined, id: unknown) =>
      list?.find((o) => String(o.id) === String(id))?.name ?? "";
    await queueEntry({
      uuid: newUuid(),
      item: options?.stockBooks.find((b) => b.key === entry.stock_book_id)?.name ?? "",
      kept_at: nameOf(options?.locations, entry.new_location_id),
      department: nameOf(options?.departments, entry.department_id),
      type: entry.transaction_type,
      date: entry.transaction_date,
      qty: String(entry.qty),
      issued_to: nameOf(options?.locations, entry.issued_to_location_id),
      register: nameOf(options?.registers, entry.stock_book_master_id),
      page_no: entry.stock_book_page_no ?? "",
      item_status: entry.item_status ?? "",
      remarks: entry.remarks ?? "",
      ids: {
        stock_book_id: entry.stock_book_id,
        new_location_id: entry.new_location_id ? String(entry.new_location_id) : undefined,
        department_id: String(entry.department_id),
        issued_to_location_id: entry.issued_to_location_id ? String(entry.issued_to_location_id) : undefined,
        stock_book_master_id: entry.stock_book_master_id ? String(entry.stock_book_master_id) : undefined,
      },
    });
    const sent = await flushOutbox();
    return sent.success
      ? "Sent to the Google Sheet. It is saved to the ledger when the office PC next syncs."
      : "Saved on this phone. It will be sent when you are back online.";
  };

  if (loadError) {
    return (
      <Screen>
        <Banner tone="error" text={loadError} />
        <Button title="Back" variant="soft" onPress={onCancel} />
      </Screen>
    );
  }

  if (!options) {
    return (
      <Screen>
        <ActivityIndicator color={t.accent} style={{ marginTop: 40 }} />
      </Screen>
    );
  }

  const opts = (list: { id: number; name: string }[]) =>
    list.map((o) => ({ value: String(o.id), label: o.name }));

  return (
    <View style={{ flex: 1, backgroundColor: t.surface }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 16 }}>
            <Pressable onPress={onCancel} hitSlop={10}>
              <Text style={{ color: t.muted, fontSize: 16 }}>‹ Back</Text>
            </Pressable>
            <Text style={{ color: t.fg, fontSize: 20, fontWeight: "800", marginLeft: 12 }}>
              {editId ? "Edit stock entry" : "New stock entry"}
            </Text>
          </View>

          <Banner tone="error" text={error} />

          <Card style={{ marginBottom: 14 }}>
            <PickerField
              label="Item group (optional filter)"
              value={group}
              choices={[{ value: "", label: "All groups" }, ...opts(options.groups)]}
              onChange={(v) => {
                setGroup(v);
                setItem("");
              }}
              placeholder="All groups"
            />
            <PickerField
              label="Item"
              value={item}
              choices={itemChoices}
              onChange={setItem}
              placeholder="Choose the article"
            />
            {needsLocation ? (
              <PickerField
                label="Kept at"
                value={location}
                choices={opts(options.locations)}
                onChange={setLocation}
                placeholder="Choose a location"
              />
            ) : null}
            <PickerField
              label="Department"
              value={department}
              choices={opts(options.departments)}
              onChange={setDepartment}
              placeholder="Choose a department"
            />
          </Card>

          <Card style={{ marginBottom: 14 }}>
            <SegmentField label="Entry type" value={type} choices={TYPES} onChange={setType} />
            <Field
              label="Quantity"
              value={qty}
              onChangeText={setQty}
              keyboardType="numbers-and-punctuation"
              placeholder="0"
              hint={type === "ADJUSTMENT" ? "A minus sign draws stock down." : undefined}
            />
            <Field
              label="Date"
              value={date}
              onChangeText={setDate}
              placeholder="YYYY-MM-DD"
              autoCapitalize="none"
            />
            {type === "ISSUE" ? (
              <PickerField
                label="Issued to"
                value={issuedTo}
                choices={opts(options.locations)}
                onChange={setIssuedTo}
                placeholder="Choose a location"
              />
            ) : null}
            <SegmentField
              label="Item status"
              value={status}
              choices={STATUSES}
              onChange={setStatus}
            />
          </Card>

          {unitCount > 0 && mode === "relay" ? (
            <Text style={[s.hint, { marginBottom: 14 }]}>
              Serial numbers can only be recorded on the office Wi-Fi — add them later by editing this entry on the website.
            </Text>
          ) : null}
          {canSerial ? (
            <Card style={{ marginBottom: 14 }}>
              <SegmentField
                label="Serial numbers"
                value={serialMode}
                choices={SERIAL_MODES}
                onChange={setSerialMode}
              />
              {serialMode === "continuous" ? (
                <>
                  <Field label="Prefix" value={prefix} onChangeText={setPrefix} placeholder="e.g. LAB-PC-" autoCapitalize="characters" />
                  <Field label="Starting no" value={start} onChangeText={setStart} placeholder="e.g. 001" keyboardType="number-pad" />
                  <Banner tone="error" text={rangeError} />
                  <Button title={`Fill ${rows.length} serial number${rows.length === 1 ? "" : "s"}`} variant="soft" onPress={fillRange} />
                </>
              ) : null}
              {serialsOn ? (
                <>
                  <PickerField
                    label="Put every unit at"
                    value=""
                    choices={[{ value: "", label: "Same as stock book" }, ...opts(options.locations)]}
                    onChange={(v) => setUnits(rows.map((r) => ({ ...r, location_id: v })))}
                    placeholder="Choose to set all units at once"
                  />
                  <Text style={[s.hint, { marginBottom: 8 }]}>
                    {rows.filter((r) => r.serial_no.trim()).length} of {rows.length} entered · each unit can have its own location
                  </Text>
                  {rows.map((r, i) => (
                    <View
                      key={i}
                      style={{ borderTopWidth: 1, borderColor: t.line, paddingTop: 10, marginTop: 4 }}
                    >
                      <Field
                        label={`Unit ${i + 1} · serial no`}
                        value={r.serial_no}
                        onChangeText={(v) => setRow(i, { serial_no: v })}
                        autoCapitalize="characters"
                        placeholder="Serial number"
                      />
                      <PickerField
                        label={`Unit ${i + 1} · location`}
                        value={r.location_id}
                        choices={[{ value: "", label: "Same as stock book" }, ...opts(options.locations)]}
                        onChange={(v) => setRow(i, { location_id: v })}
                        placeholder="Same as stock book"
                      />
                    </View>
                  ))}
                </>
              ) : null}
            </Card>
          ) : null}

          <Card style={{ marginBottom: 14 }}>
            <PickerField
              label="Stock register (optional)"
              value={register}
              choices={[{ value: "", label: "Not recorded" }, ...opts(options.registers)]}
              onChange={setRegister}
              placeholder="Not recorded"
            />
            <Field
              label="Page no (optional)"
              value={pageNo}
              onChangeText={setPageNo}
              keyboardType="number-pad"
              placeholder="—"
            />
            <Field
              label="Description (optional)"
              value={description}
              onChangeText={setDescription}
              multiline
              placeholder="Make, model, specification…"
            />
            <Field
              label="Remarks (optional)"
              value={remarks}
              onChangeText={setRemarks}
              multiline
              placeholder="Anything worth noting"
            />
          </Card>

          <Button title={editId ? "Save changes" : "Save entry"} onPress={save} loading={saving} />
          <Button title="Cancel" variant="soft" onPress={onCancel} />
          <Text style={[s.hint, { textAlign: "center", marginTop: 12 }]}>
            {mode === "relay"
              ? "Working through the Google Sheet: the entry is checked and saved when the office PC syncs."
              : "Saved entries appear in the ledger on the website straight away."}
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

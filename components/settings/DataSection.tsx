import * as FileSystem from "expo-file-system/legacy";
import * as Haptics from "expo-haptics";
import * as Sharing from "expo-sharing";
import React from "react";
import { Alert } from "react-native";
import { useFinanceData } from "@/contexts/FinanceContext";
import { useColors } from "@/hooks/useColors";
import { useT } from "@/lib/i18n";
import { Divider, SectionHeader, SettingCard, SettingRow } from "./SettingHelpers";

export function DataSection() {
  const colors = useColors();
  const { t } = useT();
  const { data } = useFinanceData();

  const handleExportData = async () => {
    if (!data) { Alert.alert("No data", "No data available to export."); return; }
    try {
      const date = new Date().toISOString().slice(0, 10);
      const cacheDir = FileSystem.cacheDirectory ?? "";

      const csvHeaders = ["Date", "Type", "Category", "Description", "Amount"];
      const csvRows = data.transactions.map((tx) =>
        [tx.createdAt, tx.type, tx.category, `"${(tx.description ?? "").replace(/"/g, '""')}"`, tx.amount].join(",")
      );
      const csv = [csvHeaders.join(","), ...csvRows].join("\n");
      const csvUri = cacheDir + `savify_transactions_${date}.csv`;
      await FileSystem.writeAsStringAsync(csvUri, csv, { encoding: FileSystem.EncodingType.UTF8 });
      await Sharing.shareAsync(csvUri, { mimeType: "text/csv", dialogTitle: "Export — Transactions (CSV)", UTI: "public.comma-separated-values-text" });
    } catch {
      Alert.alert("Export Failed", "Could not export your data. Please try again.");
    }
  };

  const handleBackup = async () => {
    if (!data) { Alert.alert("No data", "No data available to backup."); return; }
    try {
      const backup = { ...data, exportedAt: new Date().toISOString(), version: 1 };
      const json = JSON.stringify(backup, null, 2);
      const filename = `savify_backup_${new Date().toISOString().slice(0, 10)}.json`;
      const uri = (FileSystem.cacheDirectory ?? "") + filename;
      await FileSystem.writeAsStringAsync(uri, json, { encoding: FileSystem.EncodingType.UTF8 });
      await Sharing.shareAsync(uri, { mimeType: "application/json", dialogTitle: "Export Backup", UTI: "public.json" });
    } catch {
      Alert.alert("Backup Failed", "Could not export backup. Please try again.");
    }
  };

  return (
    <>
      <SectionHeader label={t("dataSection")} colors={colors} />
      <SettingCard colors={colors}>
        <SettingRow label={t("exportData")} icon="download" colors={colors} onPress={handleExportData} />
        <Divider colors={colors} />
        <SettingRow label={t("backupRestore")} icon="upload-cloud" colors={colors} onPress={handleBackup} />
      </SettingCard>
    </>
  );
}

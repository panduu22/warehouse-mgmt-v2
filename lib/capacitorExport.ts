"use client";

import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import * as XLSX from "xlsx";

function sanitizeFilename(filename: string): string {
  return filename.replace(/[/\\?%*:|"<>]/g, "_");
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function saveAndShareCacheFile(
  safeName: string,
  base64Data: string,
  dialogTitle: string
): Promise<void> {
  await Filesystem.writeFile({
    path: safeName,
    data: base64Data,
    directory: Directory.Cache,
    recursive: true,
  });

  const { uri } = await Filesystem.getUri({
    path: safeName,
    directory: Directory.Cache,
  });

  try {
    await Share.share({
      title: safeName,
      url: uri,
      dialogTitle,
    });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    if (msg.includes("cancel") || msg.includes("dismiss")) {
      return;
    }
    throw err;
  }
}

/**
 * Exports an XLSX workbook. Uses standard browser download on web, and
 * Capacitor Filesystem + Share on native platforms (Android/iOS).
 */
export async function exportWorkbook(
  wb: XLSX.WorkBook,
  filename: string
): Promise<void> {
  const safeName = sanitizeFilename(filename);

  if (!Capacitor.isNativePlatform()) {
    XLSX.writeFile(wb, safeName);
    return;
  }

  const base64 = XLSX.write(wb, { type: "base64", bookType: "xlsx" }) as string;
  await saveAndShareCacheFile(safeName, base64, "Save or Share Excel Report");
}

/**
 * Exports a CSV string. Uses standard Blob download on web, and
 * Capacitor Filesystem + Share on native platforms (Android/iOS).
 */
export async function exportCsv(
  csvContent: string,
  filename: string
): Promise<void> {
  const safeName = sanitizeFilename(filename);

  if (!Capacitor.isNativePlatform()) {
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = safeName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }

  const base64 = utf8ToBase64(csvContent);
  await saveAndShareCacheFile(safeName, base64, "Save or Share CSV Report");
}

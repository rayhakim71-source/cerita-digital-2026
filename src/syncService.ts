/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// ATURAN BAKU: lihat designSystem. UI harus selalu minimalis, bersih, dan tanpa teks petunjuk.

import { ActivityLog, CMSSettings, Story, StoryStatus } from './types';

const STORAGE_KEY_PENDING_STORIES = 'dsg_pending_story_ids_v1';
const STORAGE_KEY_EDITED_STORIES = 'dsg_edited_story_ids_v1';
const STORAGE_KEY_PENDING_CMS = 'dsg_pending_cms_v1';
const DRIVE_IMAGE_CACHE_PREFIX = 'dsg_drive_img_';

export type RemoteCMSPayload = Partial<CMSSettings> & {
  publicWebAppUrl?: string;
};

export interface SyncActionResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

export function getAppsScriptTemplate(sync?: Partial<CMSSettings['sinkronisasi']>): string {
  const token = sync?.token?.trim() || 'GANTI_DENGAN_TOKEN_AMAN';
  const spreadsheetId = sync?.idSpreadsheet?.trim() || '1LxUk3nvskNh1RzqJBpQDyxHlVBwTr3icsrkwq5AyWQg';
  const driveFolderId = sync?.idFolderDrive?.trim() || 'GANTI_DENGAN_ID_FOLDER_DRIVE';
  const sheetKarya = sync?.namaSheet?.trim() || 'KaryaSiswa';

  return `/**
 * GOOGLE APPS SCRIPT - DIGITAL STORYTELLING GALLERY
 * SMP NEGERI 1 BENGKALIS
 */
const CONFIG = {
  TOKEN: "${token.replace(/"/g, '\\"')}",
  SPREADSHEET_ID: "${spreadsheetId.replace(/"/g, '\\"')}",
  DRIVE_FOLDER_ID: "${driveFolderId.replace(/"/g, '\\"')}",
  SHEET_KARYA: "${sheetKarya.replace(/"/g, '\\"')}",
  SHEET_AUTH: "Autentikasi",
  SHEET_CMS: "PengaturanCMS",
  SHEET_LOGS: "LogAktivitas"
};

const SALT_ADMIN = "dsg_bengkalis_admin_salt_87a";
const SALT_SUPERADMIN = "dsg_bengkalis_superadmin_salt_91b";

/**
 * Trigger otomatis saat siswa mengirim Google Form
 * Pasang di Triggers -> From spreadsheet -> On form submit
 */
function onFormSubmit(e) {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const sheet = getKaryaSheet(ss);
  const rowIdx = e && e.range ? e.range.getRow() : sheet.getLastRow();
  if (rowIdx <= 1) return;

  const row = sheet.getRange(rowIdx, 1, 1, 13).getValues()[0];
  const kode = row[8] || ("ST-" + ("0000" + (rowIdx - 1)).slice(-4));
  const status = row[9] || "Menunggu";
  const namaTampil = row[10] || generateDisplayName(row[1]);
  const videoId = extractYouTubeId(row[5]);
  const hasilCek = row[12] || (videoId ? "Tersedia" : "Format salah");

  sheet.getRange(rowIdx, 9, 1, 5).setValues([[kode, status, namaTampil, row[11] || "", hasilCek]]);
}

function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    const action = params.action || "ping";
    const token = params.token || "";
    const isAdmin = (token && token === CONFIG.TOKEN);

    if (action === "ping") {
      return jsonResponse({ status: "success", message: "pong", authorized: isAdmin });
    }

    if (action === "getStories") {
      const stories = fetchStoriesFromSheet(isAdmin);
      return jsonResponse({ status: "success", data: stories });
    }

    if (action === "getCMS") {
      const cms = fetchCMSFromSheet();
      return jsonResponse({ status: "success", data: cms });
    }

    if (action === "getLogs") {
      if (!isAdmin) return jsonResponse({ status: "error", message: "Invalid token" });
      const logs = fetchLogsFromSheet();
      return jsonResponse({ status: "success", data: logs });
    }

    if (action === "getImage") {
      const fileId = params.fileId;
      if (!fileId) return jsonResponse({ status: "error", message: "fileId required" });
      const file = DriveApp.getFileById(fileId);
      const bytes = file.getBlob().getBytes();
      const base64 = Utilities.base64Encode(bytes);
      const mime = file.getMimeType();
      return jsonResponse({ status: "success", base64: "data:" + mime + ";base64," + base64 });
    }

    return jsonResponse({ status: "error", message: "Unknown action" });
  } catch (err) {
    return jsonResponse({ status: "error", message: err.toString() });
  }
}

function doPost(e) {
  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    const postData = JSON.parse(rawBody);
    const action = postData.action;
    const token = postData.token;

    if (action === "verifyLogin") {
      const role = verifyPasswordAgainstSheet(postData.passwordHash);
      if (role) {
        return jsonResponse({ status: "success", role: role });
      }
      return jsonResponse({ status: "error", message: "Unauthorized" });
    }

    if (!token || token !== CONFIG.TOKEN) {
      return jsonResponse({ status: "error", message: "Invalid token" });
    }

    if (action === "updateStoryStatus") {
      updateStoryStatusInSheet(postData.id, postData.status, postData.catatanGuru, postData.urlYouTube);
      return jsonResponse({ status: "success" });
    }

    if (action === "bulkUpdateStoryStatus") {
      bulkUpdateStatusInSheet(postData.ids || [], postData.status);
      return jsonResponse({ status: "success" });
    }

    if (action === "updateStory") {
      updateStoryInSheet(postData.story);
      return jsonResponse({ status: "success" });
    }

    if (action === "syncStories") {
      const result = syncStoriesInSheet(postData.stories || []);
      return jsonResponse({ status: "success", data: result });
    }

    if (action === "saveCMS") {
      saveCMSToSheet(postData.tab, postData.data, postData.publicWebAppUrl);
      return jsonResponse({ status: "success" });
    }

    if (action === "uploadImage") {
      const folder = DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID);
      const decoded = Utilities.base64Decode(postData.base64Data);
      const blob = Utilities.newBlob(decoded, postData.mimeType, postData.fileName);
      const file = folder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      return jsonResponse({ status: "success", fileId: file.getId(), url: file.getUrl() });
    }

    if (action === "deleteFile") {
      DriveApp.getFileById(postData.fileId).setTrashed(true);
      return jsonResponse({ status: "success" });
    }

    if (action === "changePassword") {
      updatePasswordInSheet(postData.targetRole, postData.newHash);
      return jsonResponse({ status: "success" });
    }

    if (action === "addLog") {
      appendLogToSheet(postData.peran, postData.tindakan);
      return jsonResponse({ status: "success" });
    }

    return jsonResponse({ status: "error", message: "Unknown action" });
  } catch (err) {
    return jsonResponse({ status: "error", message: err.toString() });
  }
}

function getKaryaSheet(ss) {
  let sheet = ss.getSheetByName(CONFIG.SHEET_KARYA)
    || ss.getSheetByName("Form Responses 1")
    || ss.getSheetByName("Form Responses 2")
    || ss.getSheets()[0];

  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.SHEET_KARYA);
  }

  if (sheet.getLastRow() === 0) {
    sheet.appendRow([
      "Timestamp", "Nama", "Kelas", "Judul", "Deskripsi",
      "UrlYouTube", "PesanMoral", "IzinPublikasi",
      "Kode", "Status", "Nama Tampil", "Catatan Guru", "Hasil Cek"
    ]);
  } else if (sheet.getLastColumn() < 13) {
    const extraHeaders = ["Kode", "Status", "Nama Tampil", "Catatan Guru", "Hasil Cek"];
    const currentCols = sheet.getLastColumn();
    for (let c = Math.max(9, currentCols + 1); c <= 13; c++) {
      sheet.getRange(1, c).setValue(extraHeaders[c - 9]);
    }
  }
  return sheet;
}

function getOrCreateSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    if (headers && headers.length > 0) {
      sheet.appendRow(headers);
    }
  }
  return sheet;
}

function fetchStoriesFromSheet(isAdmin) {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const sheet = getKaryaSheet(ss);
  const rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];

  const list = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row[3] && !row[5]) continue;

    const izin = String(row[7] || "Ya").trim() === "Tidak" ? "Tidak" : "Ya";
    const status = String(row[9] || "").trim() || (izin === "Ya" ? "Disetujui" : "Menunggu");
    const id = String(row[8] || "").trim() || ("ST-" + ("0000" + i).slice(-4));
    const nama = String(row[1] || "Siswa");
    const namaTampil = String(row[10] || "").trim() || generateDisplayName(nama);
    const urlYouTube = String(row[5] || "").trim();
    const videoId = extractYouTubeId(urlYouTube);
    const ts = row[0] instanceof Date ? row[0].toISOString() : String(row[0] || "");

    if (!isAdmin && status !== "Disetujui") {
      continue;
    }

    if (!isAdmin) {
      list.push({
        id: id,
        timestamp: ts,
        nama: "",
        namaTampil: namaTampil,
        kelas: String(row[2] || "8A").trim(),
        judul: String(row[3] || ""),
        deskripsi: String(row[4] || ""),
        urlYouTube: urlYouTube,
        videoId: videoId,
        pesanMoral: String(row[6] || ""),
        izinPublikasi: "Ya",
        status: "Disetujui",
        catatanGuru: "",
        hasilCek: "Tersedia"
      });
    } else {
      list.push({
        id: id,
        timestamp: ts,
        nama: nama,
        namaTampil: namaTampil,
        kelas: String(row[2] || "8A").trim(),
        judul: String(row[3] || ""),
        deskripsi: String(row[4] || ""),
        urlYouTube: urlYouTube,
        videoId: videoId,
        pesanMoral: String(row[6] || ""),
        izinPublikasi: izin,
        status: status,
        catatanGuru: String(row[11] || ""),
        hasilCek: String(row[12] || "").trim() || (videoId ? "Tersedia" : "Format salah")
      });
    }
  }
  return list;
}

function findStoryRowIndex(rows, id, urlYouTube) {
  const targetId = String(id || "").trim();
  const targetUrl = String(urlYouTube || "").trim().toLowerCase();

  for (let i = 1; i < rows.length; i++) {
    const rowId = String(rows[i][8] || "").trim();
    if (targetId && rowId === targetId) return i;
  }

  if (targetUrl) {
    for (let i = 1; i < rows.length; i++) {
      const rowUrl = String(rows[i][5] || "").trim().toLowerCase();
      if (rowUrl && rowUrl === targetUrl) return i;
    }
  }

  const m = targetId.match(/^ST-(\\d+)$/i);
  if (m) {
    const idx = parseInt(m[1], 10);
    if (idx >= 1 && idx < rows.length) return idx;
  }

  return -1;
}

function updateStoryStatusInSheet(id, status, catatanGuru, urlYouTube) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
    const sheet = getKaryaSheet(ss);
    const rows = sheet.getDataRange().getValues();
    const idx = findStoryRowIndex(rows, id, urlYouTube);
    if (idx > 0) {
      const rowNum = idx + 1;
      sheet.getRange(rowNum, 9).setValue(id);
      sheet.getRange(rowNum, 10).setValue(status);
      if (catatanGuru !== undefined && catatanGuru !== null) {
        sheet.getRange(rowNum, 12).setValue(catatanGuru);
      }
    }
  } finally {
    lock.releaseLock();
  }
}

function bulkUpdateStatusInSheet(ids, status) {
  if (!ids || !ids.length) return;
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
    const sheet = getKaryaSheet(ss);
    const rows = sheet.getDataRange().getValues();
    for (let k = 0; k < ids.length; k++) {
      const idx = findStoryRowIndex(rows, ids[k], "");
      if (idx > 0) {
        sheet.getRange(idx + 1, 9, 1, 2).setValues([[ids[k], status]]);
      }
    }
  } finally {
    lock.releaseLock();
  }
}

function updateStoryInSheet(story) {
  if (!story) return;
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
    const sheet = getKaryaSheet(ss);
    const rows = sheet.getDataRange().getValues();
    const idx = findStoryRowIndex(rows, story.id, story.urlYouTube);
    const rowData = buildRowArray(story, idx > 0 ? rows[idx] : null);
    if (idx > 0) {
      sheet.getRange(idx + 1, 1, 1, 13).setValues([rowData]);
    } else {
      sheet.appendRow(rowData);
    }
  } finally {
    lock.releaseLock();
  }
}

function syncStoriesInSheet(stories) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
    const sheet = getKaryaSheet(ss);
    const rows = sheet.getDataRange().getValues();
    let updatedCount = 0;

    for (let k = 0; k < stories.length; k++) {
      const story = stories[k];
      if (!story) continue;
      const idx = findStoryRowIndex(rows, story.id, story.urlYouTube);
      const rowData = buildRowArray(story, idx > 0 ? rows[idx] : null);
      if (idx > 0) {
        sheet.getRange(idx + 1, 1, 1, 13).setValues([rowData]);
        rows[idx] = rowData;
      } else {
        sheet.appendRow(rowData);
        rows.push(rowData);
      }
      updatedCount++;
    }
    return { updatedCount: updatedCount };
  } finally {
    lock.releaseLock();
  }
}

function buildRowArray(story, existingRow) {
  const ts = existingRow && existingRow[0] ? existingRow[0] : (story.timestamp || new Date().toISOString());
  const nama = story.nama || (existingRow ? existingRow[1] : "") || "Siswa";
  return [
    ts,
    nama,
    story.kelas || "8A",
    story.judul || "",
    story.deskripsi || "",
    story.urlYouTube || "",
    story.pesanMoral || "",
    story.izinPublikasi || "Ya",
    story.id || "",
    story.status || "Menunggu",
    story.namaTampil || generateDisplayName(nama),
    story.catatanGuru || "",
    story.hasilCek || "Tersedia"
  ];
}

function fetchCMSFromSheet() {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const sheet = ss.getSheetByName(CONFIG.SHEET_CMS);
  if (!sheet) return {};
  const rows = sheet.getDataRange().getValues();
  const cms = {};
  for (let i = 1; i < rows.length; i++) {
    const tab = String(rows[i][0] || "").trim();
    const rawJson = rows[i][1];
    if (!tab || !rawJson || tab === "sinkronisasi") continue;
    try {
      cms[tab] = JSON.parse(rawJson);
    } catch (err) {
      // skip invalid json
    }
  }
  return cms;
}

function saveCMSToSheet(tab, data, publicWebAppUrl) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
    const sheet = getOrCreateSheet(ss, CONFIG.SHEET_CMS, ["Tab", "JSON", "Diperbarui"]);
    const entries = (tab === "all" && data) ? Object.assign({}, data) : (function() {
      const obj = {};
      obj[tab] = data;
      return obj;
    })();

    if (publicWebAppUrl && String(publicWebAppUrl).trim()) {
      entries["publicWebAppUrl"] = String(publicWebAppUrl).trim();
    }

    const nowStr = new Date().toISOString();
    const keys = Object.keys(entries);
    for (let k = 0; k < keys.length; k++) {
      const key = keys[k];
      if (!key || key === "sinkronisasi") continue;
      const rows = sheet.getDataRange().getValues();
      let foundRow = -1;
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]).trim() === key) {
          foundRow = i + 1;
          break;
        }
      }
      const jsonStr = JSON.stringify(entries[key]);
      if (foundRow > 0) {
        sheet.getRange(foundRow, 1, 1, 3).setValues([[key, jsonStr, nowStr]]);
      } else {
        sheet.appendRow([key, jsonStr, nowStr]);
      }
    }
  } finally {
    lock.releaseLock();
  }
}

function getOrInitAuthSheet(ss) {
  const sheet = getOrCreateSheet(ss, CONFIG.SHEET_AUTH, ["Peran", "PasswordHash"]);
  if (sheet.getLastRow() <= 1) {
    sheet.appendRow(["admin", sha256Hex("admin123" + SALT_ADMIN)]);
    sheet.appendRow(["superadmin", sha256Hex("superadmin123" + SALT_SUPERADMIN)]);
  }
  return sheet;
}

function verifyPasswordAgainstSheet(hash) {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const sheet = getOrInitAuthSheet(ss);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][1]).trim() === String(hash || "").trim()) {
      return String(data[i][0]).trim();
    }
  }
  return null;
}

function updatePasswordInSheet(targetRole, newHash) {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const sheet = getOrInitAuthSheet(ss);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).trim() === targetRole) {
      sheet.getRange(i + 1, 2).setValue(newHash);
      return;
    }
  }
  sheet.appendRow([targetRole, newHash]);
}

function appendLogToSheet(peran, tindakan) {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const sheet = getOrCreateSheet(ss, CONFIG.SHEET_LOGS, ["ID", "Waktu", "Peran", "Tindakan"]);
  const now = new Date();
  const formatted = Utilities.formatDate(now, Session.getScriptTimeZone() || "Asia/Jakarta", "yyyy-MM-dd HH:mm:ss");
  sheet.insertRowAfter(1);
  sheet.getRange(2, 1, 1, 4).setValues([["log-" + now.getTime(), formatted, peran, tindakan]]);
}

function fetchLogsFromSheet() {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const sheet = ss.getSheetByName(CONFIG.SHEET_LOGS);
  if (!sheet) return [];
  const rows = sheet.getDataRange().getValues();
  const logs = [];
  const limit = Math.min(rows.length, 201);
  for (let i = 1; i < limit; i++) {
    if (!rows[i][3]) continue;
    logs.push({
      id: String(rows[i][0] || ("log-" + i)),
      waktu: String(rows[i][1] || ""),
      peran: String(rows[i][2] || "Admin"),
      tindakan: String(rows[i][3] || "")
    });
  }
  return logs;
}

function sha256Hex(str) {
  const raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, str, Utilities.Charset.UTF_8);
  return raw.map(function(b) {
    const v = (b < 0) ? b + 256 : b;
    return ("0" + v.toString(16)).slice(-2);
  }).join("");
}

function generateDisplayName(fullName) {
  if (!fullName) return "";
  const parts = String(fullName).trim().split(/\\s+/);
  if (parts.length <= 1) return parts[0];
  return parts[0] + " " + parts[parts.length - 1].charAt(0).toUpperCase() + ".";
}

function extractYouTubeId(url) {
  if (!url) return "";
  const m = String(url).match(/(?:youtube(?:-nocookie)?\\.com\\/(?:watch\\?v=|embed\\/|shorts\\/)|youtu\\.be\\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : "";
}

function jsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
`;
}

export const APPS_SCRIPT_CODE_TEMPLATE = getAppsScriptTemplate();

export function isSyncConfigured(sync?: CMSSettings['sinkronisasi']): boolean {
  return Boolean(sync?.urlWebApp?.trim() && sync?.token?.trim());
}

export function getPendingStoryIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PENDING_STORIES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export function getEditedStoryIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_EDITED_STORIES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export function markStoryEditedLocally(id: string): void {
  try {
    const edited = new Set(getEditedStoryIds());
    edited.add(id);
    localStorage.setItem(STORAGE_KEY_EDITED_STORIES, JSON.stringify(Array.from(edited)));
  } catch {
    // ignore
  }
}

export function markStoryPendingSync(ids: string[]): void {
  try {
    const pending = new Set(getPendingStoryIds());
    const edited = new Set(getEditedStoryIds());
    ids.forEach((id) => {
      pending.add(id);
      edited.add(id);
    });
    localStorage.setItem(STORAGE_KEY_PENDING_STORIES, JSON.stringify(Array.from(pending)));
    localStorage.setItem(STORAGE_KEY_EDITED_STORIES, JSON.stringify(Array.from(edited)));
  } catch {
    // ignore
  }
}

export function clearPendingStoryIds(ids?: string[]): void {
  try {
    if (!ids) {
      localStorage.removeItem(STORAGE_KEY_PENDING_STORIES);
      return;
    }
    const removeSet = new Set(ids);
    const remaining = getPendingStoryIds().filter((id) => !removeSet.has(id));
    localStorage.setItem(STORAGE_KEY_PENDING_STORIES, JSON.stringify(remaining));
  } catch {
    // ignore
  }
}

export function hasPendingCMSSync(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY_PENDING_CMS) === '1';
  } catch {
    return false;
  }
}

export function setPendingCMSSync(pending: boolean): void {
  try {
    if (pending) {
      localStorage.setItem(STORAGE_KEY_PENDING_CMS, '1');
    } else {
      localStorage.removeItem(STORAGE_KEY_PENDING_CMS);
    }
  } catch {
    // ignore
  }
}

async function postToAppsScript<T = unknown>(
  url: string,
  payload: Record<string, unknown>
): Promise<SyncActionResult<T>> {
  if (!url?.trim()) return { ok: false, error: 'URL Web App kosong' };
  try {
    const res = await fetch(url.trim(), {
      method: 'POST',
      mode: 'cors',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const json = await res.json();
    if (json && json.status === 'success') {
      return { ok: true, data: json as T };
    }
    return { ok: false, error: json?.message || 'Gagal memproses' };
  } catch {
    return { ok: false, error: 'Gagal koneksi' };
  }
}

export async function testAppsScriptConnectionDetailed(
  url: string,
  token: string
): Promise<{ ok: boolean; statusText: string }> {
  if (!url?.trim()) return { ok: false, statusText: 'Gagal' };
  try {
    const sep = url.includes('?') ? '&' : '?';
    const testUrl = `${url.trim()}${sep}action=ping&token=${encodeURIComponent((token || '').trim())}`;
    const res = await fetch(testUrl, { method: 'GET', mode: 'cors' });
    if (res.ok) {
      const data = await res.json();
      if (data.status !== 'success') {
        return { ok: false, statusText: 'Gagal' };
      }
      if (token?.trim() && data.authorized === false) {
        return { ok: false, statusText: 'Token salah' };
      }
      return { ok: true, statusText: 'Terhubung' };
    }
  } catch {
    // fallback
  }
  return { ok: false, statusText: 'Gagal' };
}

export async function testAppsScriptConnection(url: string, token: string): Promise<boolean> {
  const res = await testAppsScriptConnectionDetailed(url, token);
  return res.ok;
}

export async function fetchStoriesFromAppsScript(
  url: string,
  token?: string
): Promise<Story[] | null> {
  if (!url?.trim()) return null;
  try {
    const query = token?.trim()
      ? `action=getStories&token=${encodeURIComponent(token.trim())}`
      : 'action=getStories';
    const sep = url.includes('?') ? '&' : '?';
    const res = await fetch(`${url.trim()}${sep}${query}&t=${Date.now()}`, {
      method: 'GET',
      mode: 'cors',
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json?.status === 'success' && Array.isArray(json.data)) {
      return json.data as Story[];
    }
  } catch {
    // ignore
  }
  return null;
}

export async function fetchCMSFromAppsScript(
  url: string
): Promise<RemoteCMSPayload | null> {
  if (!url?.trim()) return null;
  try {
    const sep = url.includes('?') ? '&' : '?';
    const res = await fetch(`${url.trim()}${sep}action=getCMS&t=${Date.now()}`, {
      method: 'GET',
      mode: 'cors',
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json?.status === 'success' && json.data && typeof json.data === 'object') {
      return json.data as RemoteCMSPayload;
    }
  } catch {
    // ignore
  }
  return null;
}

export async function pushStoryStatusToAppsScript(
  url: string,
  token: string,
  id: string,
  status: StoryStatus,
  catatanGuru?: string,
  urlYouTube?: string
): Promise<SyncActionResult> {
  return postToAppsScript(url, {
    action: 'updateStoryStatus',
    token: token.trim(),
    id,
    status,
    catatanGuru,
    urlYouTube,
  });
}

export async function pushBulkStoryStatusToAppsScript(
  url: string,
  token: string,
  ids: string[],
  status: StoryStatus
): Promise<SyncActionResult> {
  return postToAppsScript(url, {
    action: 'bulkUpdateStoryStatus',
    token: token.trim(),
    ids,
    status,
  });
}

export async function pushStoryToAppsScript(
  url: string,
  token: string,
  story: Story
): Promise<SyncActionResult> {
  return postToAppsScript(url, {
    action: 'updateStory',
    token: token.trim(),
    story,
  });
}

export async function pushBatchStoriesToAppsScript(
  url: string,
  token: string,
  stories: Story[]
): Promise<SyncActionResult> {
  if (!stories.length) return { ok: true };
  return postToAppsScript(url, {
    action: 'syncStories',
    token: token.trim(),
    stories,
  });
}

export async function saveCMSToAppsScript(
  url: string,
  token: string,
  tab: string,
  data: unknown,
  publicWebAppUrl?: string
): Promise<SyncActionResult> {
  return postToAppsScript(url, {
    action: 'saveCMS',
    token: token.trim(),
    tab,
    data,
    publicWebAppUrl: publicWebAppUrl || url.trim(),
  });
}

export async function verifyLoginViaAppsScript(
  url: string,
  passwordHash: string
): Promise<'admin' | 'superadmin' | null> {
  const res = await postToAppsScript<{ status: string; role?: 'admin' | 'superadmin' }>(url, {
    action: 'verifyLogin',
    passwordHash,
  });
  if (res.ok && res.data?.role) {
    return res.data.role;
  }
  return null;
}

export async function changePasswordViaAppsScript(
  url: string,
  token: string,
  targetRole: 'admin' | 'superadmin',
  newHash: string
): Promise<boolean> {
  const res = await postToAppsScript(url, {
    action: 'changePassword',
    token: token.trim(),
    targetRole,
    newHash,
  });
  return res.ok;
}

export async function addLogViaAppsScript(
  url: string,
  token: string,
  peran: 'Admin' | 'Superadmin',
  tindakan: string
): Promise<boolean> {
  const res = await postToAppsScript(url, {
    action: 'addLog',
    token: token.trim(),
    peran,
    tindakan,
  });
  return res.ok;
}

export async function fetchLogsViaAppsScript(
  url: string,
  token: string
): Promise<ActivityLog[] | null> {
  if (!url?.trim() || !token?.trim()) return null;
  try {
    const sep = url.includes('?') ? '&' : '?';
    const res = await fetch(
      `${url.trim()}${sep}action=getLogs&token=${encodeURIComponent(token.trim())}&t=${Date.now()}`,
      { method: 'GET', mode: 'cors' }
    );
    if (!res.ok) return null;
    const json = await res.json();
    if (json?.status === 'success' && Array.isArray(json.data)) {
      return json.data as ActivityLog[];
    }
  } catch {
    // ignore
  }
  return null;
}

export async function uploadImageViaAppsScript(
  url: string,
  token: string,
  fileName: string,
  base64Data: string,
  mimeType: string
): Promise<{ fileId: string; url: string } | null> {
  const res = await postToAppsScript<{ fileId?: string; url?: string }>(url, {
    action: 'uploadImage',
    token: token.trim(),
    fileName,
    base64Data,
    mimeType,
  });
  if (res.ok && res.data?.fileId) {
    return { fileId: res.data.fileId, url: res.data.url || '' };
  }
  return null;
}

export async function deleteFileViaAppsScript(
  url: string,
  token: string,
  fileId: string
): Promise<boolean> {
  const res = await postToAppsScript(url, {
    action: 'deleteFile',
    token: token.trim(),
    fileId,
  });
  return res.ok;
}

export async function fetchDriveImageViaAppsScript(
  url: string,
  fileId: string
): Promise<string | null> {
  if (!url?.trim() || !fileId?.trim()) return null;
  const cacheKey = `${DRIVE_IMAGE_CACHE_PREFIX}${fileId}`;
  try {
    const cached = sessionStorage.getItem(cacheKey);
    if (cached) return cached;
  } catch {
    // ignore
  }

  try {
    const sep = url.includes('?') ? '&' : '?';
    const res = await fetch(
      `${url.trim()}${sep}action=getImage&fileId=${encodeURIComponent(fileId)}`,
      { method: 'GET', mode: 'cors' }
    );
    if (!res.ok) return null;
    const json = await res.json();
    if (json?.status === 'success' && typeof json.base64 === 'string') {
      try {
        sessionStorage.setItem(cacheKey, json.base64);
      } catch {
        // ignore quota errors
      }
      return json.base64;
    }
  } catch {
    // ignore
  }
  return null;
}

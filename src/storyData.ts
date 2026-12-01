/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// ATURAN BAKU: lihat designSystem. UI harus selalu minimalis, bersih, dan tanpa teks petunjuk.

import { CheckResult, Story, StoryStatus } from './types';
import { formatDisplayName, extractYouTubeId } from './security';
import { getEditedStoryIds, getPendingStoryIds } from './syncService';

const STORAGE_KEY_STORIES = 'dsg_stories_data_v2';
const DEFAULT_SPREADSHEET_ID = '1LxUk3nvskNh1RzqJBpQDyxHlVBwTr3icsrkwq5AyWQg';

const VALID_STATUSES: StoryStatus[] = [
  'Disetujui',
  'Menunggu',
  'Ditolak',
  'Disembunyikan',
  'Diarsipkan',
];

export const INITIAL_STORIES: Story[] = [
  {
    id: 'ST-0001',
    timestamp: '2026-11-03T13:34:47Z',
    nama: 'GOREL',
    namaTampil: formatDisplayName('GOREL'),
    kelas: '8A',
    judul: 'MALIANG',
    deskripsi: 'MALIANG',
    urlYouTube: 'https://www.youtube.com/watch?v=VA_bQPivusc',
    videoId: extractYouTubeId('https://www.youtube.com/watch?v=VA_bQPivusc') || 'VA_bQPivusc',
    pesanMoral: "DON'T BE GREEDY",
    izinPublikasi: 'Ya',
    status: 'Disetujui',
    catatanGuru: '',
    hasilCek: 'Tersedia',
  },
  {
    id: 'ST-0002',
    timestamp: '2026-11-03T14:20:23Z',
    nama: 'MBUH',
    namaTampil: formatDisplayName('MBUH'),
    kelas: '8B',
    judul: 'MBUH',
    deskripsi: 'MBUH',
    urlYouTube: 'https://www.youtube.com/watch?v=U5D_wmVvfVI',
    videoId: extractYouTubeId('https://www.youtube.com/watch?v=U5D_wmVvfVI') || 'U5D_wmVvfVI',
    pesanMoral: 'MBUH',
    izinPublikasi: 'Ya',
    status: 'Disetujui',
    catatanGuru: '',
    hasilCek: 'Tersedia',
  },
];

export function getStoredStories(): Story[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_STORIES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return INITIAL_STORIES;
}

export function saveStoredStories(stories: Story[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_STORIES, JSON.stringify(stories));
  } catch {
    // ignore
  }
}

function normalizeStatus(rawStatus: string | undefined, izin: 'Ya' | 'Tidak'): StoryStatus {
  const trimmed = (rawStatus || '').trim() as StoryStatus;
  if (VALID_STATUSES.includes(trimmed)) {
    return trimmed;
  }
  return izin === 'Ya' ? 'Disetujui' : 'Menunggu';
}

function normalizeCheckResult(rawCheck: string | undefined, videoId: string): CheckResult {
  const trimmed = (rawCheck || '').trim() as CheckResult;
  if (trimmed === 'Tersedia' || trimmed === 'Tidak tersedia' || trimmed === 'Format salah') {
    return trimmed;
  }
  return videoId ? 'Tersedia' : 'Format salah';
}

/**
 * Fetch live Google Sheets CSV and merge safely without overwriting pending/local edits.
 * Supports both raw 8-column Form Responses (A-H) and extended 13-column synced sheets (A-M).
 */
export async function fetchLiveGoogleSheetStories(spreadsheetId?: string): Promise<Story[]> {
  try {
    const targetSheetId = (spreadsheetId || DEFAULT_SPREADSHEET_ID).trim();
    const csvUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(targetSheetId)}/gviz/tq?tqx=out:csv&t=${Date.now()}`;
    const res = await fetch(csvUrl);
    if (!res.ok) return getStoredStories();
    const csvText = await res.text();
    const rows = parseCSV(csvText);
    if (rows.length <= 1) return getStoredStories();

    const existingStories = getStoredStories();
    const pendingSet = new Set(getPendingStoryIds());
    const editedSet = new Set(getEditedStoryIds());

    const existingById = new Map(existingStories.map((s) => [s.id, s]));
    const existingByUrl = new Map(
      existingStories.map((s) => [s.urlYouTube.trim().toLowerCase(), s])
    );

    const mergedStories: Story[] = [];
    const seenIds = new Set<string>();

    for (let i = 1; i < rows.length; i++) {
      const cols = rows[i];
      if (cols.length < 6) continue;

      const timestamp = cols[0] || new Date().toISOString();
      const nama = cols[1] || 'Siswa';
      const kelas = (cols[2] || '8A').trim().toUpperCase();
      const judul = cols[3] || 'Tanpa Judul';
      const deskripsi = cols[4] || '';
      const urlYouTube = (cols[5] || '').trim();
      const pesanMoral = cols[6] || '';
      const izinPublikasi = ((cols[7] || 'Ya').trim() === 'Tidak' ? 'Tidak' : 'Ya') as 'Ya' | 'Tidak';

      if (!urlYouTube && !cols[3]) continue;

      const sheetKode = (cols[8] || '').trim();
      const sheetStatus = (cols[9] || '').trim();
      const sheetNamaTampil = (cols[10] || '').trim();
      const sheetCatatanGuru = cols[11] || '';
      const sheetHasilCek = (cols[12] || '').trim();

      const fallbackId = `ST-${String(i).padStart(4, '0')}`;
      const id = sheetKode || fallbackId;
      const videoId = extractYouTubeId(urlYouTube) || '';

      const existing =
        (sheetKode ? existingById.get(sheetKode) : undefined) ||
        existingByUrl.get(urlYouTube.toLowerCase()) ||
        existingById.get(fallbackId);

      if (existing) {
        seenIds.add(existing.id);
        const hasSheetExtendedCols = Boolean(sheetStatus || sheetKode);
        const isProtectedLocal = pendingSet.has(existing.id) || (editedSet.has(existing.id) && !hasSheetExtendedCols);

        if (isProtectedLocal) {
          mergedStories.push(existing);
        } else {
          mergedStories.push({
            ...existing,
            id: sheetKode || existing.id,
            timestamp: timestamp || existing.timestamp,
            nama: nama || existing.nama,
            namaTampil: sheetNamaTampil || formatDisplayName(nama || existing.nama),
            kelas: kelas || existing.kelas,
            judul: judul || existing.judul,
            deskripsi: deskripsi !== undefined ? deskripsi : existing.deskripsi,
            urlYouTube: urlYouTube || existing.urlYouTube,
            videoId: videoId || existing.videoId,
            pesanMoral: pesanMoral !== undefined ? pesanMoral : existing.pesanMoral,
            izinPublikasi,
            status: sheetStatus ? normalizeStatus(sheetStatus, izinPublikasi) : existing.status,
            catatanGuru: cols.length >= 12 ? sheetCatatanGuru : existing.catatanGuru,
            hasilCek: sheetHasilCek ? normalizeCheckResult(sheetHasilCek, videoId) : existing.hasilCek,
          });
        }
      } else {
        seenIds.add(id);
        mergedStories.push({
          id,
          timestamp,
          nama,
          namaTampil: sheetNamaTampil || formatDisplayName(nama),
          kelas,
          judul,
          deskripsi,
          urlYouTube,
          videoId,
          pesanMoral,
          izinPublikasi,
          status: normalizeStatus(sheetStatus, izinPublikasi),
          catatanGuru: sheetCatatanGuru,
          hasilCek: normalizeCheckResult(sheetHasilCek, videoId),
        });
      }
    }

    // Preserve any pending local stories that aren't in the sheet yet
    for (const localStory of existingStories) {
      if (!seenIds.has(localStory.id) && pendingSet.has(localStory.id)) {
        mergedStories.push(localStory);
      }
    }

    if (mergedStories.length > 0) {
      saveStoredStories(mergedStories);
      return mergedStories;
    }
  } catch {
    // fallback to local stored
  }
  return getStoredStories();
}

export function mergeRemoteStoriesWithLocal(
  remoteStories: Story[],
  localStories: Story[],
  isAdminFetch: boolean
): Story[] {
  const pendingSet = new Set(getPendingStoryIds());

  if (!isAdminFetch) {
    // Public fetch only receives approved stories without private fields.
    // If local browser has pending admin edits, keep local list merged with approved remote items.
    if (pendingSet.size === 0 && localStories.length === 0) {
      return remoteStories;
    }
    const localMap = new Map(localStories.map((s) => [s.id, s]));
    const result: Story[] = [];
    const seen = new Set<string>();

    for (const r of remoteStories) {
      const localMatch = localMap.get(r.id);
      if (localMatch && pendingSet.has(localMatch.id)) {
        result.push(localMatch);
      } else if (localMatch) {
        result.push({
          ...localMatch,
          ...r,
          nama: localMatch.nama || r.nama,
          catatanGuru: localMatch.catatanGuru || r.catatanGuru,
        });
      } else {
        result.push(r);
      }
      seen.add(r.id);
    }

    for (const l of localStories) {
      if (!seen.has(l.id)) {
        result.push(l);
      }
    }
    return result;
  }

  // Admin fetch: remote is authoritative except for unsynced local changes in pendingSet
  const localMap = new Map(localStories.map((s) => [s.id, s]));
  const merged: Story[] = [];
  const seen = new Set<string>();

  for (const remote of remoteStories) {
    const local = localMap.get(remote.id);
    if (local && pendingSet.has(local.id)) {
      merged.push(local);
    } else {
      merged.push(remote);
    }
    seen.add(remote.id);
  }

  for (const local of localStories) {
    if (!seen.has(local.id) && pendingSet.has(local.id)) {
      merged.push(local);
    }
  }

  saveStoredStories(merged);
  return merged;
}

export function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let currentVal = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        currentVal += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      row.push(currentVal.trim());
      currentVal = '';
    } else if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') {
        i++;
      }
      row.push(currentVal.trim());
      if (row.some((cell) => cell !== '')) {
        rows.push(row);
      }
      row = [];
      currentVal = '';
    } else {
      currentVal += char;
    }
  }

  if (currentVal.length > 0 || row.length > 0) {
    row.push(currentVal.trim());
    if (row.some((cell) => cell !== '')) {
      rows.push(row);
    }
  }

  return rows;
}

export function getPublicStories(allStories: Story[]): Story[] {
  return allStories
    .filter((s) => s.status === 'Disetujui')
    .map((s) => ({
      ...s,
      nama: '',
      catatanGuru: '',
      izinPublikasi: 'Ya',
      hasilCek: 'Tersedia',
    }));
}

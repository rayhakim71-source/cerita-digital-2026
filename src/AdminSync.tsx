/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// ATURAN BAKU: lihat designSystem. UI harus selalu minimalis, bersih, dan tanpa teks petunjuk.

import React, { useState, useEffect, useMemo } from 'react';
import { CMSSettings } from './types';
import { getAppsScriptTemplate, testAppsScriptConnectionDetailed } from './syncService';
import { AutoExpandingTextarea } from './AutoExpandingTextarea';

interface AdminSyncProps {
  cms: CMSSettings;
  storyCount: number;
  isSyncing: boolean;
  pendingStoryCount: number;
  hasPendingCMS: boolean;
  onSaveSync: (syncSettings: CMSSettings['sinkronisasi']) => void;
  onSyncNow: (overrideSync?: CMSSettings['sinkronisasi']) => Promise<void>;
  onPushAllToRemote: (overrideSync?: CMSSettings['sinkronisasi']) => Promise<void>;
  onPullAllFromRemote: (overrideSync?: CMSSettings['sinkronisasi']) => Promise<void>;
  onPushStoriesToRemote: (overrideSync?: CMSSettings['sinkronisasi']) => Promise<void>;
  onPullStoriesFromRemote: (overrideSync?: CMSSettings['sinkronisasi']) => Promise<void>;
  onPushCMSToRemote: (overrideSync?: CMSSettings['sinkronisasi']) => Promise<void>;
  onPullCMSFromRemote: (overrideSync?: CMSSettings['sinkronisasi']) => Promise<void>;
  onSuccessToast: (msg: string) => void;
}

export const AdminSync: React.FC<AdminSyncProps> = ({
  cms,
  storyCount,
  isSyncing,
  pendingStoryCount,
  hasPendingCMS,
  onSaveSync,
  onSyncNow,
  onPushAllToRemote,
  onPullAllFromRemote,
  onPushStoriesToRemote,
  onPullStoriesFromRemote,
  onPushCMSToRemote,
  onPullCMSFromRemote,
  onSuccessToast,
}) => {
  const [form, setForm] = useState<CMSSettings['sinkronisasi']>(cms.sinkronisasi);
  const [connStatus, setConnStatus] = useState<string | null>(null);
  const [isTesting, setIsTesting] = useState(false);

  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      terakhirSinkron: cms.sinkronisasi.terakhirSinkron,
    }));
  }, [cms.sinkronisasi.terakhirSinkron]);

  const totalPending = pendingStoryCount + (hasPendingCMS ? 1 : 0);

  const normalizeForm = (raw: CMSSettings['sinkronisasi']): CMSSettings['sinkronisasi'] => ({
    ...raw,
    urlWebApp: raw.urlWebApp.trim(),
    token: raw.token.trim(),
    idFolderDrive: raw.idFolderDrive.trim(),
    idSpreadsheet: raw.idSpreadsheet.trim(),
    namaSheet: raw.namaSheet.trim() || 'KaryaSiswa',
  });

  const scriptTemplate = useMemo(() => getAppsScriptTemplate(form), [form]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(scriptTemplate);
      onSuccessToast('Berhasil disalin');
    } catch {
      // fallback
    }
  };

  const handleTestConnection = async () => {
    const cleaned = normalizeForm(form);
    setForm(cleaned);
    setIsTesting(true);
    setConnStatus(null);
    const res = await testAppsScriptConnectionDetailed(cleaned.urlWebApp, cleaned.token);
    setIsTesting(false);
    setConnStatus(res.statusText);
  };

  const handleSave = () => {
    const cleaned = normalizeForm(form);
    setForm(cleaned);
    onSaveSync(cleaned);
    onSuccessToast('Berhasil disimpan');
  };

  const saveIfNeededAndRun = (fn: (syncCfg: CMSSettings['sinkronisasi']) => Promise<void>) => {
    const cleaned = normalizeForm(form);
    setForm(cleaned);
    if (JSON.stringify(cleaned) !== JSON.stringify(cms.sinkronisasi)) {
      onSaveSync(cleaned);
    }
    fn(cleaned);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#F5F1E8]">
        Sinkronisasi
      </h1>

      <section className="bg-[#1A1A22] border border-[#34343F] rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#34343F] pb-4">
          <h2 className="font-serif text-lg font-bold text-[#F5F1E8]">
            Semua Data
          </h2>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="text-[#B8B2A5]">
              {form.terakhirSinkron ? `Terakhir: ${form.terakhirSinkron}` : 'Belum pernah sinkron'}
            </span>
            <span className={totalPending > 0 ? 'text-[#E8B04A] font-semibold' : 'text-[#B8B2A5]'}>
              {totalPending > 0 ? `${totalPending} belum sinkron` : 'Tersinkron'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            disabled={isSyncing}
            onClick={() => saveIfNeededAndRun(onPushAllToRemote)}
            className="h-11 px-4 rounded-lg bg-[#E8B04A] text-[#0F0F14] text-sm font-semibold hover:opacity-90 transition-all disabled:opacity-40"
          >
            {isSyncing ? 'Menyimpan...' : 'Simpan Semua'}
          </button>

          <button
            type="button"
            disabled={isSyncing}
            onClick={() => saveIfNeededAndRun(onSyncNow)}
            className="h-11 px-4 rounded-lg bg-[#24242E] hover:bg-[#34343F] border border-[#34343F] text-sm font-semibold text-[#E8B04A] transition-colors disabled:opacity-40"
          >
            {isSyncing ? 'Menyinkronkan...' : 'Sinkronkan'}
          </button>

          <button
            type="button"
            disabled={isSyncing}
            onClick={() => saveIfNeededAndRun(onPullAllFromRemote)}
            className="h-11 px-4 rounded-lg bg-[#24242E] hover:bg-[#34343F] border border-[#34343F] text-sm font-semibold text-[#F5F1E8] transition-colors disabled:opacity-40"
          >
            Ambil Data
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          <div className="bg-[#24242E] border border-[#34343F] rounded-xl p-4 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#F5F1E8]">
                  Karya Siswa
                </h3>
                <div className="text-xs text-[#B8B2A5] mt-0.5">
                  {storyCount} karya &bull; {form.namaSheet || 'KaryaSiswa'}
                </div>
              </div>
              <span
                className={`text-xs font-medium ${
                  pendingStoryCount > 0 ? 'text-[#E8B04A]' : 'text-[#B8B2A5]'
                }`}
              >
                {pendingStoryCount > 0 ? `${pendingStoryCount} belum sinkron` : 'Tersinkron'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => saveIfNeededAndRun(onPushStoriesToRemote)}
                className="h-10 px-3 rounded-lg bg-[#1A1A22] hover:bg-[#34343F] border border-[#34343F] text-xs font-semibold text-[#F5F1E8] transition-colors disabled:opacity-40"
              >
                Simpan Karya
              </button>
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => saveIfNeededAndRun(onPullStoriesFromRemote)}
                className="h-10 px-3 rounded-lg bg-[#1A1A22] hover:bg-[#34343F] border border-[#34343F] text-xs font-semibold text-[#E8B04A] transition-colors disabled:opacity-40"
              >
                Ambil Karya
              </button>
            </div>
          </div>

          <div className="bg-[#24242E] border border-[#34343F] rounded-xl p-4 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#F5F1E8]">
                  CMS &amp; Footer
                </h3>
                <div className="text-xs text-[#B8B2A5] mt-0.5">
                  PengaturanCMS
                </div>
              </div>
              <span
                className={`text-xs font-medium ${
                  hasPendingCMS ? 'text-[#E8B04A]' : 'text-[#B8B2A5]'
                }`}
              >
                {hasPendingCMS ? 'Belum sinkron' : 'Tersinkron'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => saveIfNeededAndRun(onPushCMSToRemote)}
                className="h-10 px-3 rounded-lg bg-[#1A1A22] hover:bg-[#34343F] border border-[#34343F] text-xs font-semibold text-[#F5F1E8] transition-colors disabled:opacity-40"
              >
                Simpan CMS
              </button>
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => saveIfNeededAndRun(onPullCMSFromRemote)}
                className="h-10 px-3 rounded-lg bg-[#1A1A22] hover:bg-[#34343F] border border-[#34343F] text-xs font-semibold text-[#E8B04A] transition-colors disabled:opacity-40"
              >
                Ambil CMS
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#1A1A22] border border-[#34343F] rounded-xl p-5 sm:p-6 space-y-4">
        <h2 className="font-serif text-lg font-bold text-[#F5F1E8] border-b border-[#34343F] pb-3">
          Pengaturan Koneksi
        </h2>

        <div>
          <label className="block text-xs font-medium text-[#F5F1E8] mb-1">
            URL Web App
          </label>
          <input
            type="text"
            value={form.urlWebApp}
            onChange={(e) => {
              setForm({ ...form, urlWebApp: e.target.value });
              setConnStatus(null);
            }}
            placeholder="https://script.google.com/macros/s/..."
            className="w-full h-11 px-3 rounded-lg bg-[#24242E] text-[#F5F1E8] border border-[#34343F] focus:border-[#E8B04A] focus:outline-none text-base"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#F5F1E8] mb-1">
            Token
          </label>
          <input
            type="password"
            value={form.token}
            onChange={(e) => {
              setForm({ ...form, token: e.target.value });
              setConnStatus(null);
            }}
            className="w-full h-11 px-3 rounded-lg bg-[#24242E] text-[#F5F1E8] border border-[#34343F] focus:border-[#E8B04A] focus:outline-none text-base"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#F5F1E8] mb-1">
              ID Folder Drive
            </label>
            <input
              type="text"
              value={form.idFolderDrive}
              onChange={(e) => setForm({ ...form, idFolderDrive: e.target.value })}
              className="w-full h-11 px-3 rounded-lg bg-[#24242E] text-[#F5F1E8] border border-[#34343F] focus:border-[#E8B04A] focus:outline-none text-base"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#F5F1E8] mb-1">
              ID Spreadsheet
            </label>
            <input
              type="text"
              value={form.idSpreadsheet}
              onChange={(e) => setForm({ ...form, idSpreadsheet: e.target.value })}
              className="w-full h-11 px-3 rounded-lg bg-[#24242E] text-[#F5F1E8] border border-[#34343F] focus:border-[#E8B04A] focus:outline-none text-base"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#F5F1E8] mb-1">
              Nama Sheet
            </label>
            <input
              type="text"
              value={form.namaSheet}
              onChange={(e) => setForm({ ...form, namaSheet: e.target.value })}
              placeholder="KaryaSiswa"
              className="w-full h-11 px-3 rounded-lg bg-[#24242E] text-[#F5F1E8] border border-[#34343F] focus:border-[#E8B04A] focus:outline-none text-base"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-[#34343F] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={isTesting || !form.urlWebApp.trim()}
              onClick={handleTestConnection}
              className="h-10 px-4 rounded-lg bg-[#24242E] hover:bg-[#34343F] border border-[#34343F] text-xs font-semibold text-[#F5F1E8] transition-colors disabled:opacity-40"
            >
              {isTesting ? 'Menguji...' : 'Uji Koneksi'}
            </button>

            {connStatus && (
              <span
                className={`text-sm font-medium ${
                  connStatus === 'Terhubung' ? 'text-[#E8B04A]' : 'text-[#D9534F]'
                }`}
              >
                {connStatus}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={isSyncing}
            onClick={handleSave}
            className="h-10 px-6 rounded-lg bg-[#E8B04A] text-[#0F0F14] text-sm font-semibold hover:opacity-90 disabled:opacity-40 transition-all"
          >
            Simpan
          </button>
        </div>
      </section>

      <section className="bg-[#1A1A22] border border-[#34343F] rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-sm font-semibold text-[#F5F1E8]">
            Kode Google Apps Script
          </label>
          <button
            type="button"
            onClick={handleCopyCode}
            className="h-9 px-4 rounded-lg bg-[#24242E] hover:bg-[#34343F] border border-[#34343F] text-xs font-semibold text-[#F5F1E8] transition-colors"
          >
            Salin Kode
          </button>
        </div>

        <AutoExpandingTextarea
          value={scriptTemplate}
          onValueChange={() => {}}
          readOnly
          minRows={10}
          className="font-mono text-xs bg-[#0F0F14] text-[#E8B04A] border-[#34343F]"
        />
      </section>
    </div>
  );
};

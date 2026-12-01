/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// ATURAN BAKU: lihat designSystem. UI harus selalu minimalis, bersih, dan tanpa teks petunjuk.

import React, { useState, useRef, useEffect } from 'react';
import { ImageSource } from './types';
import { Trash2 } from 'lucide-react';
import { getStoredCMS } from './cmsData';
import {
  deleteFileViaAppsScript,
  fetchDriveImageViaAppsScript,
  isSyncConfigured,
  uploadImageViaAppsScript,
} from './syncService';

interface ImageFieldUploaderProps {
  label: string;
  value: ImageSource;
  onChange: (newValue: ImageSource) => void;
  required?: boolean;
}

export const ImageFieldUploader: React.FC<ImageFieldUploaderProps> = ({
  label,
  value,
  onChange,
  required = false,
}) => {
  const [activeTab, setActiveTab] = useState<'Unggah' | 'Tautan'>(value.tipe === 'drive' ? 'Unggah' : 'Tautan');
  const [isUploading, setIsUploading] = useState(false);
  const [previewSrc, setPreviewSrc] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    const raw = value.nilai || '';
    if (!raw) {
      setPreviewSrc('');
      return;
    }
    if (raw.startsWith('http') || raw.startsWith('data:') || raw.startsWith('/')) {
      setPreviewSrc(raw);
      return;
    }
    const fileId = raw.startsWith('drive:') ? raw.slice(6) : raw;
    const sync = getStoredCMS().sinkronisasi;
    if (sync?.urlWebApp) {
      fetchDriveImageViaAppsScript(sync.urlWebApp, fileId).then((b64) => {
        if (active) {
          setPreviewSrc(b64 || `https://drive.google.com/thumbnail?id=${fileId}&sz=w1600`);
        }
      });
    } else {
      setPreviewSrc(`https://drive.google.com/thumbnail?id=${fileId}&sz=w1600`);
    }
    return () => {
      active = false;
    };
  }, [value.nilai]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      return;
    }

    setIsUploading(true);
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      const sync = getStoredCMS().sinkronisasi;

      if (isSyncConfigured(sync) && sync.idFolderDrive?.trim() && navigator.onLine) {
        const base64Only = dataUrl.split(',')[1] || '';
        const uploaded = await uploadImageViaAppsScript(
          sync.urlWebApp,
          sync.token,
          file.name,
          base64Only,
          file.type
        );
        if (uploaded?.fileId) {
          setIsUploading(false);
          onChange({ tipe: 'drive', nilai: `drive:${uploaded.fileId}` });
          return;
        }
      }

      setIsUploading(false);
      onChange({ tipe: 'drive', nilai: dataUrl });
    };
    reader.onerror = () => {
      setIsUploading(false);
    };
    reader.readAsDataURL(file);
  };

  const handleClear = async () => {
    const raw = value.nilai || '';
    if (raw.startsWith('drive:')) {
      const fileId = raw.slice(6);
      const sync = getStoredCMS().sinkronisasi;
      if (isSyncConfigured(sync) && navigator.onLine) {
        await deleteFileViaAppsScript(sync.urlWebApp, sync.token, fileId);
      }
    }
    onChange({ tipe: activeTab === 'Unggah' ? 'drive' : 'tautan', nilai: '' });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-2">
      <div className="text-sm font-medium text-[#F5F1E8]">
        {label} {required && <span className="text-[#D9534F]">*</span>}
      </div>

      <div className="flex border-b border-[#34343F] mb-3">
        <button
          type="button"
          onClick={() => setActiveTab('Unggah')}
          className={`pb-2 px-3 text-sm font-medium transition-colors ${
            activeTab === 'Unggah'
              ? 'text-[#E8B04A] border-b-2 border-[#E8B04A]'
              : 'text-[#B8B2A5] hover:text-[#F5F1E8]'
          }`}
        >
          Unggah
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('Tautan')}
          className={`pb-2 px-3 text-sm font-medium transition-colors ${
            activeTab === 'Tautan'
              ? 'text-[#E8B04A] border-b-2 border-[#E8B04A]'
              : 'text-[#B8B2A5] hover:text-[#F5F1E8]'
          }`}
        >
          Tautan
        </button>
      </div>

      {activeTab === 'Unggah' ? (
        <div className="flex items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="h-10 px-4 bg-[#24242E] hover:bg-[#34343F] border border-[#34343F] rounded-lg text-sm font-medium text-[#F5F1E8] transition-colors flex items-center justify-center min-w-[120px]"
          >
            {isUploading ? (
              <div className="w-4 h-4 border-2 border-[#E8B04A] border-t-transparent rounded-full animate-spin" />
            ) : (
              'Pilih Gambar'
            )}
          </button>
        </div>
      ) : (
        <div>
          <input
            type="text"
            value={value.nilai}
            onChange={(e) => onChange({ tipe: 'tautan', nilai: e.target.value })}
            placeholder="https://images.unsplash.com/..."
            className="w-full h-11 px-3 rounded-lg bg-[#24242E] text-[#F5F1E8] border border-[#34343F] focus:border-[#E8B04A] focus:outline-none text-base"
          />
        </div>
      )}

      {value.nilai ? (
        <div className="flex items-center gap-3 pt-2">
          <div className="w-24 h-16 rounded-md bg-[#24242E] border border-[#34343F] overflow-hidden flex items-center justify-center shrink-0">
            {previewSrc ? (
              <img
                src={previewSrc}
                alt=""
                className="w-full h-full object-cover"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = 'none';
                }}
              />
            ) : null}
          </div>
          <button
            type="button"
            onClick={handleClear}
            aria-label="Hapus Gambar"
            className="h-9 px-3 rounded-md border border-[#34343F] hover:bg-[#D9534F] hover:text-white text-[#B8B2A5] transition-colors flex items-center gap-1.5 text-xs font-medium"
          >
            <Trash2 className="w-4 h-4" />
            Hapus Gambar
          </button>
        </div>
      ) : null}
    </div>
  );
};

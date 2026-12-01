/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// ATURAN BAKU: lihat designSystem. UI harus selalu minimalis, bersih, dan tanpa teks petunjuk.

import { useState, useEffect, useMemo, useCallback } from 'react';
import { CMSSettings, Story, StoryStatus, UserRole, ActivityLog } from './types';
import {
  getStoredStories,
  saveStoredStories,
  getPublicStories,
  fetchLiveGoogleSheetStories,
  mergeRemoteStoriesWithLocal,
} from './storyData';
import {
  getStoredCMS,
  saveStoredCMS,
  mergeRemoteCMSWithLocal,
  fetchLiveGoogleSheetCMS,
} from './cmsData';
import { getCurrentSession, clearSession, refreshActivity } from './authData';
import { getStoredLogs, addActivityLog } from './activityLogs';
import {
  isSyncConfigured,
  getPendingStoryIds,
  markStoryPendingSync,
  clearPendingStoryIds,
  hasPendingCMSSync,
  setPendingCMSSync,
  fetchStoriesFromAppsScript,
  fetchCMSFromAppsScript,
  fetchLogsViaAppsScript,
  pushStoryStatusToAppsScript,
  pushBulkStoryStatusToAppsScript,
  pushStoryToAppsScript,
  pushBatchStoriesToAppsScript,
  saveCMSToAppsScript,
  addLogViaAppsScript,
} from './syncService';

// Common Components
import { Header } from './Header';
import { Footer } from './Footer';
import { Toast } from './Toast';
import { LoginModal } from './LoginModal';
import { MobileSidebarTrigger } from './MobileSidebarTrigger';
import { MobileSidebar } from './MobileSidebar';

// Public Pages
import { HomePage } from './HomePage';
import { GalleryPage } from './GalleryPage';
import { StoryDetailPage } from './StoryDetailPage';
import { AboutPage } from './AboutPage';
import { NotFoundPage } from './NotFoundPage';

// Admin Pages
import { AdminLayout } from './AdminLayout';
import { AdminDashboard } from './AdminDashboard';
import { AdminApprovals } from './AdminApprovals';
import { AdminAllStories } from './AdminAllStories';
import { AdminNeedsReview } from './AdminNeedsReview';
import { AdminRecap } from './AdminRecap';
import { AdminPassword } from './AdminPassword';
import { AdminCMS } from './AdminCMS';
import { AdminSync } from './AdminSync';
import { AdminLogs } from './AdminLogs';
import { AdminFirebaseTab } from './AdminFirebaseTab';

export default function App() {
  const [cms, setCms] = useState<CMSSettings>(getStoredCMS);
  const [stories, setStories] = useState<Story[]>(getStoredStories);
  const [logs, setLogs] = useState<ActivityLog[]>(getStoredLogs);

  const [role, setRole] = useState<UserRole>(getCurrentSession);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'success' | 'error'>('success');

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  const [pendingStoryIds, setPendingStoryIds] = useState<string[]>(getPendingStoryIds);
  const [hasPendingCMS, setHasPendingCMS] = useState<boolean>(hasPendingCMSSync);
  const [isSyncing, setIsSyncing] = useState(false);

  const [currentHash, setCurrentHash] = useState<string>(() => {
    return window.location.hash || '#/';
  });

  const pendingSyncCount = pendingStoryIds.length + (hasPendingCMS ? 1 : 0);
  const isSyncConnected = isSyncConfigured(cms.sinkronisasi);

  const refreshPendingState = useCallback(() => {
    setPendingStoryIds(getPendingStoryIds());
    setHasPendingCMS(hasPendingCMSSync());
  }, []);

  const showToast = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToastType(type);
    setToastMessage(msg);
  }, []);

  const stampLastSynced = useCallback((baseCms: CMSSettings) => {
    const nowStr = new Date().toLocaleString('id-ID');
    const nextCms: CMSSettings = {
      ...baseCms,
      sinkronisasi: {
        ...baseCms.sinkronisasi,
        terakhirSinkron: nowStr,
      },
    };
    setCms(nextCms);
    saveStoredCMS(nextCms);
    return nextCms;
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const initCms = getStoredCMS();
    const initRole = getCurrentSession();
    const syncCfg = initCms.sinkronisasi;

    const loadInitialRemoteData = async () => {
      if (!navigator.onLine) {
        refreshPendingState();
        return;
      }

      if (syncCfg?.urlWebApp?.trim()) {
        const isAdminFetch = initRole !== 'publik' && Boolean(syncCfg.token?.trim());
        const [remoteStories, remoteCms, remoteLogs] = await Promise.all([
          fetchStoriesFromAppsScript(
            syncCfg.urlWebApp,
            isAdminFetch ? syncCfg.token : undefined
          ),
          fetchCMSFromAppsScript(syncCfg.urlWebApp),
          isAdminFetch ? fetchLogsViaAppsScript(syncCfg.urlWebApp, syncCfg.token) : Promise.resolve(null),
        ]);

        if (remoteCms && Object.keys(remoteCms).length > 0 && !hasPendingCMSSync()) {
          const mergedCms = mergeRemoteCMSWithLocal(initCms, remoteCms);
          setCms(mergedCms);
        } else if (!hasPendingCMSSync()) {
          const sheetCms = await fetchLiveGoogleSheetCMS(syncCfg.idSpreadsheet);
          if (sheetCms) {
            setCms(mergeRemoteCMSWithLocal(initCms, sheetCms));
          }
        }

        if (remoteStories && remoteStories.length > 0) {
          const merged = mergeRemoteStoriesWithLocal(remoteStories, getStoredStories(), isAdminFetch);
          setStories(merged);
        } else {
          const liveStories = await fetchLiveGoogleSheetStories(syncCfg.idSpreadsheet);
          if (liveStories && liveStories.length > 0) {
            setStories(liveStories);
          }
        }

        if (remoteLogs && remoteLogs.length > 0) {
          setLogs(remoteLogs);
        }
      } else {
        // Cross-device read from Google Sheet CSV (both KaryaSiswa and PengaturanCMS)
        const [liveStories, sheetCms] = await Promise.all([
          fetchLiveGoogleSheetStories(syncCfg?.idSpreadsheet),
          fetchLiveGoogleSheetCMS(syncCfg?.idSpreadsheet),
        ]);

        if (sheetCms && !hasPendingCMSSync()) {
          const mergedCms = mergeRemoteCMSWithLocal(initCms, sheetCms);
          setCms(mergedCms);

          // If PengaturanCMS revealed publicWebAppUrl and we didn't have it, fetch real-time CMS/stories
          if (mergedCms.sinkronisasi.urlWebApp?.trim()) {
            const [rtStories, rtCms] = await Promise.all([
              fetchStoriesFromAppsScript(mergedCms.sinkronisasi.urlWebApp),
              fetchCMSFromAppsScript(mergedCms.sinkronisasi.urlWebApp),
            ]);
            if (rtCms && Object.keys(rtCms).length > 0 && !hasPendingCMSSync()) {
              setCms(mergeRemoteCMSWithLocal(mergedCms, rtCms));
            }
            if (rtStories && rtStories.length > 0) {
              setStories(mergeRemoteStoriesWithLocal(rtStories, getStoredStories(), false));
              refreshPendingState();
              return;
            }
          }
        }

        if (liveStories && liveStories.length > 0) {
          setStories(liveStories);
        }
      }
      refreshPendingState();
    };

    loadInitialRemoteData();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refreshPendingState]);

  useEffect(() => {
    const handleHashChange = () => {
      setCurrentHash(window.location.hash || '#/');
      setRole(getCurrentSession());
      refreshActivity();
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    if (cms.identitas.seoJudul) {
      document.title = cms.identitas.seoJudul;
    }
    const metaRobots = document.getElementById('meta-robots');
    if (metaRobots) {
      metaRobots.setAttribute(
        'content',
        cms.fitur.pengindeksanMesinPencari ? 'index, follow' : 'noindex, nofollow'
      );
    }
  }, [cms]);

  useEffect(() => {
    const interval = setInterval(() => {
      const activeRole = getCurrentSession();
      if (activeRole !== role) {
        setRole(activeRole);
        if (activeRole === 'publik' && currentHash.startsWith('#/admin')) {
          window.location.hash = '#/';
        }
      }
    }, 60000);
    return () => clearInterval(interval);
  }, [role, currentHash]);

  const navigate = useCallback((path: string) => {
    window.location.hash = path;
    setCurrentHash(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    refreshActivity();
  }, []);

  const reportServerError = useCallback(
    (err?: string) => {
      if (err === 'Invalid token') {
        showToast('Token salah', 'error');
      } else {
        showToast('Gagal simpan ke server', 'error');
      }
    },
    [showToast]
  );

  const handlePushAllStories = useCallback(
    async (overrideSync?: CMSSettings['sinkronisasi']) => {
      if (isSyncing) return;
      const activeCms = overrideSync ? { ...cms, sinkronisasi: overrideSync } : cms;
      const syncCfg = activeCms.sinkronisasi;

      if (!navigator.onLine) {
        showToast('Sedang offline', 'error');
        return;
      }
      if (!isSyncConfigured(syncCfg)) {
        showToast('Belum terhubung', 'error');
        return;
      }

      setIsSyncing(true);
      try {
        const allLocalStories = getStoredStories();
        const res = await pushBatchStoriesToAppsScript(
          syncCfg.urlWebApp,
          syncCfg.token,
          allLocalStories
        );
        if (res.ok) {
          clearPendingStoryIds();
          refreshPendingState();
          stampLastSynced(activeCms);
          showToast('Berhasil disimpan');
        } else {
          reportServerError(res.error);
        }
      } catch {
        showToast('Gagal simpan ke server', 'error');
      } finally {
        setIsSyncing(false);
      }
    },
    [cms, isSyncing, refreshPendingState, reportServerError, showToast, stampLastSynced]
  );

  const handlePullStoriesFromRemote = useCallback(
    async (overrideSync?: CMSSettings['sinkronisasi']) => {
      if (isSyncing) return;
      const activeCms = overrideSync ? { ...cms, sinkronisasi: overrideSync } : cms;
      const syncCfg = activeCms.sinkronisasi;

      if (!navigator.onLine) {
        showToast('Sedang offline', 'error');
        return;
      }

      setIsSyncing(true);
      try {
        if (syncCfg.urlWebApp?.trim()) {
          const isAdminFetch = Boolean(syncCfg.token?.trim());
          const remoteStories = await fetchStoriesFromAppsScript(
            syncCfg.urlWebApp,
            isAdminFetch ? syncCfg.token : undefined
          );
          if (remoteStories) {
            clearPendingStoryIds();
            saveStoredStories(remoteStories);
            setStories(remoteStories);
            refreshPendingState();
            stampLastSynced(activeCms);
            showToast('Berhasil diambil');
          } else {
            showToast('Gagal ambil data', 'error');
          }
        } else {
          const liveStories = await fetchLiveGoogleSheetStories(syncCfg.idSpreadsheet);
          if (liveStories && liveStories.length > 0) {
            setStories(liveStories);
          }
          refreshPendingState();
          stampLastSynced(activeCms);
          showToast('Berhasil diambil');
        }
      } catch {
        showToast('Gagal ambil data', 'error');
      } finally {
        setIsSyncing(false);
      }
    },
    [cms, isSyncing, refreshPendingState, showToast, stampLastSynced]
  );

  const handlePushAllCMS = useCallback(
    async (overrideSync?: CMSSettings['sinkronisasi']) => {
      if (isSyncing) return;
      const activeCms = overrideSync ? { ...cms, sinkronisasi: overrideSync } : cms;
      const syncCfg = activeCms.sinkronisasi;

      if (!navigator.onLine) {
        showToast('Sedang offline', 'error');
        return;
      }
      if (!isSyncConfigured(syncCfg)) {
        showToast('Belum terhubung', 'error');
        return;
      }

      setIsSyncing(true);
      try {
        const { sinkronisasi: _omit, ...cmsSections } = activeCms;
        const res = await saveCMSToAppsScript(
          syncCfg.urlWebApp,
          syncCfg.token,
          'all',
          cmsSections,
          syncCfg.urlWebApp
        );
        if (res.ok) {
          setPendingCMSSync(false);
          refreshPendingState();
          stampLastSynced(activeCms);
          showToast('Berhasil disimpan');
        } else {
          reportServerError(res.error);
        }
      } catch {
        showToast('Gagal simpan ke server', 'error');
      } finally {
        setIsSyncing(false);
      }
    },
    [cms, isSyncing, refreshPendingState, reportServerError, showToast, stampLastSynced]
  );

  const handlePullAllCMS = useCallback(
    async (overrideSync?: CMSSettings['sinkronisasi']) => {
      if (isSyncing) return;
      const activeCms = overrideSync ? { ...cms, sinkronisasi: overrideSync } : cms;
      const syncCfg = activeCms.sinkronisasi;

      if (!navigator.onLine) {
        showToast('Sedang offline', 'error');
        return;
      }

      setIsSyncing(true);
      try {
        const remoteCms = syncCfg.urlWebApp?.trim()
          ? (await fetchCMSFromAppsScript(syncCfg.urlWebApp)) ||
            (await fetchLiveGoogleSheetCMS(syncCfg.idSpreadsheet))
          : await fetchLiveGoogleSheetCMS(syncCfg.idSpreadsheet);

        if (remoteCms && Object.keys(remoteCms).length > 0) {
          const merged = mergeRemoteCMSWithLocal(activeCms, remoteCms);
          setPendingCMSSync(false);
          refreshPendingState();
          stampLastSynced(merged);
          showToast('Berhasil diambil');
        } else {
          showToast('Belum ada data CMS', 'error');
        }
      } catch {
        showToast('Gagal ambil data', 'error');
      } finally {
        setIsSyncing(false);
      }
    },
    [cms, isSyncing, refreshPendingState, showToast, stampLastSynced]
  );

  const handlePushAllToRemote = useCallback(
    async (overrideSync?: CMSSettings['sinkronisasi']) => {
      if (isSyncing) return;
      const activeCms = overrideSync ? { ...cms, sinkronisasi: overrideSync } : cms;
      const syncCfg = activeCms.sinkronisasi;

      if (!navigator.onLine) {
        showToast('Sedang offline', 'error');
        return;
      }
      if (!isSyncConfigured(syncCfg)) {
        showToast('Belum terhubung', 'error');
        return;
      }

      setIsSyncing(true);
      try {
        const allLocalStories = getStoredStories();
        const storiesRes = await pushBatchStoriesToAppsScript(
          syncCfg.urlWebApp,
          syncCfg.token,
          allLocalStories
        );
        if (storiesRes.ok) {
          clearPendingStoryIds();
        }

        const { sinkronisasi: _omit, ...cmsSections } = activeCms;
        const cmsRes = await saveCMSToAppsScript(
          syncCfg.urlWebApp,
          syncCfg.token,
          'all',
          cmsSections,
          syncCfg.urlWebApp
        );
        if (cmsRes.ok) {
          setPendingCMSSync(false);
        }

        refreshPendingState();
        if (storiesRes.ok && cmsRes.ok) {
          stampLastSynced(activeCms);
          showToast('Berhasil disimpan');
        } else {
          reportServerError(storiesRes.error || cmsRes.error);
        }
      } catch {
        showToast('Gagal simpan ke server', 'error');
      } finally {
        setIsSyncing(false);
      }
    },
    [cms, isSyncing, refreshPendingState, reportServerError, showToast, stampLastSynced]
  );

  const handlePullAllFromRemote = useCallback(
    async (overrideSync?: CMSSettings['sinkronisasi']) => {
      if (isSyncing) return;
      const activeCms = overrideSync ? { ...cms, sinkronisasi: overrideSync } : cms;
      const syncCfg = activeCms.sinkronisasi;

      if (!navigator.onLine) {
        showToast('Sedang offline', 'error');
        return;
      }

      setIsSyncing(true);
      try {
        if (syncCfg.urlWebApp?.trim()) {
          const isAdminFetch = Boolean(syncCfg.token?.trim());
          const [remoteStories, remoteCms, remoteLogs] = await Promise.all([
            fetchStoriesFromAppsScript(
              syncCfg.urlWebApp,
              isAdminFetch ? syncCfg.token : undefined
            ),
            fetchCMSFromAppsScript(syncCfg.urlWebApp),
            isAdminFetch ? fetchLogsViaAppsScript(syncCfg.urlWebApp, syncCfg.token) : Promise.resolve(null),
          ]);

          if (remoteStories) {
            clearPendingStoryIds();
            saveStoredStories(remoteStories);
            setStories(remoteStories);
          }

          let nextCms = activeCms;
          if (remoteCms && Object.keys(remoteCms).length > 0) {
            setPendingCMSSync(false);
            nextCms = mergeRemoteCMSWithLocal(activeCms, remoteCms);
          }

          if (remoteLogs && remoteLogs.length > 0) {
            setLogs(remoteLogs);
          }

          refreshPendingState();
          if (remoteStories || (remoteCms && Object.keys(remoteCms).length > 0)) {
            stampLastSynced(nextCms);
            showToast('Berhasil diambil');
          } else {
            showToast('Gagal ambil data', 'error');
          }
        } else {
          const [liveStories, sheetCms] = await Promise.all([
            fetchLiveGoogleSheetStories(syncCfg.idSpreadsheet),
            fetchLiveGoogleSheetCMS(syncCfg.idSpreadsheet),
          ]);
          if (liveStories && liveStories.length > 0) {
            setStories(liveStories);
          }
          let nextCms = activeCms;
          if (sheetCms) {
            setPendingCMSSync(false);
            nextCms = mergeRemoteCMSWithLocal(activeCms, sheetCms);
          }
          refreshPendingState();
          stampLastSynced(nextCms);
          showToast('Berhasil diambil');
        }
      } catch {
        showToast('Gagal ambil data', 'error');
      } finally {
        setIsSyncing(false);
      }
    },
    [cms, isSyncing, refreshPendingState, showToast, stampLastSynced]
  );

  const handleSyncNow = useCallback(
    async (overrideSync?: CMSSettings['sinkronisasi']) => {
      if (isSyncing) return;

      const activeCms = overrideSync ? { ...cms, sinkronisasi: overrideSync } : cms;
      const syncCfg = activeCms.sinkronisasi;

      if (!navigator.onLine) {
        showToast('Sedang offline', 'error');
        return;
      }

      setIsSyncing(true);
      try {
        if (isSyncConfigured(syncCfg)) {
          const currentLocalStories = getStoredStories();
          const pendingIds = getPendingStoryIds();
          const storiesToPush =
            pendingIds.length > 0
              ? currentLocalStories.filter((s) => pendingIds.includes(s.id))
              : currentLocalStories;

          let allPushOk = true;
          let lastError: string | undefined;

          if (storiesToPush.length > 0) {
            const pushedStories = await pushBatchStoriesToAppsScript(
              syncCfg.urlWebApp,
              syncCfg.token,
              storiesToPush
            );
            if (pushedStories.ok) {
              clearPendingStoryIds(storiesToPush.map((s) => s.id));
            } else {
              allPushOk = false;
              lastError = pushedStories.error;
            }
          }

          if (hasPendingCMSSync()) {
            const { sinkronisasi: _omit, ...cmsSections } = activeCms;
            const pushedCms = await saveCMSToAppsScript(
              syncCfg.urlWebApp,
              syncCfg.token,
              'all',
              cmsSections,
              syncCfg.urlWebApp
            );
            if (pushedCms.ok) {
              setPendingCMSSync(false);
            } else {
              allPushOk = false;
              lastError = pushedCms.error;
            }
          }

          const [remoteStories, remoteCms, remoteLogs] = await Promise.all([
            fetchStoriesFromAppsScript(syncCfg.urlWebApp, syncCfg.token),
            fetchCMSFromAppsScript(syncCfg.urlWebApp),
            fetchLogsViaAppsScript(syncCfg.urlWebApp, syncCfg.token),
          ]);

          if (remoteStories) {
            const merged = mergeRemoteStoriesWithLocal(remoteStories, getStoredStories(), true);
            setStories(merged);
          }

          let updatedCms = activeCms;
          if (remoteCms && Object.keys(remoteCms).length > 0 && !hasPendingCMSSync()) {
            updatedCms = mergeRemoteCMSWithLocal(activeCms, remoteCms);
          }

          if (remoteLogs && remoteLogs.length > 0) {
            setLogs(remoteLogs);
          }

          refreshPendingState();
          if (allPushOk && remoteStories) {
            stampLastSynced(updatedCms);
            showToast('Berhasil disinkronkan');
          } else {
            reportServerError(lastError);
          }
        } else {
          const [liveStories, sheetCms] = await Promise.all([
            fetchLiveGoogleSheetStories(syncCfg.idSpreadsheet),
            fetchLiveGoogleSheetCMS(syncCfg.idSpreadsheet),
          ]);
          if (liveStories && liveStories.length > 0) {
            setStories(liveStories);
          }
          if (sheetCms && !hasPendingCMSSync()) {
            mergeRemoteCMSWithLocal(activeCms, sheetCms);
          }
          refreshPendingState();
          const remainingPending = getPendingStoryIds().length + (hasPendingCMSSync() ? 1 : 0);
          if (remainingPending > 0) {
            showToast('Tersimpan lokal');
          } else {
            stampLastSynced(activeCms);
            showToast('Berhasil disinkronkan');
          }
        }
      } catch {
        showToast('Gagal sinkron', 'error');
      } finally {
        setIsSyncing(false);
      }
    },
    [cms, isSyncing, refreshPendingState, reportServerError, showToast, stampLastSynced]
  );

  const handleLoginSuccess = async (newRole: UserRole) => {
    setRole(newRole);
    showToast('Berhasil masuk');
    navigate('#/admin');

    const syncCfg = cms.sinkronisasi;
    if (isSyncConfigured(syncCfg) && navigator.onLine) {
      const [remoteStories, remoteLogs] = await Promise.all([
        fetchStoriesFromAppsScript(syncCfg.urlWebApp, syncCfg.token),
        fetchLogsViaAppsScript(syncCfg.urlWebApp, syncCfg.token),
      ]);
      if (remoteStories && remoteStories.length > 0) {
        setStories(mergeRemoteStoriesWithLocal(remoteStories, getStoredStories(), true));
      }
      if (remoteLogs && remoteLogs.length > 0) {
        setLogs(remoteLogs);
      }
    } else if (navigator.onLine) {
      const liveStories = await fetchLiveGoogleSheetStories(syncCfg.idSpreadsheet);
      if (liveStories && liveStories.length > 0) {
        setStories(liveStories);
      }
    }
  };

  const handleLogout = () => {
    clearSession();
    setRole('publik');
    showToast('Berhasil keluar');
    navigate('#/');
  };

  const handleUpdateStatus = async (id: string, newStatus: StoryStatus, note?: string) => {
    const targetStory = stories.find((s) => s.id === id);
    const updated = stories.map((s) => {
      if (s.id === id) {
        return {
          ...s,
          status: newStatus,
          catatanGuru: note !== undefined ? note : s.catatanGuru,
        };
      }
      return s;
    });
    setStories(updated);
    saveStoredStories(updated);
    markStoryPendingSync([id]);
    refreshPendingState();

    const peran = role === 'superadmin' ? 'Superadmin' : 'Admin';
    const actionLabel = `${newStatus} ${id}${targetStory ? ` (${targetStory.judul})` : ''}`;
    addActivityLog(peran, actionLabel);
    setLogs(getStoredLogs());

    if (isSyncConfigured(cms.sinkronisasi) && isOnline) {
      const finalNote = note !== undefined ? note : targetStory?.catatanGuru;
      const res = await pushStoryStatusToAppsScript(
        cms.sinkronisasi.urlWebApp,
        cms.sinkronisasi.token,
        id,
        newStatus,
        finalNote,
        targetStory?.urlYouTube
      );
      if (res.ok) {
        clearPendingStoryIds([id]);
        refreshPendingState();
        stampLastSynced(cms);
        addLogViaAppsScript(cms.sinkronisasi.urlWebApp, cms.sinkronisasi.token, peran, actionLabel);
        showToast('Berhasil disimpan');
      } else {
        reportServerError(res.error);
      }
    } else {
      showToast('Tersimpan lokal');
    }
  };

  const handleBulkUpdateStatus = async (ids: string[], newStatus: StoryStatus) => {
    const idSet = new Set(ids);
    const updated = stories.map((s) => {
      if (idSet.has(s.id)) {
        return { ...s, status: newStatus };
      }
      return s;
    });
    setStories(updated);
    saveStoredStories(updated);
    markStoryPendingSync(ids);
    refreshPendingState();

    const peran = role === 'superadmin' ? 'Superadmin' : 'Admin';
    const actionLabel = `${newStatus} massal (${ids.length} karya)`;
    addActivityLog(peran, actionLabel);
    setLogs(getStoredLogs());

    if (isSyncConfigured(cms.sinkronisasi) && isOnline) {
      const res = await pushBulkStoryStatusToAppsScript(
        cms.sinkronisasi.urlWebApp,
        cms.sinkronisasi.token,
        ids,
        newStatus
      );
      if (res.ok) {
        clearPendingStoryIds(ids);
        refreshPendingState();
        stampLastSynced(cms);
        addLogViaAppsScript(cms.sinkronisasi.urlWebApp, cms.sinkronisasi.token, peran, actionLabel);
        showToast('Berhasil disimpan');
      } else {
        reportServerError(res.error);
      }
    } else {
      showToast('Tersimpan lokal');
    }
  };

  const handleUpdateStory = async (updatedStory: Story) => {
    const updated = stories.map((s) => (s.id === updatedStory.id ? updatedStory : s));
    setStories(updated);
    saveStoredStories(updated);
    markStoryPendingSync([updatedStory.id]);
    refreshPendingState();

    const peran = role === 'superadmin' ? 'Superadmin' : 'Admin';
    const actionLabel = `Edit ${updatedStory.id} (${updatedStory.judul})`;
    addActivityLog(peran, actionLabel);
    setLogs(getStoredLogs());

    if (isSyncConfigured(cms.sinkronisasi) && isOnline) {
      const res = await pushStoryToAppsScript(
        cms.sinkronisasi.urlWebApp,
        cms.sinkronisasi.token,
        updatedStory
      );
      if (res.ok) {
        clearPendingStoryIds([updatedStory.id]);
        refreshPendingState();
        stampLastSynced(cms);
        addLogViaAppsScript(cms.sinkronisasi.urlWebApp, cms.sinkronisasi.token, peran, actionLabel);
        showToast('Berhasil disimpan');
      } else {
        reportServerError(res.error);
      }
    } else {
      showToast('Tersimpan lokal');
    }
  };

  const handleRefreshAllChecks = async () => {
    const updated = stories.map((s) => {
      const isUrlValid = Boolean(s.urlYouTube && s.urlYouTube.includes('youtube'));
      return {
        ...s,
        hasilCek: isUrlValid ? ('Tersedia' as const) : ('Format salah' as const),
      };
    });
    const ids = updated.map((s) => s.id);
    setStories(updated);
    saveStoredStories(updated);
    markStoryPendingSync(ids);
    refreshPendingState();

    if (isSyncConfigured(cms.sinkronisasi) && isOnline) {
      const res = await pushBatchStoriesToAppsScript(
        cms.sinkronisasi.urlWebApp,
        cms.sinkronisasi.token,
        updated
      );
      if (res.ok) {
        clearPendingStoryIds(ids);
        refreshPendingState();
        stampLastSynced(cms);
        showToast('Pengecekan selesai');
      } else {
        reportServerError(res.error);
      }
    } else {
      showToast('Pengecekan selesai');
    }
  };

  const handleSaveCMS = async (
    newCMS: CMSSettings,
    tabKey?: keyof Omit<CMSSettings, 'sinkronisasi'>
  ) => {
    setCms(newCMS);
    saveStoredCMS(newCMS);
    setPendingCMSSync(true);
    refreshPendingState();

    const peran = role === 'superadmin' ? 'Superadmin' : 'Admin';
    const actionLabel = tabKey ? `Simpan Pengaturan ${tabKey}` : 'Simpan Pengaturan CMS';
    addActivityLog(peran, actionLabel);
    setLogs(getStoredLogs());

    if (isSyncConfigured(newCMS.sinkronisasi) && isOnline) {
      const payloadTab = tabKey || 'all';
      const payloadData = tabKey
        ? newCMS[tabKey]
        : (({ sinkronisasi: _omit, ...rest }) => rest)(newCMS);
      const res = await saveCMSToAppsScript(
        newCMS.sinkronisasi.urlWebApp,
        newCMS.sinkronisasi.token,
        payloadTab,
        payloadData,
        newCMS.sinkronisasi.urlWebApp
      );
      if (res.ok) {
        setPendingCMSSync(false);
        refreshPendingState();
        stampLastSynced(newCMS);
        addLogViaAppsScript(newCMS.sinkronisasi.urlWebApp, newCMS.sinkronisasi.token, peran, actionLabel);
        showToast('Berhasil disimpan');
      } else {
        reportServerError(res.error);
      }
    } else {
      showToast('Tersimpan lokal');
    }
  };

  const handleSaveSync = (syncSettings: CMSSettings['sinkronisasi']) => {
    const updated = { ...cms, sinkronisasi: syncSettings };
    setCms(updated);
    saveStoredCMS(updated);
    addActivityLog('Superadmin', 'Simpan Pengaturan Sinkronisasi');
    setLogs(getStoredLogs());

    if (isSyncConfigured(syncSettings) && isOnline) {
      saveCMSToAppsScript(
        syncSettings.urlWebApp,
        syncSettings.token,
        'publicWebAppUrl',
        syncSettings.urlWebApp,
        syncSettings.urlWebApp
      );
    }
  };

  const publicStories = useMemo(() => getPublicStories(stories), [stories]);

  const route = useMemo(() => {
    const cleanHash = currentHash.startsWith('#') ? currentHash.slice(1) : currentHash;
    const [pathPart, queryPart] = cleanHash.split('?');
    const queryParams = new URLSearchParams(queryPart || '');

    return {
      path: pathPart || '/',
      grade: queryParams.get('grade') || 'All',
      raw: currentHash,
    };
  }, [currentHash]);

  const mobileMenuItems = useMemo(() => {
    if (route.path.startsWith('/admin')) {
      const isSuper = role === 'superadmin';
      const items = [
        { id: 'dasbor', label: 'Dasbor', path: '#/admin' },
        { id: 'persetujuan', label: 'Persetujuan', path: '#/admin/persetujuan' },
        { id: 'semua', label: 'Semua Karya', path: '#/admin/semua' },
        { id: 'perlu-diperiksa', label: 'Perlu Diperiksa', path: '#/admin/perlu-diperiksa' },
        { id: 'rekap', label: 'Rekap', path: '#/admin/rekap' },
        { id: 'cms', label: 'CMS', path: '#/admin/cms' },
        { id: 'kata-sandi', label: isSuper ? 'Akun dan Kata Sandi' : 'Kata Sandi', path: '#/admin/kata-sandi' },
      ];
      if (isSuper) {
        items.push(
          { id: 'sinkronisasi', label: 'Sinkronisasi', path: '#/admin/sinkronisasi' },
          { id: 'log', label: 'Log Aktivitas', path: '#/admin/log' },
          { id: 'firebase', label: 'Firebase', path: '#/admin/firebase' }
        );
      }
      return items;
    } else {
      const items: Array<{ id: string; label: string; path: string; isExternal?: boolean }> = [
        { id: 'home', label: 'Home', path: '#/' },
        { id: 'gallery', label: 'Gallery', path: '#/gallery' },
        { id: 'about', label: 'About', path: '#/about' },
      ];
      if (cms.galeri.tautanGoogleForm && cms.tombol.submitWork.visible) {
        items.push({
          id: 'submit',
          label: cms.tombol.submitWork.label || 'Submit Work',
          path: 'google-form',
          isExternal: true,
        });
      }
      return items;
    }
  }, [route.path, role, cms.galeri.tautanGoogleForm, cms.tombol.submitWork]);

  const activeMobileId = useMemo(() => {
    if (route.path.startsWith('/admin')) {
      const parts = route.path.split('/');
      return parts[2] || 'dasbor';
    }
    if (route.path === '/gallery') return 'gallery';
    if (route.path === '/about') return 'about';
    return 'home';
  }, [route.path]);

  const renderContent = () => {
    if (route.path.startsWith('/admin')) {
      if (role === 'publik') {
        return (
          <div className="min-h-[50vh] flex flex-col items-center justify-center space-y-4">
            <h2 className="font-serif text-xl font-bold text-[#F5F1E8]">
              Akses Terbatas
            </h2>
            <button
              type="button"
              onClick={() => setIsLoginModalOpen(true)}
              className="h-10 px-5 rounded-lg bg-[#E8B04A] text-[#0F0F14] text-sm font-semibold hover:opacity-90 transition-all"
            >
              Masuk
            </button>
          </div>
        );
      }

      const adminTab = route.path.split('/')[2] || 'dasbor';

      return (
        <AdminLayout
          role={role}
          activeTab={adminTab}
          onSelectTab={(tab) => navigate(tab === 'dasbor' ? '#/admin' : `#/admin/${tab}`)}
          onLogout={handleLogout}
          onViewPublic={() => navigate('#/')}
          onSyncNow={() => handleSyncNow()}
          isSyncing={isSyncing}
          pendingSyncCount={pendingSyncCount}
          isSyncConnected={isSyncConnected}
        >
          {adminTab === 'dasbor' && (
            <AdminDashboard
              stories={stories}
              isSyncing={isSyncing}
              onNavigateTab={(tab) => navigate(`#/admin/${tab}`)}
              onSyncNow={() => handleSyncNow()}
            />
          )}

          {adminTab === 'persetujuan' && (
            <AdminApprovals
              stories={stories}
              isSyncing={isSyncing}
              onUpdateStatus={handleUpdateStatus}
              onBulkUpdate={handleBulkUpdateStatus}
              onSyncNow={() => handleSyncNow()}
            />
          )}

          {adminTab === 'semua' && (
            <AdminAllStories
              stories={stories}
              gradeList={cms.galeri.daftarKelas}
              pendingStoryIds={pendingStoryIds}
              isSyncing={isSyncing}
              onUpdateStory={handleUpdateStory}
              onUpdateStatus={handleUpdateStatus}
              onSaveAllStories={() => handlePushAllStories()}
              onSyncNow={() => handleSyncNow()}
            />
          )}

          {adminTab === 'perlu-diperiksa' && (
            <AdminNeedsReview
              stories={stories}
              isSyncing={isSyncing}
              onUpdateStory={handleUpdateStory}
              onUpdateStatus={handleUpdateStatus}
              onRefreshAllChecks={handleRefreshAllChecks}
              onSyncNow={() => handleSyncNow()}
            />
          )}

          {adminTab === 'rekap' && (
            <AdminRecap
              stories={stories}
              isSyncing={isSyncing}
              onSyncNow={() => handleSyncNow()}
            />
          )}

          {adminTab === 'cms' && (
            <AdminCMS
              cms={cms}
              role={role}
              isSyncing={isSyncing}
              hasPendingCMS={hasPendingCMS}
              onSaveCMS={handleSaveCMS}
              onSyncCMS={() => handleSyncNow()}
              onPreview={() => navigate('#/')}
            />
          )}

          {adminTab === 'kata-sandi' && (
            <AdminPassword role={role} onSuccessToast={showToast} />
          )}

          {adminTab === 'sinkronisasi' && role === 'superadmin' && (
            <AdminSync
              cms={cms}
              storyCount={stories.length}
              isSyncing={isSyncing}
              pendingStoryCount={pendingStoryIds.length}
              hasPendingCMS={hasPendingCMS}
              onSaveSync={handleSaveSync}
              onSyncNow={handleSyncNow}
              onPushAllToRemote={handlePushAllToRemote}
              onPullAllFromRemote={handlePullAllFromRemote}
              onPushStoriesToRemote={handlePushAllStories}
              onPullStoriesFromRemote={handlePullStoriesFromRemote}
              onPushCMSToRemote={handlePushAllCMS}
              onPullCMSFromRemote={handlePullAllCMS}
              onSuccessToast={showToast}
            />
          )}

          {adminTab === 'log' && role === 'superadmin' && (
            <AdminLogs
              logs={logs}
              isSyncing={isSyncing}
              onSyncNow={() => handleSyncNow()}
            />
          )}

          {adminTab === 'firebase' && role === 'superadmin' && (
            <AdminFirebaseTab />
          )}
        </AdminLayout>
      );
    }

    if (route.path.startsWith('/story/')) {
      const storyId = route.path.split('/')[2];
      const story = publicStories.find((s) => s.id === storyId);

      if (!story) {
        return <NotFoundPage onBackHome={() => navigate('#/')} />;
      }

      return (
        <StoryDetailPage
          story={story}
          allStories={publicStories}
          cms={cms}
          onNavigate={navigate}
          onSelectStory={(s) => navigate(`#/story/${s.id}`)}
        />
      );
    }

    if (route.path === '/gallery') {
      return (
        <GalleryPage
          cms={cms}
          stories={publicStories}
          initialGrade={route.grade}
          onSelectStory={(s) => navigate(`#/story/${s.id}`)}
          onGradeChange={(g) => {
            window.location.hash = g === 'All' ? '#/gallery' : `#/gallery?grade=${g}`;
          }}
        />
      );
    }

    if (route.path === '/about') {
      return <AboutPage cms={cms} />;
    }

    if (route.path === '/' || route.path === '') {
      return (
        <HomePage
          cms={cms}
          stories={publicStories}
          onNavigate={navigate}
          onSelectStory={(s) => navigate(`#/story/${s.id}`)}
        />
      );
    }

    return <NotFoundPage onBackHome={() => navigate('#/')} />;
  };

  return (
    <div className="min-h-screen bg-[#0F0F14] text-[#F5F1E8] flex flex-col font-['Inter',sans-serif] relative">
      {!isOnline && (
        <div className="bg-[#D9534F] text-white text-xs font-semibold py-1 text-center">
          Offline
        </div>
      )}

      <Header
        cms={cms}
        currentPath={currentHash}
        onNavigate={navigate}
        role={role}
        onOpenLogin={() => setIsLoginModalOpen(true)}
        onLogout={handleLogout}
      />

      <MobileSidebarTrigger
        onClick={() => setIsMobileSidebarOpen(true)}
        isOpen={isMobileSidebarOpen}
      />

      <MobileSidebar
        isOpen={isMobileSidebarOpen}
        onClose={() => setIsMobileSidebarOpen(false)}
        items={mobileMenuItems}
        activeId={activeMobileId}
        onSelect={(item) => {
          if (item.path === 'google-form') {
            if (cms.galeri.tautanGoogleForm) {
              window.open(cms.galeri.tautanGoogleForm, '_blank', 'noopener,noreferrer');
            }
          } else {
            navigate(item.path);
          }
        }}
        role={role}
        onOpenLogin={() => setIsLoginModalOpen(true)}
        onLogout={handleLogout}
        appName={cms.identitas.namaAplikasi}
      />

      <div className="flex-1 w-full">
        {renderContent()}
      </div>

      {!route.path.startsWith('/admin') ? <Footer cms={cms} /> : null}

      <Toast
        message={toastMessage}
        onClear={() => setToastMessage(null)}
        type={toastType}
      />

      <LoginModal
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
        onSuccess={handleLoginSuccess}
      />
    </div>
  );
}

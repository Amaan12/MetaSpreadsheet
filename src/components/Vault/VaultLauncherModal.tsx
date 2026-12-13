import React, { useState } from 'react';
import { FolderOpen, HardDrive, RefreshCw, Upload, X } from 'lucide-react';
import { useWorkbookStore } from '../../store/useWorkbookStore';
import { isFolderVaultSupported } from '../../vault/vaultAdapter';
import type { SheetNode, VaultManifest } from '../../types/sheet';

export const VaultLauncherModal: React.FC = () => {
  const {
    showVaultModal,
    vaultReady,
    rememberedHandle,
    openFolderVault,
    reconnectRememberedVault,
    openBrowserVault,
    setShowVaultModal,
    importFullSnapshot,
  } = useWorkbookStore();

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!showVaultModal) return null;

  const folderSupported = isFolderVaultSupported();

  const handlePickFolder = async () => {
    setError(null);
    try {
      setBusy(true);
      const picker = (window as unknown as {
        showDirectoryPicker: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
      }).showDirectoryPicker;
      const handle = await picker({ mode: 'readwrite' });
      await openFolderVault(handle);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setError((err as Error)?.message || 'Could not open folder.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReconnect = async () => {
    setError(null);
    try {
      setBusy(true);
      await reconnectRememberedVault();
    } catch (err) {
      setError((err as Error)?.message || 'Permission was not granted.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { manifest: VaultManifest; nodes: Record<string, SheetNode> };
      if (!parsed.manifest || !parsed.nodes) {
        throw new Error('Invalid .metasheet.json format');
      }
      if (!vaultReady) {
        await openBrowserVault();
      }
      await importFullSnapshot(parsed.manifest, parsed.nodes);
      setShowVaultModal(false);
    } catch (err) {
      setError((err as Error)?.message || 'Failed to import JSON file.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-[2px] p-4">
      <div
        className="animate-modal-pop w-full max-w-lg rounded-2xl border p-6"
        style={{
          backgroundColor: 'var(--bg-menu)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="flex h-11 w-11 items-center justify-center rounded-xl text-white shadow-sm"
              style={{ backgroundColor: 'var(--sheets-green)' }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <rect x="3" y="3" width="18" height="18" rx="2.5" stroke="white" strokeWidth="2" />
                <line x1="3" y1="9" x2="21" y2="9" stroke="white" strokeWidth="1.8" />
                <line x1="10" y1="9" x2="10" y2="21" stroke="white" strokeWidth="1.8" />
                <rect x="11.5" y="11" width="7.5" height="7.5" rx="1" fill="white" fillOpacity="0.35" />
              </svg>
            </div>
            <div>
              <h2 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                Open MetaSpreadsheet Vault
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Your notes folder stays separate on disk, just like Obsidian.
              </p>
            </div>
          </div>
          {vaultReady && (
            <button
              onClick={() => setShowVaultModal(false)}
              className="rounded-full p-1.5 transition-colors hover:bg-black/10"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <div className="mt-5 space-y-2.5">
          {rememberedHandle && folderSupported && (
            <button
              disabled={busy}
              onClick={handleReconnect}
              className="flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-all hover:brightness-95"
              style={{
                backgroundColor: 'var(--bg-badge)',
                borderColor: 'var(--border-selection)',
              }}
            >
              <div className="flex items-center gap-3">
                <RefreshCw size={18} style={{ color: 'var(--text-accent)' }} />
                <div>
                  <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Reopen “{rememberedHandle.name}”
                  </div>
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Grant folder access to continue in your last vault
                  </div>
                </div>
              </div>
              <span
                className="rounded-full px-2.5 py-0.5 text-xs font-medium"
                style={{ backgroundColor: 'var(--border-selection)', color: '#fff' }}
              >
                Resume
              </span>
            </button>
          )}

          {folderSupported ? (
            <button
              disabled={busy}
              onClick={handlePickFolder}
              className="flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <FolderOpen size={18} style={{ color: 'var(--sheets-green)' }} />
              <div>
                <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                  Open or Create Vault Folder
                </div>
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Stores <code>vault.json</code>, <code>sheets/*.json</code> &amp;{' '}
                  <code>notes/*.md</code> directly in your folder
                </div>
              </div>
            </button>
          ) : (
            <div
              className="rounded-xl border px-4 py-3 text-xs"
              style={{
                backgroundColor: 'var(--bg-header)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              Folder Vault picking requires Chrome or Edge on <code>localhost</code> or{' '}
              <code>https://</code> (in Brave, enable{' '}
              <code>brave://flags/#file-system-access-api</code>). You can use Browser Storage below.
            </div>
          )}

          <button
            disabled={busy}
            onClick={() => openBrowserVault()}
            className="flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <HardDrive size={18} style={{ color: 'var(--text-muted)' }} />
            <div>
              <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                Use Browser Local Storage
              </div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Zero setup — saves automatically in IndexedDB (export JSON anytime)
              </div>
            </div>
          </button>

          <label
            className="flex w-full cursor-pointer items-center gap-3 rounded-xl border px-4 py-2.5 text-left transition-colors hover:opacity-90"
            style={{
              backgroundColor: 'var(--bg-chrome)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Upload size={16} style={{ color: 'var(--text-muted)' }} />
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Import from a <code>.metasheet.json</code> backup file…
            </span>
            <input type="file" accept=".json,.metasheet.json" className="hidden" onChange={handleImportJson} />
          </label>
        </div>

        {error && (
          <div
            className="mt-3 rounded-lg px-3 py-2 text-xs"
            style={{ backgroundColor: 'rgba(197, 34, 31, 0.1)', color: 'var(--text-danger)' }}
          >
            {error}
          </div>
        )}

        <div
          className="mt-4 flex items-center justify-between border-t pt-3 text-[11px]"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
        >
          <span>Alt+. zoom in • Ctrl+Alt+. zoom out • Ctrl+. bullet • Ctrl+/ numbered</span>
          <span>Ctrl+K to search vault</span>
        </div>
      </div>
    </div>
  );
};

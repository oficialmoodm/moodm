import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LuBell,
  LuCheckCheck,
  LuDownload,
  LuExternalLink,
  LuMusic,
  LuRefreshCw,
  LuSend,
  LuSlidersHorizontal,
  LuSparkles,
  LuTrash2,
  LuTrophy,
  LuUsers,
  LuX,
} from 'react-icons/lu';
import { APP_VERSION } from '@/shared/config/version';
import { useUpdaterStore } from '@/features/updater';
import {
  MOODM_TELEGRAM_GROUP_URL,
  useNotificationsStore,
  type MoodmNotificationKind,
} from './notificationsStore';

function formatAgo(ts: number): string {
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diff < 60) return 'Ahora';
  if (diff < 3600) return `Hace ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `Hace ${Math.floor(diff / 3600)} h`;
  return `Hace ${Math.floor(diff / 86400)} d`;
}

function openExternalUrl(url: string) {
  try {
    window.open(url, '_blank', 'noopener,noreferrer');
  } catch {}
}

function KindIcon({ kind }: { kind: MoodmNotificationKind }) {
  if (kind === 'track') return <LuMusic size={14} />;
  if (kind === 'milestone') return <LuTrophy size={14} />;
  if (kind === 'social') return <LuUsers size={14} />;
  if (kind === 'update') return <LuSparkles size={14} />;
  return <LuBell size={14} />;
}

export function UpdateNotificationStrip() {
  const updaterStatus = useUpdaterStore((s) => s.status);
  const updateInfo = useUpdaterStore((s) => s.updateInfo);
  const downloadProgress = useUpdaterStore((s) => s.downloadProgress);
  const startDownload = useUpdaterStore((s) => s.startDownload);
  const installUpdate = useUpdaterStore((s) => s.installUpdate);

  const items = useNotificationsStore((s) => s.items);
  const markRead = useNotificationsStore((s) => s.markRead);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);

  const latestUnreadUpdate = items.find((item) => item.kind === 'update' && !item.read) ?? null;

  const hasLiveUpdate =
    updaterStatus === 'available' ||
    updaterStatus === 'downloading' ||
    updaterStatus === 'downloaded';

  if (!hasLiveUpdate && !latestUnreadUpdate) return null;

  const versionLabel = updateInfo?.version
    ? `v${updateInfo.version}`
    : latestUnreadUpdate?.versionTag || `v${APP_VERSION}`;

  if (dismissedVersion === versionLabel && updaterStatus !== 'downloading' && updaterStatus !== 'downloaded') {
    return null;
  }

  const titleText =
    updaterStatus === 'downloaded'
      ? `Moodm ${versionLabel} descargada y lista para instalar`
      : updaterStatus === 'downloading'
        ? `Descargando Moodm ${versionLabel} (${Math.round(downloadProgress?.percent ?? 0)}%)`
        : updaterStatus === 'available'
          ? `Nueva actualización Moodm ${versionLabel} disponible`
          : latestUnreadUpdate?.title || `Novedad en Moodm ${versionLabel}`;

  const detailText =
    updaterStatus === 'available' || updaterStatus === 'downloading' || updaterStatus === 'downloaded'
      ? updateInfo?.releaseNotes || 'Mejoras, correcciones y novedades listas para aplicar.'
      : latestUnreadUpdate?.body || '';

  return (
    <div
      role="region"
      aria-label="Aviso de actualización"
      style={{
        margin: '4px 24px 0',
        padding: '9px 14px',
        borderRadius: 12,
        background: 'rgba(17, 20, 24, 0.92)',
        border: '1px solid rgba(255, 255, 255, 0.14)',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        flexWrap: 'wrap',
        fontStyle: 'normal',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '3px 8px',
            borderRadius: 999,
            background: '#ffffff',
            color: '#090a0c',
            fontSize: 10.5,
            fontWeight: 700,
            letterSpacing: '0.02em',
            flexShrink: 0,
          }}
        >
          <LuSparkles size={11} />
          {versionLabel}
        </span>

        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontSize: 12.5,
              fontWeight: 600,
              color: '#ffffff',
              lineHeight: 1.35,
            }}
          >
            {titleText}
          </div>
          {detailText && (
            <div
              style={{
                fontSize: 11.5,
                color: '#aeb6c2',
                lineHeight: 1.4,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              {detailText}
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        {updaterStatus === 'available' && (
          <button
            type="button"
            onClick={() => void startDownload()}
            style={{
              padding: '5px 11px',
              borderRadius: 8,
              border: 'none',
              background: '#ffffff',
              color: '#090a0c',
              fontSize: 11.5,
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              cursor: 'pointer',
            }}
          >
            <LuDownload size={12} />
            Actualizar ahora
          </button>
        )}

        {updaterStatus === 'downloaded' && (
          <button
            type="button"
            onClick={() => void installUpdate()}
            style={{
              padding: '5px 11px',
              borderRadius: 8,
              border: 'none',
              background: '#ffffff',
              color: '#090a0c',
              fontSize: 11.5,
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              cursor: 'pointer',
            }}
          >
            <LuRefreshCw size={12} />
            Reiniciar y aplicar
          </button>
        )}

        <button
          type="button"
          onClick={() => openExternalUrl(MOODM_TELEGRAM_GROUP_URL)}
          style={{
            padding: '5px 10px',
            borderRadius: 8,
            border: '1px solid rgba(255, 255, 255, 0.14)',
            background: 'rgba(255, 255, 255, 0.06)',
            color: '#e6eaef',
            fontSize: 11.5,
            fontWeight: 500,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            cursor: 'pointer',
          }}
        >
          <LuSend size={11} />
          Ver en Telegram
          <LuExternalLink size={10} />
        </button>

        <button
          type="button"
          aria-label="Cerrar aviso de actualización"
          title="Ocultar aviso"
          onClick={() => {
            if (latestUnreadUpdate) markRead(latestUnreadUpdate.id);
            setDismissedVersion(versionLabel);
          }}
          style={{
            width: 24,
            height: 24,
            borderRadius: 6,
            border: '1px solid rgba(255, 255, 255, 0.1)',
            background: 'transparent',
            color: '#9aa2ad',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <LuX size={12} />
        </button>
      </div>
    </div>
  );
}

export function NotificationsBell() {
  const navigate = useNavigate();
  const items = useNotificationsStore((s) => s.items);
  const markRead = useNotificationsStore((s) => s.markRead);
  const markAllRead = useNotificationsStore((s) => s.markAllRead);
  const removeItem = useNotificationsStore((s) => s.removeItem);
  const clearAll = useNotificationsStore((s) => s.clearAll);

  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread' | 'updates'>('all');
  const rootRef = useRef<HTMLDivElement>(null);

  const unreadCount = items.filter((i) => !i.read).length;
  const updatesCount = items.filter((i) => i.kind === 'update').length;
  const visible =
    filter === 'unread'
      ? items.filter((i) => !i.read)
      : filter === 'updates'
        ? items.filter((i) => i.kind === 'update')
        : items;

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      style={{
        position: 'relative',
        marginRight: 162,
        WebkitAppRegion: 'no-drag',
        fontStyle: 'normal',
      } as React.CSSProperties}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Notificaciones"
        title="Novedades y notificaciones"
        style={{
          position: 'relative',
          height: 28,
          padding: '0 10px',
          borderRadius: 999,
          border: `1px solid ${open ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.12)'}`,
          background: open ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.05)',
          color: '#eef1f4',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          fontSize: 11.5,
          fontWeight: 500,
          fontStyle: 'normal',
          cursor: 'pointer',
          transition: 'background 0.18s ease, border-color 0.18s ease',
        }}
      >
        <LuBell size={13} />
        <span>Avisos</span>
        {unreadCount > 0 && (
          <span
            style={{
              minWidth: 16,
              height: 16,
              padding: '0 5px',
              borderRadius: 999,
              background: '#ffffff',
              color: '#090a0c',
              fontSize: 10,
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Centro de notificaciones"
          style={{
            position: 'absolute',
            top: 38,
            right: 0,
            width: 388,
            maxHeight: 500,
            borderRadius: 18,
            background: '#111418',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            boxShadow: '0 24px 64px rgba(0, 0, 0, 0.72)',
            color: '#f2f4f7',
            zIndex: 999,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            fontStyle: 'normal',
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: '14px 16px 12px',
              borderBottom: '1px solid rgba(255,255,255,0.08)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <strong
                  style={{
                    fontWeight: 600,
                    fontSize: 15,
                    fontStyle: 'normal',
                    letterSpacing: '-0.015em',
                    color: '#ffffff',
                  }}
                >
                  Notificaciones y Novedades
                </strong>
                <span
                  style={{
                    fontSize: 10,
                    padding: '2px 7px',
                    borderRadius: 999,
                    border: '1px solid rgba(255,255,255,0.14)',
                    background: 'rgba(255,255,255,0.05)',
                    color: '#a8b0ba',
                    fontFamily: 'ui-monospace, Consolas, monospace',
                  }}
                >
                  v{APP_VERSION}
                </span>
              </div>
              <span style={{ fontSize: 11, color: '#8e949a' }}>
                Cada actualización y cambio nuevo aparece aquí
              </span>
            </div>

            <div style={{ display: 'inline-flex', gap: 6 }}>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  title="Marcar todas como leídas"
                  style={{
                    padding: '5px 9px',
                    borderRadius: 8,
                    border: '1px solid rgba(255,255,255,0.12)',
                    background: 'rgba(255,255,255,0.06)',
                    color: '#e5e9ee',
                    fontSize: 11,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <LuCheckCheck size={12} /> Leídas
                </button>
              )}
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={clearAll}
                  title="Limpiar notificaciones"
                  aria-label="Limpiar todas las notificaciones"
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 8,
                    border: '1px solid rgba(255,255,255,0.1)',
                    background: 'rgba(255,255,255,0.04)',
                    color: '#8e949a',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <LuTrash2 size={12} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Cerrar panel"
                aria-label="Cerrar notificaciones"
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 8,
                  border: '1px solid rgba(255,255,255,0.14)',
                  background: 'rgba(255,255,255,0.06)',
                  color: '#e5e9ee',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <LuX size={14} />
              </button>
            </div>
          </div>

          {/* Filter Pills */}
          <div
            style={{
              padding: '9px 16px',
              display: 'flex',
              gap: 6,
              borderBottom: '1px solid rgba(255,255,255,0.06)',
              background: 'rgba(255,255,255,0.02)',
            }}
          >
            {(
              [
                ['all', `Todas (${items.length})`],
                ['updates', `Novedades (${updatesCount})`],
                ['unread', `No leídas (${unreadCount})`],
              ] as const
            ).map(([key, label]) => {
              const active = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  style={{
                    padding: '5px 10px',
                    borderRadius: 8,
                    border: active ? '1px solid rgba(255,255,255,0.28)' : '1px solid rgba(255,255,255,0.08)',
                    background: active ? '#ffffff' : 'rgba(255,255,255,0.04)',
                    color: active ? '#090a0c' : '#a8b0ba',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* List */}
          <div
            style={{
              overflowY: 'auto',
              flex: 1,
              padding: '10px 12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            {visible.length === 0 ? (
              <p
                style={{
                  margin: '28px 0',
                  textAlign: 'center',
                  fontSize: 12.5,
                  color: '#8e949a',
                }}
              >
                No tienes avisos {filter === 'unread' ? 'pendientes' : 'todavía'}.
              </p>
            ) : (
              visible.map((item) => (
                <div
                  key={item.id}
                  onClick={() => {
                    markRead(item.id);
                    if (item.actionRoute) {
                      setOpen(false);
                      navigate(item.actionRoute);
                    }
                  }}
                  style={{
                    padding: '11px 12px',
                    borderRadius: 12,
                    background: item.read ? 'rgba(255, 255, 255, 0.025)' : 'rgba(255, 255, 255, 0.065)',
                    border: `1px solid ${item.read ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.18)'}`,
                    cursor: item.actionRoute ? 'pointer' : 'default',
                    display: 'flex',
                    gap: 10,
                    alignItems: 'flex-start',
                  }}
                >
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      background: 'rgba(255, 255, 255, 0.08)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      color: '#ffffff',
                      display: 'grid',
                      placeItems: 'center',
                      flexShrink: 0,
                      marginTop: 1,
                    }}
                  >
                    <KindIcon kind={item.kind} />
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: 12.5, fontWeight: 600, color: '#ffffff' }}>
                        {item.title}
                      </strong>
                      <small style={{ fontSize: 10.5, color: '#8e949a', whiteSpace: 'nowrap' }}>
                        {formatAgo(item.createdAt)}
                      </small>
                    </div>
                    <p
                      style={{
                        margin: '4px 0 0',
                        fontSize: 12,
                        lineHeight: 1.42,
                        color: '#b5bcc5',
                      }}
                    >
                      {item.body}
                    </p>

                    {(item.actionUrl || item.kind === 'update') && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          markRead(item.id);
                          openExternalUrl(item.actionUrl || MOODM_TELEGRAM_GROUP_URL);
                        }}
                        style={{
                          marginTop: 8,
                          padding: '4px 10px',
                          borderRadius: 8,
                          border: '1px solid rgba(255, 255, 255, 0.16)',
                          background: 'rgba(255, 255, 255, 0.07)',
                          color: '#ffffff',
                          fontSize: 11,
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          cursor: 'pointer',
                        }}
                      >
                        <LuSend size={11} />
                        Ver detalles en Telegram
                        <LuExternalLink size={10} />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    aria-label="Eliminar notificación"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeItem(item.id);
                    }}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: '#8e949a',
                      cursor: 'pointer',
                      padding: 2,
                    }}
                  >
                    <LuX size={12} />
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Footer */}
          <div
            style={{
              padding: '10px 14px',
              borderTop: '1px solid rgba(255,255,255,0.08)',
              background: 'rgba(255,255,255,0.02)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <button
              type="button"
              onClick={() => openExternalUrl(MOODM_TELEGRAM_GROUP_URL)}
              style={{
                padding: '6px 11px',
                borderRadius: 8,
                border: '1px solid rgba(255, 255, 255, 0.16)',
                background: 'rgba(255, 255, 255, 0.08)',
                color: '#ffffff',
                fontSize: 11.5,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <LuSend size={12} />
              Grupo Moodm Oficial
              <LuExternalLink size={11} />
            </button>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate('/settings');
              }}
              style={{
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.1)',
                background: 'rgba(255,255,255,0.04)',
                color: '#c8cfd8',
                fontSize: 11.5,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                cursor: 'pointer',
              }}
            >
              <LuSlidersHorizontal size={11} />
              Ajustes
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

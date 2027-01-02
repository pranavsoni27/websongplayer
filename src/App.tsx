import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, NavLink, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ErrorInfo, FormEvent, KeyboardEvent as ReactKeyboardEvent, PropsWithChildren, ReactNode } from "react";
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, AudioLines, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Clock3, Disc3, ExternalLink,
  FastForward, Heart, Home, ListMusic, LoaderCircle, LogOut, Menu, Moon, MoreHorizontal, Music2, Pause, Play, Plus,
  MessageCircle, Repeat2, Rewind, Search, Settings, Shuffle, SkipBack, SkipForward, SlidersHorizontal, Sun, ThumbsUp, TriangleAlert, Volume2, VolumeX, X,
  StopCircle, Maximize, Minimize,
} from "lucide-react";
import { api, artistFromChannel, clearSnapshots, formatCount, formatTime, getCached, getPlaylists, getTracks, parseDuration, purgeExpiredSnapshots, saveSnapshot, thumbnailUrl } from "./lib/api";
import { clearAppError, reportAppError, useAppErrors } from "./lib/errors";
import { shuffled, usePlayer } from "./lib/player";
import type { CommentPage, Playlist, Track, VideoComment } from "./types";
import type { YTPlayer } from "./env";

const navItems = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/liked", label: "Liked music", icon: Heart },
  { to: "/playlists", label: "Playlists", icon: ListMusic },
  { to: "/artists", label: "Artists", icon: Disc3 },
];

export function AppErrorAlert({ className = "" }: { className?: string }) {
  const notices = useAppErrors((state) => state.notices);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!notices.length) setOpen(false);
  }, [notices.length]);
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);

  if (!notices.length) return null;
  return <div className={`app-alert ${className}`}>
    <button className="icon-btn app-alert-trigger" type="button" aria-label={`Show ${notices.length} active app errors`} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      <TriangleAlert size={18} /><span className="app-alert-count" aria-hidden="true">{notices.length > 99 ? "99+" : notices.length}</span>
    </button>
    {open && <div className="app-alert-panel" role="status">
      <div className="app-alert-heading"><TriangleAlert size={16} /><b>App errors</b><button className="icon-btn" type="button" aria-label="Close app errors" onClick={() => setOpen(false)}><X size={15} /></button></div>
      <div className="app-alert-list">{notices.map((notice) => <div className="app-alert-item" key={notice.id}>
        <p>{notice.message}</p>
        {notice.id === "unavailable-videos" && <a href="https://www.youtube.com/playlist?list=LL" target="_blank" rel="noreferrer">Open your likes on YouTube <ExternalLink size={12} /></a>}
      </div>)}</div>
    </div>}
  </div>;
}

function useAppBack() {
  const navigate = useNavigate();
  return () => {
    const index = window.history.state && typeof window.history.state.idx === "number"
      ? window.history.state.idx
      : 0;
    if (index > 0) navigate(-1);
    else navigate("/");
  };
}

// ✅ NEW: A shared tooltip layer keeps icon labels visible on hover and keyboard focus.
export function GlobalTooltips() {
  const [tooltip, setTooltip] = useState<{ text: string; x: number; y: number; left: number; top: number } | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active: HTMLElement | null = null;
    let timer = 0;
    const findTarget = (target: EventTarget | null): HTMLElement | null => {
      if (!(target instanceof Element)) return null;
      return target.closest<HTMLElement>("button[aria-label], a[aria-label], [role=button][aria-label], button[title], a[title]");
    };
    const show = (target: HTMLElement | null, delay: number) => {
      if (!target) return;
      const text = target.getAttribute("aria-label") ?? target.dataset.tooltip ?? target.getAttribute("title");
      if (!text) return;
      if (target.hasAttribute("title")) {
        target.dataset.tooltip = text;
        target.removeAttribute("title");
      }
      active = target;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const rect = target.getBoundingClientRect();
        setTooltip({ text, x: rect.left + rect.width / 2, y: rect.bottom, left: 0, top: 0 });
      }, delay);
    };
    const hide = (target: HTMLElement | null) => {
      if (!target || target !== active) return;
      window.clearTimeout(timer);
      active = null;
      setTooltip(null);
    };
    const onPointerOver = (event: PointerEvent) => {
      const target = findTarget(event.target);
      if (target && !target.contains(event.relatedTarget as Node | null)) show(target, 350);
    };
    const onPointerOut = (event: PointerEvent) => {
      const target = findTarget(event.target);
      if (target && !target.contains(event.relatedTarget as Node | null)) hide(target);
    };
    const onFocusIn = (event: FocusEvent) => show(findTarget(event.target), 0);
    const onFocusOut = (event: FocusEvent) => hide(findTarget(event.target));
    document.addEventListener("pointerover", onPointerOver);
    document.addEventListener("pointerout", onPointerOut);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerover", onPointerOver);
      document.removeEventListener("pointerout", onPointerOut);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  useLayoutEffect(() => {
    if (!tooltip || !tooltipRef.current) return;
    const rect = tooltipRef.current.getBoundingClientRect();
    const left = Math.max(8, Math.min(tooltip.x - rect.width / 2, window.innerWidth - rect.width - 8));
    const below = tooltip.y + rect.height + 8 < window.innerHeight;
    const top = below ? tooltip.y + 8 : Math.max(8, tooltip.y - rect.height - 8);
    if (left !== tooltip.left || top !== tooltip.top) setTooltip({ ...tooltip, left, top });
  }, [tooltip?.text, tooltip?.x, tooltip?.y]);

  if (!tooltip) return null;
  return createPortal(<div ref={tooltipRef} className="custom-tooltip" role="tooltip" style={{ left: tooltip.left, top: tooltip.top }}>
    {tooltip.text}
  </div>, document.body);
}

function useLibrary(connected: boolean) {
  const client = useQueryClient();
  const tracks = useQuery({
    queryKey: ["liked"],
    queryFn: async () => {
      const result = await getTracks();
      try {
        await saveSnapshot("liked", result);
      } catch (error) {
        reportAppError("library:liked", error instanceof Error ? error.message : "Could not load your liked videos.");
        throw error;
      }
      clearAppError("library:liked");
      return result;
    },
    enabled: connected,
    staleTime: 5 * 60 * 1000,
  });
  const playlists = useQuery({
    queryKey: ["playlists"],
    queryFn: async () => {
      const result = await getPlaylists();
      try {
        await saveSnapshot("playlists", result);
      } catch (error) {
        reportAppError("library:playlists", error instanceof Error ? error.message : "Could not load your playlists.");
        throw error;
      }
      clearAppError("library:playlists");
      return result;
    },
    enabled: connected,
    staleTime: 5 * 60 * 1000,
  });
  useEffect(() => {
    if (!connected) return;
    void Promise.all([
      getCached<Track[]>("liked").then((value) => {
        if (value && !client.getQueryData(["liked"])) client.setQueryData(["liked"], value);
      }),
      getCached<Playlist[]>("playlists").then((value) => {
        if (value && !client.getQueryData(["playlists"])) client.setQueryData(["playlists"], value);
      }),
    ]);
  }, [connected, client]);
  return { tracks, playlists };
}

function App() {
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const homeHistoryPrepared = useRef(false);
  const [reconnect, setReconnect] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(() =>
    localStorage.getItem("SongKart-theme") === "light" ? "light" : "dark");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem("SongKart-sidebar-collapsed") === "true");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const session = useQuery({
    queryKey: ["session"],
    queryFn: () => api<{ connected: boolean }>("session"),
    retry: false,
    staleTime: 4 * 60 * 1000,
  });
  const reconnectRequired = reconnect;
  const offlineFallback = session.isError && !reconnectRequired && localStorage.getItem("SongKart-connected") === "yes";
  const connected = session.data?.connected === true || offlineFallback;
  const { tracks, playlists } = useLibrary(connected);

  // ✅ FIX: Make Home the in-app fallback entry for a browser opened directly on an inner route.
  useEffect(() => {
    if (homeHistoryPrepared.current) return;
    homeHistoryPrepared.current = true;
    const index = window.history.state && typeof window.history.state.idx === "number"
      ? window.history.state.idx
      : 0;
    if (location.pathname !== "/" && index === 0) {
      const currentPath = `${location.pathname}${location.search}${location.hash}`;
      navigate("/", { replace: true });
      navigate(currentPath);
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("SongKart-theme", theme);
  }, [theme]);
  useEffect(() => {
    localStorage.setItem("SongKart-sidebar-collapsed", String(sidebarCollapsed));
  }, [sidebarCollapsed]);
  useEffect(() => {
    clearAppError("app-render");
    clearAppError("player-render");
    clearAppError("unhandled-rejection");
    clearAppError("runtime-error");
    void purgeExpiredSnapshots().then(() => clearAppError("library-cache")).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : "Could not clear expired library data.";
      console.error("SongKart could not clear expired library data.", error);
      reportAppError("library-cache", message);
    });
  }, []);
  useEffect(() => {
    const reportUnhandledRejection = (event: PromiseRejectionEvent) => {
      const message = event.reason instanceof Error ? event.reason.message : String(event.reason ?? "An asynchronous operation failed.");
      reportAppError("unhandled-rejection", message);
    };
    const reportRuntimeError = (event: ErrorEvent) => {
      reportAppError("runtime-error", event.message || "An unexpected runtime error occurred.");
    };
    window.addEventListener("unhandledrejection", reportUnhandledRejection);
    window.addEventListener("error", reportRuntimeError);
    return () => {
      window.removeEventListener("unhandledrejection", reportUnhandledRejection);
      window.removeEventListener("error", reportRuntimeError);
    };
  }, []);
  useEffect(() => {
    if (session.data?.connected) localStorage.setItem("SongKart-connected", "yes");
    else if (session.data?.connected === false) localStorage.removeItem("SongKart-connected");
  }, [session.data?.connected]);
  useEffect(() => {
    const showReconnect = () => setReconnect(true);
    window.addEventListener("SongKart:reconnect", showReconnect);
    return () => window.removeEventListener("SongKart:reconnect", showReconnect);
  }, []);
  useEffect(() => {
    const showUnavailable = (event: Event) => {
      const count = Number((event as CustomEvent<number>).detail);
      if (!Number.isSafeInteger(count) || count < 0) {
        reportAppError("api:liked-skipped-count", "The library returned an invalid unavailable-video count.");
      } else {
        clearAppError("api:liked-skipped-count");
        if (count > 0) reportAppError("unavailable-videos", `${count} liked video${count === 1 ? "" : "s"} cannot be embedded and were left out.`);
        else clearAppError("unavailable-videos");
      }
    };
    window.addEventListener("SongKart:unavailable", showUnavailable);
    return () => window.removeEventListener("SongKart:unavailable", showUnavailable);
  }, []);
  useEffect(() => {
    const closeMenu = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", closeMenu);
    return () => window.removeEventListener("keydown", closeMenu);
  }, []);

  if (session.isPending) return <div className="boot"><div className="brand-mark"><AudioLines /></div><span className="boot-label">Tuning your space</span></div>;
  if (!connected) {
    if (location.pathname === "/privacy" || location.pathname === "/terms") {
      return <div className="public-info"><InfoPage type={location.pathname === "/privacy" ? "privacy" : "terms"} /></div>;
    }
    return <ConnectScreen reconnect={reconnect} cancelled={new URLSearchParams(location.search).has("connect")} />;
  }

  const libraryTracks = tracks.data ?? [];
  const onDisconnect = async () => {
    let disconnectApiSucceeded = false;
    try {
      await api("disconnect", { method: "POST" });
      disconnectApiSucceeded = true;
      await clearSnapshots();
      useAppErrors.getState().clearAll();
      usePlayer.getState().clear();
      usePlayer.setState({ history: [] });
      localStorage.removeItem("SongKart-player");
      localStorage.removeItem("SongKart-position");
      localStorage.removeItem("SongKart-theme");
      localStorage.removeItem("SongKart-connected");
      await queryClient.clear();
      setReconnect(false);
      await session.refetch();
    } catch (error) {
      if (disconnectApiSucceeded) reportAppError("disconnect", error instanceof Error ? error.message : "Could not disconnect.");
      window.alert(error instanceof Error ? error.message : "Could not disconnect.");
    }
  };
  const sync = async () => {
    await Promise.all([tracks.refetch({ throwOnError: true }), playlists.refetch({ throwOnError: true })]);
  };
  const closeSidebarOnMobile = () => setMobileMenuOpen(false);

  return (
    <div className={`app-shell ${sidebarCollapsed ? "sidebar-mini" : ""} ${mobileMenuOpen ? "mobile-menu-open" : ""}`} data-theme={theme}>
      <aside className={`sidebar ${mobileMenuOpen ? "drawer-open" : ""}`}>
        <div className="side-label side-label-row space-header"><span>YOUR SPACE</span><button className="icon-btn sidebar-size-toggle" type="button" aria-label={sidebarCollapsed ? "Expand menu" : "Shrink menu"} title={sidebarCollapsed ? "Expand menu" : "Shrink menu"} onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}>{sidebarCollapsed ? <ChevronRight size={20} /> : <ChevronLeft size={20} />}</button></div>
        <nav className="side-nav" aria-label="Main navigation">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} aria-label={label} title={label} onClick={closeSidebarOnMobile} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
            </NavLink>
          ))}
          <NavLink to="/search" aria-label="Search" title="Search" onClick={closeSidebarOnMobile} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}><Search size={18} /><span>Search</span></NavLink>
        </nav>
        <div className="side-divider" />
        <div className="side-label side-label-row playlist-header">YOUR PLAYLISTS <span>{playlists.data?.length ?? 0}</span></div>
        <nav className="playlist-nav">
          {(playlists.data ?? []).slice(0, 7).map((playlist) => <Link key={playlist.id} to={`/playlist/${playlist.id}`} onClick={closeSidebarOnMobile}>{playlist.title}</Link>)}
          {!playlists.data?.length && <span className="side-empty">Your playlists will appear here</span>}
        </nav>
        <div className="sidebar-bottom">
          <div className="connection"><span className="connection-dot" /><span className="connection-label">Connected to YouTube</span></div>
          <NavLink to="/settings" className="nav-link" aria-label="Settings" title="Settings" onClick={closeSidebarOnMobile}><Settings size={18} /><span>Settings</span></NavLink>
        </div>
      </aside>
      {mobileMenuOpen && <button className="scrim" onClick={() => setMobileMenuOpen(false)} aria-label="Close navigation" />}

      <main className={`main-content ${location.pathname === "/now-playing" ? "main-now-playing" : ""}`}>
        <header className="topbar">
          <div className="topbar-left"><Link to="/" className="brand topbar-brand" aria-label="SongKart home"><span className="brand-mark"><AudioLines size={20} /></span><span>SongKart</span></Link><div className="breadcrumb"><span className="breadcrumb-root">Your Library</span><span className="breadcrumb-divider">/</span><b>{pageTitle(location.pathname)}</b></div></div>
          <div className="topbar-actions">
            <button type="button" className="icon-btn menu-toggle" aria-label={mobileMenuOpen ? "Close menu" : "Open menu"} aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen((open) => !open)}>{mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}</button>
            <Link to="/search" className="top-search" aria-label="Search your library"><Search size={16} /><span>Find a song, artist…</span><kbd>⌘ K</kbd></Link>
            <button className="icon-btn theme-toggle" aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}</button>
            <AppErrorAlert />
          </div>
        </header>
        {offlineFallback && <div className="offline-banner" role="status">Offline — showing the library cached on this device. Playback and sync need a connection.</div>}
        <div className="page-scroll">
          <Routes>
            <Route path="/" element={<HomePage tracks={libraryTracks} loading={tracks.isLoading} error={tracks.error} playlists={playlists.data ?? []} />} />
            <Route path="/liked" element={<LikedPage tracks={libraryTracks} loading={tracks.isLoading} error={tracks.error} />} />
            <Route path="/playlists" element={<PlaylistsPage playlists={playlists.data ?? []} loading={playlists.isLoading} />} />
            <Route path="/playlist/:id" element={<PlaylistDetail />} />
            <Route path="/artists" element={<ArtistsPage tracks={libraryTracks} loading={tracks.isLoading} error={tracks.error} />} />
            <Route path="/search" element={<SearchPage tracks={libraryTracks} />} />
            <Route path="/settings" element={<SettingsPage theme={theme} setTheme={setTheme} sync={sync} onDisconnect={onDisconnect} syncing={tracks.isFetching || playlists.isFetching} />} />
            <Route path="/privacy" element={<InfoPage type="privacy" />} />
            <Route path="/terms" element={<InfoPage type="terms" />} />
            <Route path="/now-playing" element={<NowPlayingPage />} />
            <Route path="*" element={<HomePage tracks={libraryTracks} loading={tracks.isLoading} error={tracks.error} playlists={playlists.data ?? []} />} />
          </Routes>
        </div>
      </main>
      <PlayerDockBoundary><PlayerDock /></PlayerDockBoundary>
      <nav className="mobile-nav" aria-label="Mobile navigation">{navItems.slice(0, 4).map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} onClick={closeSidebarOnMobile} className={({ isActive }) => isActive ? "mobile-active" : ""}><Icon size={19} /><span>{label === "Liked music" ? "Liked" : label}</span></NavLink>)}</nav>
    </div>
  );
}

function pageTitle(path: string): string {
  if (path === "/") return "Home";
  if (path.startsWith("/playlist/")) return "Playlist";
  return path.slice(1).split("-").map((part) => part[0]?.toUpperCase() + part.slice(1)).join(" ");
}

function ConnectScreen({ reconnect, cancelled }: { reconnect: boolean; cancelled: boolean }) {
  return <div className="connect-screen">
    <AppErrorAlert className="connect-error-alert" />
    <div className="connect-orbit orbit-one" /><div className="connect-orbit orbit-two" />
    <div className="connect-card">
      <div className="brand connect-brand"><div className="brand-mark"><AudioLines size={21} /></div><span>SongKart</span></div>
      <div className="connect-kicker"><span /> YOUR MUSIC, IN ITS ELEMENT</div>
      <h1>A little more<br /><em>you</em> in every day.</h1>
      <p>Your liked music and playlists, brought together in one calm, personal listening space.</p>
      {(reconnect || cancelled) && <div className="connect-note">{cancelled ? "Connection was cancelled. You can try whenever you're ready." : "Your YouTube connection needs a refresh. Reconnect to continue."}</div>}
      <a className="primary-btn connect-button" href="/.netlify/functions/auth-start"><span>Connect YouTube</span><ArrowRight size={17} /></a>
      <div className="privacy-caption"><span className="privacy-lock">⌑</span> Private by design <span>·</span> Disconnect any time</div>
      <div className="connect-legal"><Link to="/privacy">Privacy</Link><span>·</span><Link to="/terms">Terms</Link></div>
    </div>
    <div className="connect-foot"><span>SongKart / PERSONAL LISTENING</span><span>01 — YOUR LIBRARY</span></div>
  </div>;
}

function BackButton({ label = "Back", className = "" }: { label?: string; className?: string }) {
  const goBack = useAppBack();
  return <button className={`back-link ${className}`} type="button" aria-label={label} onClick={goBack}><ArrowLeft size={18} /><span>{label}</span></button>;
}

function PageIntro({ eyebrow, title, description, action }: { eyebrow: string; title: string; description?: string; action?: React.ReactNode }) {
  const { pathname } = useLocation();
  return <div className="page-intro"><div className="page-intro-main">{pathname !== "/" && <BackButton className="page-back-button" />}<div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{description && <p>{description}</p>}</div></div>{action}</div>;
}

function DropdownField({ ariaLabel, value, options, onChange, placement = "down" }: {
  ariaLabel: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
  placement?: "up" | "down";
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    optionRefs.current[selectedIndex]?.focus();
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open, selectedIndex]);

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const currentIndex = optionRefs.current.indexOf(event.target as HTMLButtonElement);
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === "Tab") {
      setOpen(false);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const nextIndex = Math.max(0, Math.min(options.length - 1, currentIndex + direction));
      optionRefs.current[nextIndex]?.focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      optionRefs.current[event.key === "Home" ? 0 : options.length - 1]?.focus();
    }
  };

  return <div ref={rootRef} className={`dropdown-field ${open ? "dropdown-open" : ""}`}>
    <button
      ref={triggerRef}
      type="button"
      className="dropdown-trigger"
      aria-label={ariaLabel}
      aria-haspopup="listbox"
      aria-expanded={open}
      onClick={() => setOpen((current) => !current)}
      onKeyDown={(event) => {
        if (event.key === "ArrowDown" && !open) {
          event.preventDefault();
          setOpen(true);
        }
      }}
    >
      <span>{options.find((option) => option.value === value)?.label ?? value}</span>
      <ChevronDown size={13} />
    </button>
    {open && <div className={`dropdown-menu dropdown-menu-${placement}`} role="listbox" aria-label={ariaLabel} onKeyDown={handleMenuKeyDown}>
      {options.map((option, index) => <button
        key={option.value}
        ref={(element) => { optionRefs.current[index] = element; }}
        type="button"
        role="option"
        aria-selected={option.value === value}
        className={option.value === value ? "dropdown-option selected" : "dropdown-option"}
        onClick={() => {
          onChange(option.value);
          setOpen(false);
          triggerRef.current?.focus();
        }}
      >
        {option.label}
      </button>)}
    </div>}
  </div>;
}

function thumbnail(track: Track | Playlist): string {
  return thumbnailUrl(track);
}

function TrackEngagement({ track }: { track: Track }) {
  return <span className="track-engagement" aria-label="YouTube engagement">
    <span title={`${formatCount(track.likeCount)} likes`}><ThumbsUp size={12} aria-hidden="true" />{formatCount(track.likeCount)}</span>
    <span title={`${formatCount(track.commentCount)} comments`}><MessageCircle size={12} aria-hidden="true" />{formatCount(track.commentCount)}</span>
  </span>;
}

// ✅ NEW: Rating and comments stay attached to the active video, not to navigation state.
function TrackActions({ track }: { track: Track }) {
  const queryClient = useQueryClient();
  const likedTracks = useQuery({ queryKey: ["liked"], queryFn: getTracks, enabled: false }).data ?? [];
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [localError, setLocalError] = useState("");
  const liked = likedTracks.some((item) => item.id === track.id);

  useEffect(() => {
    setCommentsOpen(false);
    setLocalError("");
  }, [track.id]);

  const toggleLike = async () => {
    if (pending) return;
    setPending(true);
    setLocalError("");
    const rating = liked ? "none" : "like";
    try {
      await api<{ ok: true; rating: string }>("rate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: track.id, rating }),
      });
      const current = queryClient.getQueryData<Track[]>(["liked"]) ?? [];
      const updated = rating === "like"
        ? current.some((item) => item.id === track.id) ? current : [track, ...current]
        : current.filter((item) => item.id !== track.id);
      queryClient.setQueryData(["liked"], updated);
      try {
        await saveSnapshot("liked", updated);
        clearAppError("library:liked");
      } catch (error) {
        reportAppError("library:liked", error instanceof Error ? error.message : "Your YouTube rating changed, but the local library could not be saved.");
      }
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "YouTube could not update this video's rating.");
    } finally {
      setPending(false);
    }
  };

  return <div className="video-actions">
    <button className={`video-action like-action ${liked ? "is-liked" : ""}`} type="button" aria-label={liked ? "Unlike this video on YouTube" : "Like this video on YouTube"} aria-pressed={liked} disabled={pending} onClick={() => void toggleLike()}>
      <ThumbsUp size={19} fill="currentColor" /><span>{formatCount(track.likeCount)}</span>
    </button>
    <button className="video-action comments-action" type="button" aria-label={`View ${formatCount(track.commentCount)} comments`} onClick={() => setCommentsOpen(true)}>
      <MessageCircle size={19} /><span>{formatCount(track.commentCount)}</span>
    </button>
    {localError && <span className="video-action-error" role="status">{localError}</span>}
    <CommentsDialog track={track} open={commentsOpen} onClose={() => setCommentsOpen(false)} />
  </div>;
}

function CommentsDialog({ track, open, onClose }: { track: Track; open: boolean; onClose: () => void }) {
  const listRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const comments = useInfiniteQuery({
    queryKey: ["comments", track.id],
    queryFn: ({ pageParam }) => api<CommentPage>(`comments?videoId=${encodeURIComponent(track.id)}&pageToken=${encodeURIComponent(pageParam)}`),
    initialPageParam: "",
    getNextPageParam: (page) => page.nextPageToken,
    enabled: open,
    retry: false,
  });
  const items = comments.data?.pages.flatMap((page) => page.comments) ?? [];

  useEffect(() => {
    if (!open || !comments.hasNextPage || !sentinelRef.current || !listRef.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting) && !comments.isFetchingNextPage) {
        void comments.fetchNextPage();
      }
    }, { root: listRef.current, rootMargin: "0px 0px 100px" });
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [open, comments.hasNextPage, comments.isFetchingNextPage, comments.fetchNextPage]);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open, onClose]);

  if (!open) return null;
  const errorMessage = comments.error instanceof Error ? comments.error.message : "";
  return createPortal(<div className="comments-overlay" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <section className="comments-dialog" role="dialog" aria-modal="true" aria-labelledby="comments-title">
      <header className="comments-header">
        <div><h2 id="comments-title">Comments</h2><p>{track.title}</p></div>
        <button className="icon-btn comments-close" type="button" aria-label="Close comments" onClick={onClose}><X size={22} /></button>
      </header>
      <div className="comments-list" ref={listRef}>
        {comments.isPending && <div className="comments-loading"><span /><span /><span /></div>}
        {comments.error && <div className="comments-message" role="status">
          {errorMessage === "Comments are turned off for this video."
            ? "Comments are turned off for this video."
            : "Comments couldn't be loaded right now. YouTube may not expose them for this video."}
        </div>}
        {!comments.isPending && !comments.error && items.length === 0 && <div className="comments-message">No comments yet.</div>}
        {items.map((comment) => <CommentItem key={comment.id} comment={comment} />)}
        {comments.isFetchingNextPage && <div className="comments-loading"><span /><span /><span /></div>}
        {comments.isFetchNextPageError && <button className="comments-more" onClick={() => void comments.fetchNextPage()}>Couldn’t load more comments · Try again</button>}
        {comments.hasNextPage && !comments.isFetchNextPageError && <div className="comments-sentinel" ref={sentinelRef}><button className="comments-more" onClick={() => void comments.fetchNextPage()}>Load more comments</button></div>}
      </div>
    </section>
  </div>, document.body);
}

function CommentItem({ comment }: { comment: VideoComment }) {
  const time = relativeCommentTime(comment.publishedAt);
  return <article className="comment-item">
    <div className="comment-avatar"><span>{comment.authorName.trim().charAt(0).toUpperCase() || "Y"}</span>{comment.avatarUrl && <img src={comment.avatarUrl} alt="" loading="lazy" onError={(event) => event.currentTarget.remove()} />}</div>
    <div className="comment-copy"><div className="comment-byline"><b>{comment.authorName}</b><time dateTime={comment.publishedAt}>{time}</time></div><p>{comment.text}</p></div>
  </article>;
}

function relativeCommentTime(value: string): string {
  const published = Date.parse(value);
  if (!Number.isFinite(published)) return "Time unavailable";
  const seconds = Math.round((published - Date.now()) / 1000);
  const intervals: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ["year", 31_536_000], ["month", 2_592_000], ["week", 604_800],
    ["day", 86_400], ["hour", 3_600], ["minute", 60],
  ];
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  for (const [unit, size] of intervals) {
    if (Math.abs(seconds) >= size) return formatter.format(Math.round(seconds / size), unit);
  }
  return formatter.format(seconds, "second");
}

function HomePage({ tracks, loading, error, playlists }: { tracks: Track[]; loading: boolean; error: unknown; playlists: Playlist[] }) {
  const music = tracks.filter((track) => track.categoryId === "10");
  const recent = usePlayer((state) => state.history);
  const topArtists = useMemo(() => artistGroups(music).slice(0, 8), [music]);
  const featured = music[0] ?? tracks[0];
  if (loading && !tracks.length) return <LoadingPage />;
  if (error && !tracks.length) return <ErrorPanel error={error} />;
  if (!tracks.length) return <EmptyState icon={<Heart />} title="Your library starts here" body="Like a few videos on YouTube, then sync to see them here." />;
  return <div className="page home-page">
    <section className="hero">
      {featured && <><div className="hero-backdrop" style={thumbnail(featured) ? { backgroundImage: `linear-gradient(90deg, var(--hero-shade) 4%, rgba(12,13,12,.72) 48%, rgba(12,13,12,.14) 100%), url("${thumbnail(featured)}")` } : undefined} />
        <div className="hero-copy"><span className="hero-tag"><AudioLines size={13} /> YOUR LIBRARY, YOUR MOOD</span><h1>Come back<br />to the <i>feeling.</i></h1><p>A soundtrack shaped by the music you already love.</p><div className="hero-actions"><button className="primary-btn" onClick={() => usePlayer.getState().playNow(featured, music.length ? music : tracks)}><Play size={16} fill="currentColor" /> Play your likes</button><Link className="secondary-btn" to="/liked">Explore library <ArrowRight size={15} /></Link></div></div>
        <div className="hero-index"><span>01</span><span className="hero-line" /><span>YOUR COLLECTION</span></div>
      </>}
    </section>
    <div className="stat-strip"><div><b>{tracks.length}</b><span>liked videos</span></div><i /><div><b>{music.length}</b><span>music picks</span></div><i /><div><b>{playlists.length}</b><span>playlists</span></div><Link to="/settings">Library sync <ArrowRight size={14} /></Link></div>
    <section className="section">
      <div className="section-heading"><div><h2>Recently liked</h2><p>Music from your likes · YouTube doesn’t expose the like date</p></div><Link to="/liked" className="text-link">See all <ArrowRight size={14} /></Link></div>
      {music.length > 0 && <div className="hero-actions library-play-actions"><button className="primary-btn compact" onClick={() => usePlayer.getState().playNow(music[0], music)}><Play size={14} fill="currentColor" /> Play all</button><button className="secondary-btn compact" onClick={() => { const picks = shuffled(music); usePlayer.getState().playNow(picks[0], picks); }}><Shuffle size={14} /> Shuffle all</button></div>}
      <div className="track-row">{music.slice(0, 12).map((track) => <TrackCard key={track.id} track={track} list={music} />)}</div>
    </section>
    <TrackRow title="Recently played" subtitle="Your latest listens on this device" tracks={recent} />
    {topArtists.length > 0 && <ArtistShelf artists={topArtists} />}
    <TrackRow title="A little more of your taste" subtitle="Shuffle picks from your own library" tracks={shuffled(music).slice(0, 8)} />
    {playlists.length > 0 && <section className="section"><div className="section-heading"><div><h2>Your playlists</h2><p>Collections you made on YouTube</p></div><Link to="/playlists" className="text-link">View all <ArrowRight size={14} /></Link></div><div className="playlist-grid">{playlists.slice(0, 4).map((item) => <PlaylistCard key={item.id} playlist={item} />)}</div></section>}
    {tracks.some((track) => track.categoryId !== "10") && <p className="info-note">Your likes include non-music videos. Switch on “Show all liked videos” in Liked Music to browse them.</p>}
  </div>;
}

function artistGroups(tracks: Track[]): Array<[string, Track[]]> {
  const groups = new Map<string, Track[]>();
  tracks.forEach((track) => {
    const artist = artistFromChannel(track.channelTitle);
    groups.set(artist, [...(groups.get(artist) ?? []), track]);
  });
  return [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
}

function ArtistShelf({ artists }: { artists: Array<[string, Track[]]> }) {
  return <section className="section"><div className="section-heading"><div><h2>Top artists in your likes</h2><p>Sorted by the number of music videos in your library</p></div><Link to="/artists" className="text-link">All artists <ArrowRight size={14} /></Link></div><div className="artist-shelf">{artists.map(([artist, songs], index) => <Link key={artist} className="artist-shelf-card" to={`/artists?artist=${encodeURIComponent(artist)}`}><div className={`artist-shelf-art artist-art-${index % 5}`}>{songs[0] && thumbnail(songs[0]) && <img src={thumbnail(songs[0])} alt="" loading="lazy" />}<span><ArrowRight size={16} /></span></div><b>{artist || "Unknown artist"}</b><small>{songs.length} {songs.length === 1 ? "track" : "tracks"}</small></Link>)}</div></section>;
}

function TrackRow({ title, subtitle, tracks }: { title: string; subtitle: string; tracks: Track[] }) {
  if (!tracks.length) return null;
  return <section className="section"><div className="section-heading"><div><h2>{title}</h2><p>{subtitle}</p></div><Link to="/liked" className="text-link">See all <ArrowRight size={14} /></Link></div><div className="track-row">{tracks.map((track) => <TrackCard key={track.id} track={track} list={tracks} />)}</div></section>;
}

function TrackCard({ track, list }: { track: Track; list?: Track[] }) {
  const current = usePlayer((state) => state.queue[state.currentIndex]?.id === track.id);
  const playing = usePlayer((state) => state.isPlaying);
  return <article className={`track-card ${current ? "is-current" : ""}`} onClick={(event) => {
      if (event.target instanceof Element && event.target.closest("button, a")) return;
      usePlayer.getState().playNow(track, list);
    }}>
    <button className="cover-button" aria-label={`Play ${track.title}`} onClick={() => usePlayer.getState().playNow(track, list)}>
      {thumbnail(track) ? <img src={thumbnail(track)} alt="" loading="lazy" /> : <div className="cover-fallback"><Music2 /></div>}
      <span className="cover-play">{current && playing ? <AudioLines size={19} /> : <Play size={18} fill="currentColor" />}</span>
    </button>
    <div className="track-card-info"><button className="track-title" title={track.title} onClick={() => usePlayer.getState().playNow(track, list)}>{track.title}</button><span>{artistFromChannel(track.channelTitle)}</span><TrackEngagement track={track} /></div>
    <button className="add-btn" aria-label={`Add ${track.title} to queue`} title="Add to queue" onClick={() => usePlayer.getState().add(track)}><Plus size={16} /></button>
    <button className="play-next-btn" aria-label={`Play ${track.title} next`} title="Play next" onClick={() => usePlayer.getState().playNext(track)}><SkipForward size={15} /></button>
  </article>;
}

function LikedPage({ tracks, loading, error }: { tracks: Track[]; loading: boolean; error: unknown }) {
  const [all, setAll] = useState(false);
  const [sort, setSort] = useState("recent");
  const [layout, setLayout] = useState<"grid" | "list">(() =>
    localStorage.getItem("SongKart-liked-layout") === "grid" ? "grid" : "list");
  const [query, setQuery] = useState("");
  const visible = useMemo(() => {
    const filtered = tracks.filter((track) => (all || track.categoryId === "10") && `${track.title} ${artistFromChannel(track.channelTitle)}`.toLowerCase().includes(query.toLowerCase()));
    return filtered.sort((a, b) => sort === "title" ? a.title.localeCompare(b.title)
      : sort === "artist" ? artistFromChannel(a.channelTitle).localeCompare(artistFromChannel(b.channelTitle))
        : sort === "duration" ? parseDuration(a.duration) - parseDuration(b.duration)
          : Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  }, [tracks, all, query, sort]);
  if (loading && !tracks.length) return <LoadingPage />;
  if (error && !tracks.length) return <ErrorPanel error={error} />;
  return <div className="page">
    <PageIntro eyebrow="THE GOOD STUFF" title="Liked music" description={`${visible.length} ${all ? "liked videos" : "music picks"} from your YouTube library.`} action={<button className="primary-btn compact" disabled={!visible.length} onClick={() => { const picks = shuffled(visible); usePlayer.getState().playNow(picks[0], picks); }}><Shuffle size={15} /> Shuffle all</button>} />
    <div className="library-toolbar"><label className="filter-input"><Search size={16} /><input placeholder="Filter your likes" value={query} onChange={(event) => setQuery(event.target.value)} /></label><label className="toggle-control"><input type="checkbox" checked={all} onChange={(event) => setAll(event.target.checked)} /><span className="toggle-track" /><span>All liked videos</span></label><div className="toolbar-spacer" /><div className="sort-select"><SlidersHorizontal size={15} /><DropdownField ariaLabel="Sort liked music" value={sort} options={[{ value: "recent", label: "Video release date" }, { value: "title", label: "Title" }, { value: "artist", label: "Artist" }, { value: "duration", label: "Duration" }]} onChange={setSort} /></div><div className="view-toggle"><button aria-label="Grid view" className={layout === "grid" ? "active" : ""} onClick={() => { setLayout("grid"); localStorage.setItem("SongKart-liked-layout", "grid"); }}><div className="grid-glyph" /></button><button aria-label="List view" className={layout === "list" ? "active" : ""} onClick={() => { setLayout("list"); localStorage.setItem("SongKart-liked-layout", "list"); }}><ListMusic size={17} /></button></div></div>
    {!visible.length ? <EmptyState icon={<Music2 />} title="No music in this view" body={all ? "Try a different search." : "Turn on all liked videos to include your non-music likes."} /> : <VirtualTrackCollection tracks={visible} layout={layout} />}
    <div className="data-note"><CircleHelp size={15} /> YouTube’s API does not expose when a video was liked or a separate YouTube Music library. The default order follows YouTube’s results; date sorting uses video release date.</div>
  </div>;
}

function TrackListRow({ track, list, index }: { track: Track; list: Track[]; index: number }) {
  const active = usePlayer((state) => state.queue[state.currentIndex]?.id === track.id);
  return <div className={`track-list-row ${active ? "is-current" : ""}`} onClick={(event) => {
    if (event.target instanceof Element && event.target.closest("button, a")) return;
    usePlayer.getState().playNow(track, list);
  }}><span className="row-index">{String(index + 1).padStart(2, "0")}</span><button className="list-main" aria-label={`Play ${track.title}`} onClick={() => usePlayer.getState().playNow(track, list)}><span className="list-cover">{thumbnail(track) ? <img src={thumbnail(track)} alt="" /> : <Music2 size={16} />}</span><span className="list-track-copy"><b>{track.title}</b><span>{artistFromChannel(track.channelTitle)}</span><TrackEngagement track={track} /></span></button><span className="list-date">{track.publishedAt ? new Date(track.publishedAt).toLocaleDateString() : "—"}</span><span className="list-duration">{formatTime(parseDuration(track.duration))}</span><button className="add-btn" aria-label={`Add ${track.title} to queue`} onClick={() => usePlayer.getState().add(track)}><Plus size={16} /></button><button className="add-btn" aria-label={`Play ${track.title} next`} title="Play next" onClick={() => usePlayer.getState().playNext(track)}><SkipForward size={15} /></button></div>;
}

function VirtualTrackCollection({ tracks, layout }: { tracks: Track[]; layout: "grid" | "list" }) {
  const collectionRef = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(1);
  const [scrollMargin, setScrollMargin] = useState(0);

  useEffect(() => {
    const updateLayout = () => {
      const width = window.innerWidth;
      setColumns(width < 600 ? 2 : width < 850 ? 3 : width < 1150 ? 4 : width < 1500 ? 5 : 6);
      setScrollMargin(collectionRef.current ? collectionRef.current.getBoundingClientRect().top + window.scrollY : 0);
    };
    updateLayout();
    window.addEventListener("resize", updateLayout);
    return () => window.removeEventListener("resize", updateLayout);
  }, []);

  const rows = useMemo(() => {
    const size = layout === "grid" ? columns : 1;
    return Array.from({ length: Math.ceil(tracks.length / size) }, (_, index) =>
      tracks.slice(index * size, (index + 1) * size));
  }, [tracks, layout, columns]);
  const virtualizer = useWindowVirtualizer({
    count: rows.length,
    estimateSize: () => {
      if (layout === "list") return 64;
      const width = window.innerWidth;
      const mainColumn = width > 850 ? 238 : 0;
      const pagePadding = width <= 600 ? 30 : width <= 850 ? 44 : width <= 1150 ? 50 : 80;
      const cardWidth = (width - mainColumn - pagePadding - 13 * (columns - 1)) / columns;
      return Math.max(180, Math.min(440, cardWidth + 70));
    },
    overscan: 5,
    scrollMargin,
  });

  return <div className="virtual-collection" ref={collectionRef} style={{ height: virtualizer.getTotalSize() }}>
    {virtualizer.getVirtualItems().map((row) => <div
      key={row.key}
      className={layout === "grid" ? "library-grid virtual-grid-row" : "library-list virtual-list-row"}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: "100%",
        transform: `translateY(${row.start - scrollMargin}px)`,
        gridTemplateColumns: layout === "grid" ? `repeat(${columns}, minmax(0, 1fr))` : undefined,
      }}
    >
      {rows[row.index].map((track, index) => layout === "grid"
        ? <TrackCard key={track.id} track={track} list={tracks} />
        : <TrackListRow key={track.id} track={track} list={tracks} index={row.index + index} />)}
    </div>)}
  </div>;
}

function PlaylistsPage({ playlists, loading }: { playlists: Playlist[]; loading: boolean }) {
  if (loading && !playlists.length) return <LoadingPage />;
  return <div className="page"><PageIntro eyebrow="MADE BY YOU" title="Your playlists" description="Your own YouTube collections, together in one place." />
    {!playlists.length ? <EmptyState icon={<ListMusic />} title="No playlists yet" body="Playlists you create on YouTube will appear here." /> : <div className="playlist-grid playlist-page-grid">{playlists.map((playlist) => <PlaylistCard key={playlist.id} playlist={playlist} />)}</div>}
  </div>;
}

function PlaylistCard({ playlist }: { playlist: Playlist }) {
  return <Link className="playlist-card" to={`/playlist/${playlist.id}`}><div className="playlist-cover">{thumbnail(playlist) ? <img src={thumbnail(playlist)} alt="" loading="lazy" /> : <div className="cover-fallback"><ListMusic /></div>}<span><Play size={18} fill="currentColor" /></span></div><b>{playlist.title}</b><span>Your YouTube playlist</span></Link>;
}

function PlaylistDetail() {
  const { id = "" } = useParams();
  const query = useQuery({ queryKey: ["playlist", id], queryFn: () => api<Track[]>(`playlist-items?id=${encodeURIComponent(id)}`), enabled: Boolean(id) });
  const playlists = useQuery<Playlist[]>({ queryKey: ["playlists"] });
  const playlist = playlists.data?.find((item) => item.id === id);
  return <div className="page">
    <div className="playlist-detail-head"><BackButton className="playlist-back-button" /><div className="detail-cover">{playlist && thumbnail(playlist) ? <img src={thumbnail(playlist)} alt="" /> : <ListMusic />}</div><div><div className="eyebrow">YOUR PLAYLIST</div><h1>{playlist?.title ?? "Playlist"}</h1><p>{query.data?.length ?? 0} videos · From your YouTube account</p><button className="primary-btn compact" disabled={!query.data?.length} onClick={() => query.data?.[0] && usePlayer.getState().playNow(query.data[0], query.data)}><Play size={15} fill="currentColor" /> Play playlist</button></div></div>
    {query.isLoading ? <LoadingPage /> : query.error ? <ErrorPanel error={query.error} /> : query.data?.length ? <div className="library-list">{query.data.map((track, index) => <TrackListRow key={`${track.id}-${index}`} track={track} list={query.data ?? []} index={index} />)}</div> : <EmptyState icon={<ListMusic />} title="Nothing to play here" body="This playlist is empty or its videos are unavailable." />}
  </div>;
}

function ArtistsPage({ tracks, loading, error }: { tracks: Track[]; loading: boolean; error: unknown }) {
  const [searchParams] = useSearchParams();
  const selectedArtist = searchParams.get("artist");
  const artists = useMemo(() => {
    const groups = new Map<string, Track[]>();
    tracks.filter((track) => track.categoryId === "10").forEach((track) => {
      const artist = artistFromChannel(track.channelTitle);
      groups.set(artist, [...(groups.get(artist) ?? []), track]);
    });
    return [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [tracks]);
  if (loading && !tracks.length) return <LoadingPage />;
  if (error && !tracks.length) return <ErrorPanel error={error} />;
  if (selectedArtist !== null) {
    const songs = tracks.filter((track) => track.categoryId === "10" && artistFromChannel(track.channelTitle) === selectedArtist);
    return <div className="page">
      <PageIntro eyebrow="FROM YOUR LIKED MUSIC" title={selectedArtist || "Unknown artist"} description={`${songs.length} ${songs.length === 1 ? "track" : "tracks"} in your likes.`} action={songs.length > 0 && <button className="primary-btn compact" onClick={() => usePlayer.getState().playNow(songs[0], songs)}><Play size={15} fill="currentColor" /> Play artist</button>} />
      {songs.length ? <div className="library-list">{songs.map((track, index) => <TrackListRow key={track.id} track={track} list={songs} index={index} />)}</div> : <EmptyState icon={<Disc3 />} title="No liked tracks found" body="This artist may no longer have music videos in your current likes." />}
    </div>;
  }
  return <div className="page"><PageIntro eyebrow="YOUR LISTENING DNA" title="Artists" description="Artists are derived from channels in your own likes." />
    {!artists.length ? <EmptyState icon={<Disc3 />} title="Your artists will show up here" body="Like music videos on YouTube to build this collection." /> : <div className="artist-grid">{artists.map(([artist, songs], index) => <Link key={artist} className="artist-card" to={`/artists?artist=${encodeURIComponent(artist)}`}><div className={`artist-art artist-art-${index % 5}`}>{songs[0] && thumbnail(songs[0]) && <img src={thumbnail(songs[0])} alt="" loading="lazy" />}<span><ArrowRight size={18} /></span></div><b>{artist || "Unknown artist"}</b><span>{songs.length} {songs.length === 1 ? "track" : "tracks"}</span></Link>)}</div>}
  </div>;
}

function SearchPage({ tracks }: { tracks: Track[] }) {
  const [term, setTerm] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [scope, setScope] = useState<"library" | "youtube">("library");
  const search = useQuery({
    queryKey: ["youtube-search", submitted],
    queryFn: () => api<Track[]>(`search?q=${encodeURIComponent(submitted)}`),
    enabled: scope === "youtube" && submitted.length > 0,
  });
  const localMatches = tracks.filter((track) => `${track.title} ${artistFromChannel(track.channelTitle)}`.toLowerCase().includes(term.trim().toLowerCase()));
  const submit = (event: FormEvent) => { event.preventDefault(); if (!term.trim()) return; setSubmitted(term.trim()); };
  const results = scope === "library" ? (term.trim() ? localMatches : []) : (submitted ? search.data ?? [] : []);
  return <div className="page search-page"><PageIntro eyebrow="FIND YOUR NEXT REPEAT" title="Search" description="Start with the music you already love." />
    <form className="big-search" onSubmit={submit}><Search size={21} /><input autoFocus value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Songs, artists, the feeling…" aria-label="Search songs and artists" /><button className="primary-btn compact" type="submit"><span>Search</span><ArrowRight size={15} /></button></form>
    <div className="search-tabs"><button className={scope === "library" ? "active" : ""} onClick={() => { setScope("library"); setSubmitted(""); }}>Your library</button><button className={scope === "youtube" ? "active" : ""} onClick={() => { setScope("youtube"); setSubmitted(""); }}>Search YouTube <span>Uses API quota</span></button></div>
    {scope === "youtube" && <p className="search-explainer">YouTube search only runs when you press Search. Results play through the official YouTube player.</p>}
    {search.isFetching && <LoadingPage />}
    {scope === "youtube" && search.error && <ErrorPanel error={search.error} />}
    {results.length > 0 && <div className="library-list">{results.map((track, index) => <TrackListRow key={`${track.id}-${index}`} track={track} list={results} index={index} />)}</div>}
    {term && !search.isFetching && !results.length && !(scope === "youtube" && search.error) && <EmptyState icon={<Search />} title="No matches yet" body="Try another search, or switch between your library and YouTube." />}
    {!term && <div className="search-hint"><div className="hint-icon"><AudioLines /></div><b>Your library, first.</b><span>Instantly find a favorite from your own likes.</span></div>}
  </div>;
}

function SettingsPage({ theme, setTheme, sync, onDisconnect, syncing }: { theme: "dark" | "light"; setTheme: (theme: "dark" | "light") => void; sync: () => Promise<void>; onDisconnect: () => Promise<void>; syncing: boolean }) {
  const [syncMessage, setSyncMessage] = useState("");
  const runSync = async () => {
    setSyncMessage("");
    try { await sync(); setSyncMessage("Your library is up to date."); }
    catch (error) { setSyncMessage(error instanceof Error ? error.message : "Sync failed."); }
  };
  return <div className="page"><PageIntro eyebrow="MAKE IT YOURS" title="Settings" description="A few small things to make SongKart feel like home." />
    <div className="settings-list">
      <div className="setting-row"><div className="setting-icon"><Sun size={18} /></div><div className="setting-copy"><b>Appearance</b><span>Choose your listening atmosphere</span></div><div className="setting-options"><button className={theme === "dark" ? "active" : ""} onClick={() => setTheme("dark")}><Moon size={14} /> Dark</button><button className={theme === "light" ? "active" : ""} onClick={() => setTheme("light")}><Sun size={14} /> Light</button></div></div>
      <div className="setting-row"><div className="setting-icon"><AudioLines size={18} /></div><div className="setting-copy"><b>Sync library</b><span>Refresh your likes and playlists from YouTube</span>{syncMessage && <small className={syncMessage.includes("up to date") ? "success-text" : "error-text"}>{syncMessage}</small>}</div><button className="secondary-btn" onClick={() => void runSync()} disabled={syncing}>{syncing ? <LoaderCircle className="spin" size={15} /> : <ArrowDown size={15} />}{syncing ? "Syncing" : "Sync now"}</button></div>
      <div className="setting-row"><div className="setting-icon"><Clock3 size={18} /></div><div className="setting-copy"><b>Library cache</b><span>Metadata is stored on this device for up to 30 days. Media is never cached.</span></div><span className="setting-badge">ON THIS DEVICE</span></div>
      <div className="setting-row"><div className="setting-icon"><LogOut size={18} /></div><div className="setting-copy"><b>Disconnect YouTube</b><span>Revoke access and clear the library stored on this device.</span></div><button className="danger-btn" onClick={() => { if (window.confirm("Disconnect YouTube and clear the local library and player queue?")) void onDisconnect(); }}>Disconnect</button></div>
    </div>
    <div className="settings-footer"><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link><span>SongKart is an independent app and is not affiliated with YouTube or Google.</span></div>
  </div>;
}

function InfoPage({ type }: { type: "privacy" | "terms" }) {
  return <div className="page info-page"><PageIntro eyebrow="CLEAR BY DESIGN" title={type === "privacy" ? "Privacy" : "Terms"} description="A short, plain-language guide to SongKart." />
    {type === "privacy" ? <div className="prose"><h2>Your account stays yours.</h2><p>SongKart uses Google OAuth to read your liked YouTube videos, channel names, thumbnails, playlists, and comments, and to apply like or unlike ratings when you ask it to. It does not collect passwords or create a separate account.</p><p>Your refresh token is encrypted in a secure, HttpOnly cookie and is used by the server to request YouTube data. Your library metadata and listening queue are stored in this browser only. Cached API metadata expires after 30 days. SongKart does not cache media.</p><p>Disconnect in Settings to revoke access and clear this device’s library cache and queue. Your browser may keep a backup in its local storage; use the Disconnect action to remove it.</p><a className="external-link" href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Google Privacy Policy <ExternalLink size={14} /></a></div>
      : <div className="prose"><h2>Official YouTube playback.</h2><p>Videos play only in the official YouTube embedded player. YouTube’s own controls, title or branding, ads, availability rules, and terms apply. SongKart does not cover or crop YouTube’s title or logo, and does not download, alter, or proxy video or audio.</p><p>YouTube API access is provided under the YouTube API Services Terms of Service. This independent project is not affiliated with Google or YouTube.</p><a className="external-link" href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube Terms of Service <ExternalLink size={14} /></a></div>}
  </div>;
}

function NowPlayingPage() {
  const track = usePlayer((state) => state.queue[state.currentIndex]);
  return <div className="page now-playing-page">
    <div className="now-playing-heading"><div className="eyebrow">RIGHT HERE, RIGHT NOW</div><h1>Now playing</h1></div>
    {track ? <div className="now-playing-meta">{thumbnail(track) && <img src={thumbnail(track)} alt="" />}<div><b>{track.title}</b><span>{artistFromChannel(track.channelTitle)}</span></div><TrackActions track={track} /><a href={`https://www.youtube.com/watch?v=${encodeURIComponent(track.id)}`} target="_blank" rel="noreferrer" aria-label="Open on YouTube"><ExternalLink size={17} /></a></div> : <EmptyState icon={<Music2 />} title="Nothing playing yet" body="Pick a track from your library and it will appear here." />}
    <p className="now-playing-note">The official YouTube player stays visible. YouTube may show its own title or logo; its branding cannot be removed or covered.</p>
  </div>;
}

class PlayerDockBoundary extends Component<PropsWithChildren, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("SongKart could not render its player.", error, errorInfo);
    reportAppError("player-render", error.message || "Player controls could not load.");
  }

  render() {
    if (this.state.hasError) {
      return <div className="player-fallback" role="alert"><TriangleAlert size={16} /><span>Player controls couldn’t load. Reload SongKart to try again.</span><button type="button" onClick={() => window.location.reload()}>Reload</button></div>;
    }
    return this.props.children;
  }
}

function PlayerDock() {
  const navigate = useNavigate();
  const location = useLocation();
  const queue = usePlayer((state) => state.queue);
  const currentIndex = usePlayer((state) => state.currentIndex);
  const track = queue[currentIndex];
  const controller = usePlayer((state) => state.controller);
  const shouldPlay = usePlayer((state) => state.shouldPlay);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(() => {
    const savedVolume = localStorage.getItem("SongKart-volume");
    const parsed = savedVolume === null ? 100 : Number(savedVolume);
    return Number.isInteger(parsed) && parsed >= 0 && parsed <= 100 ? parsed : 100;
  });
  const [queueOpen, setQueueOpen] = useState(false);
  const [dockOpen, setDockOpen] = useState(false);
  const [playerExpanded, setPlayerExpanded] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [sleepMinutes, setSleepMinutes] = useState(0);
  const [sleepRemaining, setSleepRemaining] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [lastError, setLastError] = useState("");
  const [availableRates, setAvailableRates] = useState([0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const playerError = usePlayer((state) => state.error);
  const shuffle = usePlayer((state) => state.shuffle);
  const repeat = usePlayer((state) => state.repeat);
  const playbackRate = usePlayer((state) => state.playbackRate);
  const mode = usePlayer((state) => state.mode);
  const setController = usePlayer((state) => state.setController);
  const setPlaying = usePlayer((state) => state.setPlaying);
  const setError = usePlayer((state) => state.setError);
  const ended = usePlayer((state) => state.next);
  const playerRef = useRef<YTPlayer | null>(null);
  const lastVideoId = useRef("");
  const playerReadyRef = useRef(false);
  const autoSkipPending = useRef(false);
  const autoSkipAttempts = useRef(0);
  const autoSkipTimer = useRef<number | null>(null);
  const playerHost = useRef<HTMLDivElement>(null);
  const playerMount = useRef<HTMLDivElement | null>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);
  const sleepDeadlineRef = useRef(0);
  const dragIndex = useRef<number | null>(null);
  const setSleepTimer = (minutes: number) => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    if (minutes === 0) {
      sleepDeadlineRef.current = 0;
      setSleepMinutes(0);
      setSleepRemaining(0);
      return;
    }
    const deadline = Date.now() + minutes * 60_000;
    sleepDeadlineRef.current = deadline;
    setSleepMinutes(minutes);
    setSleepRemaining(minutes * 60);
    timerRef.current = window.setTimeout(() => {
      usePlayer.getState().stop();
      timerRef.current = null;
      sleepDeadlineRef.current = 0;
      setSleepMinutes(0);
      setSleepRemaining(0);
    }, minutes * 60_000);
  };

  // ✅ NEW: Remember the user's volume choice across reloads.
  useEffect(() => {
    localStorage.setItem("SongKart-volume", String(volume));
  }, [volume]);

  useEffect(() => {
    let active = true;
    let initializationTimer: number | null = null;
    const ready = () => {
      if (!active || !window.YT || !playerHost.current || playerRef.current) return;
      const mount = document.createElement("div");
      playerHost.current.appendChild(mount);
      playerMount.current = mount;
      playerRef.current = new window.YT.Player(mount, {
        width: "100%",
        height: "100%",
        // ✅ FIX: Use the official iframe with YouTube controls disabled and custom app controls.
        playerVars: { playsinline: 1, controls: 0, rel: 0, origin: window.location.origin, enablejsapi: 1 },
        events: {
          onReady: ({ target }) => {
            if (!active) return;
            playerReadyRef.current = true;
            const bridge = {
              loadVideoById: (id: string) => target.loadVideoById(id),
              cueVideoById: (id: string) => target.cueVideoById(id),
              playVideo: () => target.playVideo(),
              pauseVideo: () => target.pauseVideo(),
              stopVideo: () => target.stopVideo(),
              seekTo: (seconds: number, allowSeekAhead: boolean) => target.seekTo(seconds, allowSeekAhead),
              setVolume: (value: number) => target.setVolume(value),
              getCurrentTime: () => target.getCurrentTime(),
              getDuration: () => target.getDuration(),
              getPlaybackRate: () => typeof target.getPlaybackRate === "function" ? target.getPlaybackRate() : 1,
              setPlaybackRate: (rate: number) => {
                if (typeof target.setPlaybackRate === "function") target.setPlaybackRate(rate);
              },
            };
            target.setVolume(volume);
            const rates = target.getAvailablePlaybackRates();
            if (rates.length > 0) setAvailableRates(rates);
            setController(bridge);
            const currentTrack = usePlayer.getState().queue[usePlayer.getState().currentIndex];
            const saved = localStorage.getItem("SongKart-position");
            if (saved && currentTrack) {
              try {
                const position = JSON.parse(saved) as { id: string; seconds: number; savedAt: number };
                if (Date.now() - position.savedAt <= 30 * 24 * 60 * 60 * 1000 && position.id === currentTrack.id && position.seconds > 0) setTimeout(() => target.seekTo(position.seconds, true), 1200);
                else localStorage.removeItem("SongKart-position");
              } catch { localStorage.removeItem("SongKart-position"); }
            }
          },
          onStateChange: ({ data, target }) => {
            if (!active) return;
            const yt = window.YT;
            if (!yt) return;
            if (data === yt.PlayerState.PLAYING) {
              autoSkipAttempts.current = 0;
              autoSkipPending.current = false;
              if (autoSkipTimer.current !== null) window.clearTimeout(autoSkipTimer.current);
              autoSkipTimer.current = null;
              setPlaying(true);
              setError("");
              setDuration(target.getDuration());
              if (usePlayer.getState().playbackRate !== 1) target.setPlaybackRate(usePlayer.getState().playbackRate);
            } else if (data === yt.PlayerState.PAUSED || data === yt.PlayerState.ENDED) {
              setPlaying(false);
              if (data === yt.PlayerState.ENDED) ended();
            }
          },
          onAutoplayBlocked: () => {
            if (!active) return;
            setPlaying(false);
            setError("Your browser blocked automatic playback. Press Play in the YouTube player or SongKart controls.");
          },
          onError: ({ data }) => {
            if (!active) return;
            const unavailable = [2, 5, 100, 101, 150].includes(data);
            const state = usePlayer.getState();
            const failedTrack = state.queue[state.currentIndex];
            const canAdvance = state.queue.length > 1
              && (state.shuffle || state.currentIndex + 1 < state.queue.length || state.repeat === "all");
            if (unavailable && failedTrack?.categoryId === "10" && canAdvance && !autoSkipPending.current) {
              autoSkipAttempts.current += 1;
              if (autoSkipAttempts.current >= state.queue.length) {
                setPlaying(false);
                setError("None of these liked videos could be played in the YouTube player.");
                return;
              }
              autoSkipPending.current = true;
              setPlaying(false);
              setError("This liked video is unavailable here. Skipping to the next one…");
              autoSkipTimer.current = window.setTimeout(() => {
                autoSkipTimer.current = null;
                autoSkipPending.current = false;
                const current = usePlayer.getState();
                if (current.queue[current.currentIndex]?.id === failedTrack.id) current.skipUnavailable();
              }, 350);
              return;
            }
            setPlaying(false);
            setError(data === 101 || data === 150
              ? "This video cannot be embedded. Try another track or open it on YouTube."
              : data === 153
                ? "YouTube could not verify the player request. Check the site's YouTube embed and referrer settings."
                : `YouTube player error (${data}).`);
          },
        },
      });
    };
    const initialize = () => {
      if (!active || initializationTimer !== null) return;
      initializationTimer = window.setTimeout(() => {
        initializationTimer = null;
        ready();
      }, 0);
    };
    if (window.YT?.Player) initialize();
    else {
      const existing = document.querySelector<HTMLScriptElement>('script[src="https://www.youtube.com/iframe_api"]');
      window.onYouTubeIframeAPIReady = initialize;
      if (!existing) {
        const script = document.createElement("script");
        script.src = "https://www.youtube.com/iframe_api";
        script.async = true;
        script.onerror = () => {
          if (active) setError("Could not load the YouTube player. Check your connection.");
        };
        document.head.appendChild(script);
      }
    }
    return () => {
      active = false;
      if (initializationTimer !== null) window.clearTimeout(initializationTimer);
      if (window.onYouTubeIframeAPIReady === initialize) window.onYouTubeIframeAPIReady = undefined;
      if (autoSkipTimer.current !== null) window.clearTimeout(autoSkipTimer.current);
      const player = playerRef.current;
      playerRef.current = null;
      if (playerReadyRef.current && player?.getIframe().isConnected) player.destroy();
      playerReadyRef.current = false;
      playerMount.current?.remove();
      playerMount.current = null;
      setController(null);
    };
  }, []);

  useEffect(() => {
    if (!controller || !track) return;
    if (lastVideoId.current !== track.id) {
      lastVideoId.current = track.id;
      if (usePlayer.getState().loadedTrackId !== track.id) {
        if (shouldPlay) controller.loadVideoById(track.id);
        else controller.cueVideoById(track.id);
        usePlayer.setState({ loadedTrackId: track.id });
      }
    } else if (shouldPlay) controller.playVideo();
    if (shouldPlay) {
      const timeout = window.setTimeout(() => {
        const current = usePlayer.getState();
        if (current.shouldPlay && !current.isPlaying) current.setError("Playback may need your tap. Press Play to start this track.");
      }, 1800);
      return () => window.clearTimeout(timeout);
    }
  }, [controller, track?.id, shouldPlay]);

  useEffect(() => {
    if (shouldPlay) setDockOpen(true);
  }, [shouldPlay]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (!controller || !track) return;
      const current = controller.getCurrentTime();
      const total = controller.getDuration();
      if (Number.isFinite(current)) setTime(current);
      if (Number.isFinite(total) && total > 0) setDuration(total);
      if (total > 0 && "mediaSession" in navigator) {
        navigator.mediaSession.setPositionState?.({
          duration: total,
          playbackRate: usePlayer.getState().playbackRate,
          position: Math.max(0, Math.min(current, total)),
        });
      }
      if (current > 0) localStorage.setItem("SongKart-position", JSON.stringify({ id: track.id, seconds: Math.floor(current), savedAt: Date.now() }));
    }, 900);
    return () => window.clearInterval(interval);
  }, [controller, track?.id]);

  // ✅ FIX: Visibility changes no longer pause the YouTube player; browser/OS policy remains in control.
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const mediaSession = navigator.mediaSession;
    const handlers: Partial<Record<MediaSessionAction, MediaSessionActionHandler>> = {
      play: () => { if (!usePlayer.getState().isPlaying) usePlayer.getState().toggle(); },
      pause: () => { if (usePlayer.getState().isPlaying) usePlayer.getState().toggle(); },
      nexttrack: () => usePlayer.getState().next(),
      previoustrack: () => usePlayer.getState().previous(),
      seekbackward: (event) => {
        const player = usePlayer.getState().controller;
        if (player) player.seekTo(Math.max(0, player.getCurrentTime() - (event.seekOffset ?? 10)), true);
      },
      seekforward: (event) => {
        const player = usePlayer.getState().controller;
        if (player) player.seekTo(Math.min(player.getDuration(), player.getCurrentTime() + (event.seekOffset ?? 10)), true);
      },
      seekto: (event) => {
        const player = usePlayer.getState().controller;
        if (player && typeof event.seekTime === "number") player.seekTo(event.seekTime, true);
      },
    };
    const actions = Object.entries(handlers) as Array<[MediaSessionAction, MediaSessionActionHandler]>;
    const setHandler = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        mediaSession.setActionHandler(action, handler);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "NotSupportedError")) {
          reportAppError("media-session", error instanceof Error ? error.message : "Media controls could not be registered.");
        }
      }
    };
    actions.forEach(([action, handler]) => setHandler(action, handler));
    return () => actions.forEach(([action]) => setHandler(action, null));
  }, []);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const mediaSession = navigator.mediaSession;
    mediaSession.metadata = track && typeof MediaMetadata !== "undefined"
      ? new MediaMetadata({ title: track.title, artist: artistFromChannel(track.channelTitle), album: "SongKart" })
      : null;
    mediaSession.playbackState = isPlaying ? "playing" : "paused";
  }, [track?.id, track?.title, track?.channelTitle, isPlaying]);

  useEffect(() => {
    const updateSleepCountdown = () => {
      if (!sleepDeadlineRef.current) return;
      const remaining = Math.max(0, Math.ceil((sleepDeadlineRef.current - Date.now()) / 1000));
      setSleepRemaining(remaining);
      if (remaining === 0) {
        usePlayer.getState().stop();
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        timerRef.current = null;
        sleepDeadlineRef.current = 0;
        setSleepMinutes(0);
      }
    };
    const interval = window.setInterval(updateSleepCountdown, 1000);
    document.addEventListener("visibilitychange", updateSleepCountdown);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", updateSleepCountdown);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    const updateFullscreen = () => setFullscreen(document.fullscreenElement === dockRef.current);
    document.addEventListener("fullscreenchange", updateFullscreen);
    return () => document.removeEventListener("fullscreenchange", updateFullscreen);
  }, []);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (event.altKey || event.ctrlKey || event.metaKey
        || target?.isContentEditable
        || Boolean(target?.closest("input, textarea, select, [contenteditable=true], [role=dialog]"))) return;
      if (event.code === "Space") {
        if (target?.closest("button, a, [role=button]")) return;
        event.preventDefault();
        usePlayer.getState().toggle();
      }
      if (event.key.toLowerCase() === "n") usePlayer.getState().next();
      if (event.key.toLowerCase() === "p") usePlayer.getState().previous();
      if (event.key.toLowerCase() === "m") {
        const nextVolume = volume === 0 ? 100 : 0;
        setVolume(nextVolume);
        controller?.setVolume(nextVolume);
      }
      if (event.key === "ArrowRight" && controller) controller.seekTo(Math.min(duration, time + 10), true);
      if (event.key === "ArrowLeft" && controller) controller.seekTo(Math.max(0, time - 10), true);
      if (event.key.toLowerCase() === "s") usePlayer.getState().setShuffle(!usePlayer.getState().shuffle);
      if (event.key.toLowerCase() === "r") usePlayer.getState().cycleRepeat();
      if (event.key.toLowerCase() === "f") {
        if (document.fullscreenElement === dockRef.current) void document.exitFullscreen();
        else if (playerExpanded) setPlayerExpanded(false);
        else if (dockRef.current?.requestFullscreen) void dockRef.current.requestFullscreen().catch(() => setPlayerExpanded(true));
        else setPlayerExpanded((current) => !current);
      }
      if (event.key === "Escape" && (document.fullscreenElement === dockRef.current || playerExpanded)) {
        if (document.fullscreenElement === dockRef.current) void document.exitFullscreen();
        setPlayerExpanded(false);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [controller, duration, playerExpanded, time, volume]);

  useEffect(() => {
    if (playerError && playerError !== lastError) setLastError(playerError);
  }, [playerError, lastError]);
  const isNowPlaying = location.pathname === "/now-playing";
  const goBack = useAppBack();
  const toggleFullscreen = async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    if (playerExpanded) {
      setPlayerExpanded(false);
      return;
    }
    try {
      if (!dockRef.current?.requestFullscreen) {
        setPlayerExpanded(true);
        return;
      }
      await dockRef.current.requestFullscreen();
    } catch {
      setPlayerExpanded(true);
    }
  };
  const toggle = () => usePlayer.getState().toggle();
  const closePlayer = () => {
    if (document.fullscreenElement === dockRef.current) void document.exitFullscreen();
    const shouldReturnToMiniPlayer = isNowPlaying || playerExpanded || fullscreen;
    setPlayerExpanded(false);
    if (isNowPlaying) goBack();
    setDockOpen(shouldReturnToMiniPlayer);
  };
  const backFromPlayer = () => {
    if (document.fullscreenElement === dockRef.current) void document.exitFullscreen();
    setPlayerExpanded(false);
    setDockOpen(true);
    goBack();
  };
  const toggleNowPlaying = () => {
    if (!isNowPlaying) {
      navigate("/now-playing");
      setDockOpen(true);
      return;
    }
    goBack();
    setDockOpen(true);
  };
  const playPauseButton = <button className="player-control main-control" type="button" aria-label={isPlaying ? "Pause" : playerError.includes("tap") ? "Tap to play" : "Play"} title={isPlaying ? "Pause" : "Play"} onClick={toggle}>{isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</button>;

  return <>
    <div ref={dockRef} className={`dock-wrap ${!dockOpen ? "dock-closed" : ""} ${isNowPlaying ? "dock-now-playing" : playerExpanded || fullscreen ? "dock-expanded" : ""} ${fullscreen ? "dock-fullscreen" : ""} ${mode === "video" ? "video-mode" : "song-mode"}`}>
    <div className={`dock-player ${moreOpen ? "has-controls-popover" : ""}`}>
    <div className="dock-topline">
      <div className="dock-topline-left">
        {(isNowPlaying || playerExpanded || fullscreen) && <button className="dock-back-button" type="button" aria-label="Go back" title="Go back" onClick={backFromPlayer}><ArrowLeft size={20} /></button>}
        <span><span className={`sound-dot ${isPlaying ? "active" : ""}`} /> {isPlaying ? "NOW PLAYING" : track ? "READY WHEN YOU ARE" : "YOUR PLAYER"}<b className="dock-mobile-title">{track?.title ?? "Choose a track"}</b></span>
      </div>
      <div className="dock-top-actions">
        <div className="dock-mode-toggle" aria-label="Player mode">
          <button className={mode === "song" ? "selected" : ""} type="button" aria-pressed={mode === "song"} onClick={() => usePlayer.getState().setMode("song")}><Music2 size={16} /> Song</button>
          <button className={mode === "video" ? "selected" : ""} type="button" aria-pressed={mode === "video"} onClick={() => usePlayer.getState().setMode("video")}><Disc3 size={16} /> Video</button>
        </div>
        <button className="icon-btn" type="button" onClick={() => setQueueOpen((open) => !open)} aria-label="Toggle queue" title="Toggle queue"><ListMusic size={19} /></button>
        {!isNowPlaying && <button className="icon-btn" type="button" onClick={toggleNowPlaying} aria-label="Open full player page" title="Open full player page"><ArrowRight size={19} /></button>}
        <button className="icon-btn" type="button" onClick={closePlayer} aria-label={isNowPlaying ? "Close and return to previous page" : "Close player"} title={isNowPlaying ? "Close and return to previous page" : "Close player"}><X size={19} /></button>
      </div>
    </div>
      {/* ✅ FIX: Keep the artwork and iframe siblings mounted in both modes so YouTube remains attached. */}
      <div className="mode-art"><div className="mode-art-backdrop" style={track && thumbnail(track) ? { backgroundImage: `url("${thumbnail(track)}")` } : undefined} />{track && thumbnail(track) ? <img src={thumbnail(track)} alt="" /> : <div className="mode-art-fallback"><AudioLines size={27} /></div>}<div className="mode-art-copy"><span>SONG MODE</span><b>{track?.title ?? "A little space for music"}</b><small>{track ? artistFromChannel(track.channelTitle) : "Choose a track from your library"}</small></div></div>
      <div className="embed-frame"><div className="yt-player-host" ref={playerHost} /></div>
      {mode === "video" && <p className="youtube-branding-note">YouTube may show its own title or logo. Its branding cannot be removed or covered.</p>}
      {(isNowPlaying || playerExpanded || fullscreen) && <p className="background-playback-note">Your browser and YouTube control background playback. Mobile browsers may pause or suspend playback when this tab is hidden.</p>}
      <div className="dock-trackline"><div className="dock-art">{track && thumbnail(track) ? <img src={thumbnail(track)} alt="" /> : <AudioLines size={18} />}</div><div className="dock-trackcopy"><b>{track?.title ?? "Choose a track"}</b><span>{track ? artistFromChannel(track.channelTitle) : "Your YouTube library"}</span></div>{track && <TrackActions track={track} />}</div>
      <div className="dock-seek"><span>{formatTime(time)}</span><input aria-label="Seek" type="range" min="0" max={Math.max(duration, 1)} value={Math.min(time, duration || 0)} onChange={(event) => controller?.seekTo(Number(event.target.value), true)} /><span>{formatTime(duration)}</span></div>
      <div className="dock-controls">
        <button className="player-control" type="button" aria-label="Previous track" title="Previous track" onClick={() => usePlayer.getState().previous()}><SkipBack size={21} /></button>
        <button className="player-control seek-step" type="button" aria-label="Back 10 seconds" title="Back 10 seconds" onClick={() => controller?.seekTo(Math.max(0, time - 10), true)}><Rewind size={19} /><span>10</span></button>
        {playPauseButton}
        <button className="player-control seek-step" type="button" aria-label="Forward 10 seconds" title="Forward 10 seconds" onClick={() => controller?.seekTo(Math.min(duration || time + 10, time + 10), true)}><FastForward size={19} /><span>10</span></button>
        <button className="player-control" type="button" aria-label="Next track" title="Next track" onClick={() => usePlayer.getState().next()}><SkipForward size={21} /></button>
        <button className="player-control subtle more-controls-button" type="button" aria-label="More player controls" title="More player controls" aria-expanded={moreOpen} onClick={() => setMoreOpen((open) => !open)}><MoreHorizontal size={21} /></button>
        <button className="player-control fullscreen-player-button" type="button" aria-label={fullscreen || playerExpanded ? "Exit fullscreen" : "Enter fullscreen"} title={fullscreen || playerExpanded ? "Exit fullscreen" : "Enter fullscreen"} onClick={() => void toggleFullscreen()}>{fullscreen || playerExpanded ? <Minimize size={20} /> : <Maximize size={20} />}</button>
      </div>
      {moreOpen && <div className="controls-popover">
        <div className="popover-playback-actions">
          <button className="player-control subtle" type="button" aria-label="Stop playback" title="Stop playback" onClick={() => usePlayer.getState().stop()}><StopCircle size={19} /></button>
          <button className={`player-control subtle ${shuffle ? "control-on" : ""}`} type="button" aria-label="Toggle shuffle" title="Toggle shuffle" onClick={() => usePlayer.getState().setShuffle(!shuffle)}><Shuffle size={19} /></button>
          <button className={`player-control subtle ${repeat !== "off" ? "control-on" : ""}`} type="button" aria-label={`Repeat ${repeat}`} title={`Repeat ${repeat}`} onClick={() => usePlayer.getState().cycleRepeat()}><Repeat2 size={19} /><small>{repeat === "one" ? "1" : ""}</small></button>
          <div className="volume-control"><button className="player-control subtle" type="button" aria-label={volume ? "Mute" : "Unmute"} title={volume ? "Mute" : "Unmute"} onClick={() => { const next = volume ? 0 : 100; setVolume(next); controller?.setVolume(next); }}>{volume ? <Volume2 size={19} /> : <VolumeX size={19} />}</button><input aria-label="Volume" title={`Volume ${volume}%`} type="range" min="0" max="100" value={volume} onChange={(event) => { const next = Number(event.target.value); setVolume(next); controller?.setVolume(next); }} /></div>
        </div>
        <div className="popover-row"><span>Playback speed</span><DropdownField ariaLabel="Playback speed" value={String(playbackRate)} options={availableRates.map((rate) => ({ value: String(rate), label: `${rate}×` }))} onChange={(value) => usePlayer.getState().setPlaybackRate(Number(value))} placement="up" /></div>
        <div className="popover-row"><span>Sleep timer{sleepMinutes ? ` · ${Math.floor(sleepRemaining / 60)}:${String(sleepRemaining % 60).padStart(2, "0")} left` : ""}</span><div className="timer-options">{[15, 30, 45, 60].map((minutes) => <button key={minutes} onClick={() => setSleepTimer(minutes)}>{minutes}m</button>)}{sleepMinutes > 0 && <button className="timer-cancel" onClick={() => setSleepTimer(0)}>Off</button>}</div></div>
        {track && <a className="fullscreen-action" href={`https://www.youtube.com/watch?v=${encodeURIComponent(track.id)}`} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Open on YouTube</a>}
      </div>}
      {playerError && <div className="player-error">{playerError} {track && <a href={`https://www.youtube.com/watch?v=${encodeURIComponent(track.id)}`} target="_blank" rel="noreferrer">Open on YouTube <ExternalLink size={12} /></a>}<button aria-label="Dismiss error" onClick={() => setError("")}><X size={13} /></button></div>}
    </div>
    {queueOpen && <div className="queue-panel"><div className="queue-heading"><div><span className="eyebrow">UP NEXT</span><b>Your queue <small>{queue.length}</small></b></div><button className="icon-btn" aria-label="Clear queue" onClick={() => usePlayer.getState().clear()}><X size={16} /></button></div>{queue.length ? <div className="queue-list">{queue.map((item, index) => <div key={`${item.id}-${index}`} draggable onDragStart={() => { dragIndex.current = index; }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (dragIndex.current !== null) usePlayer.getState().move(dragIndex.current, index); dragIndex.current = null; }} onDragEnd={() => { dragIndex.current = null; }} className={index === currentIndex ? "queue-item queue-current" : "queue-item"}><span className="queue-number">{index === currentIndex && isPlaying ? <span className="mini-equalizer" aria-label="Playing"><i /><i /><i /></span> : String(index + 1).padStart(2, "0")}</span><button className="queue-title" onClick={() => usePlayer.getState().playNow(item, queue)}><b>{item.title}</b><span>{artistFromChannel(item.channelTitle)}</span></button><div className="queue-actions"><button className="icon-btn" aria-label={`Move ${item.title} up`} disabled={index === 0} onClick={() => usePlayer.getState().move(index, index - 1)}><ArrowUp size={13} /></button><button className="icon-btn" aria-label={`Move ${item.title} down`} disabled={index === queue.length - 1} onClick={() => usePlayer.getState().move(index, index + 1)}><ArrowDown size={13} /></button><button className="icon-btn" aria-label={`Remove ${item.title}`} onClick={() => usePlayer.getState().remove(item.id)}><X size={14} /></button></div></div>)}</div> : <p className="queue-empty">Add a song from your library to get started.</p>}</div>}
    {lastError && <span className="sr-only" aria-live="polite">{lastError}</span>}
  </div>
  {!dockOpen && <button className="dock-reopen" aria-label="Open player" onClick={() => setDockOpen(true)}><AudioLines size={18} /></button>}
  </>;
}

function LoadingPage() {
  return <div className="loading-block"><LoaderCircle className="spin" size={22} /><span>Finding your music…</span><div className="skeleton-row"><i /><i /><i /><i /></div></div>;
}

function ErrorPanel({ error }: { error: unknown }) {
  return <div className="error-panel"><div className="error-mark">!</div><div><b>We couldn't load this just now.</b><p>{error instanceof Error ? error.message : "Check your connection and try again."}</p></div></div>;
}

function EmptyState({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return <div className="empty-state"><div className="empty-icon">{icon}</div><h2>{title}</h2><p>{body}</p></div>;
}

export default App;

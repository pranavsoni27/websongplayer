/// <reference types="vite/client" />

declare global {
  interface Window {
    YT?: {
      Player: new (element: HTMLElement, options: {
        width?: string | number;
        height?: string | number;
        videoId?: string;
        playerVars?: Record<string, string | number>;
        events?: {
          onReady?: (event: { target: YTPlayer }) => void;
          onStateChange?: (event: { data: number; target: YTPlayer }) => void;
          onError?: (event: { data: number }) => void;
          onAutoplayBlocked?: (event: { target: YTPlayer }) => void;
        };
      }) => YTPlayer;
      PlayerState: { ENDED: number; PLAYING: number; PAUSED: number; BUFFERING: number; CUED: number };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

export type YTPlayer = {
  loadVideoById: (id: string) => void;
  cueVideoById: (id: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlaybackRate: () => number;
  getAvailablePlaybackRates: () => number[];
  setPlaybackRate: (rate: number) => void;
  stopVideo: () => void;
  getIframe: () => HTMLIFrameElement;
  setSize: (width: number, height: number) => void;
  destroy: () => void;
};

export {};

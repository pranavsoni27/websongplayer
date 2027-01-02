import { create } from "zustand";
import { persist } from "zustand/middleware";

export type AppErrorNotice = {
  id: string;
  message: string;
};

type AppErrorState = {
  notices: AppErrorNotice[];
  report: (id: string, message: string) => void;
  clear: (id: string) => void;
  clearAll: () => void;
};

export const useAppErrors = create<AppErrorState>()(persist((set) => ({
  notices: [],
  report: (id, message) => set((state) => {
    const existing = state.notices.find((notice) => notice.id === id);
    if (existing?.message === message) return state;
    return { notices: [...state.notices.filter((notice) => notice.id !== id), { id, message }] };
  }),
  clear: (id) => set((state) => {
    if (!state.notices.some((notice) => notice.id === id)) return state;
    return { notices: state.notices.filter((notice) => notice.id !== id) };
  }),
  clearAll: () => set({ notices: [] }),
}), {
  name: "SongKart-app-errors",
  partialize: (state) => ({ notices: state.notices }),
}));

export function reportAppError(id: string, message: string): void {
  useAppErrors.getState().report(id, message);
}

export function clearAppError(id: string): void {
  useAppErrors.getState().clear(id);
}

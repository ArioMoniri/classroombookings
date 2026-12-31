"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Density = "comfortable" | "compact";

interface UiState {
  sidebarCollapsed: boolean;
  /** the Studio below 1440 px: closed or open for this visit only, never stored; null = the stored choice applies */
  sidebarVisit: "closed" | "open" | null;
  drawerOpen: boolean;
  paletteOpen: boolean;
  shortcutsOpen: boolean;
  termId: number | null;
  density: Density;
  /** single-key shortcuts act (lib/single-keys.ts); kept in this browser */
  singleKeys: boolean;
  /** cross-component contract (generate-and-chat.md §7.6) */
  highlightAssignmentIds: number[];
  changedAssignmentIds: number[];
  selectedAssignmentId: number | null;
  toggleSidebar: () => void;
  setSidebarCollapsed: (v: boolean) => void;
  setSidebarVisit: (v: "closed" | "open" | null) => void;
  setDrawerOpen: (v: boolean) => void;
  setPaletteOpen: (v: boolean) => void;
  setShortcutsOpen: (v: boolean) => void;
  setTermId: (id: number | null) => void;
  setDensity: (d: Density) => void;
  setSingleKeys: (v: boolean) => void;
  setHighlightAssignmentIds: (ids: number[]) => void;
  setChangedAssignmentIds: (ids: number[]) => void;
  setSelectedAssignmentId: (id: number | null) => void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      sidebarVisit: null,
      drawerOpen: false,
      paletteOpen: false,
      shortcutsOpen: false,
      termId: null,
      density: "comfortable",
      singleKeys: true,
      highlightAssignmentIds: [],
      changedAssignmentIds: [],
      selectedAssignmentId: null,
      toggleSidebar: () => set((s) => (s.sidebarVisit ? { sidebarVisit: s.sidebarVisit === "open" ? "closed" : "open" } : { sidebarCollapsed: !s.sidebarCollapsed })),
      setSidebarCollapsed: (v) => set({ sidebarCollapsed: v }),
      setSidebarVisit: (v) => set({ sidebarVisit: v }),
      setDrawerOpen: (v) => set({ drawerOpen: v }),
      setPaletteOpen: (v) => set({ paletteOpen: v }),
      setShortcutsOpen: (v) => set({ shortcutsOpen: v }),
      setTermId: (id) => set({ termId: id }),
      setDensity: (d) => set({ density: d }),
      setSingleKeys: (v) => set({ singleKeys: v }),
      setHighlightAssignmentIds: (ids) => set({ highlightAssignmentIds: ids }),
      setChangedAssignmentIds: (ids) => set({ changedAssignmentIds: ids }),
      setSelectedAssignmentId: (id) => set({ selectedAssignmentId: id }),
    }),
    {
      name: "smartsched.ui",
      partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed, termId: s.termId, density: s.density, singleKeys: s.singleKeys }),
    },
  ),
);

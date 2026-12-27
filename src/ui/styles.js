import { addStyleTag } from '../core/utils.js';
import { DYW_DESIGN_TOKENS_CSS } from './design-tokens.js';

const DYW_STYLES_CSS = `
  ${DYW_DESIGN_TOKENS_CSS}

  #dyw-root [hidden] { display: none !important; }
  #dyw-root h2, #dyw-root h3 { margin: 0; }
  #dyw-root :focus-visible { outline: 2px solid var(--dyw-accent); outline-offset: 2px; }

  #dyw-root *, #dyw-root *::before, #dyw-root *::after {
    box-sizing: border-box;
  }

  /* Unified Floating Dock (Edge-Tucking) */
  .dyw-dock {
    position: fixed !important;
    z-index: 2147483000 !important;
    display: flex !important;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 8px 6px;
    background: var(--dyw-bg-elev);
    border: 1px solid var(--dyw-border-strong);
    border-radius: 14px;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.36);
    backdrop-filter: blur(14px);
    user-select: none;
    opacity: 0.65;
    transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.18s ease, box-shadow 0.18s ease;
  }
  .dyw-dock::before {
    content: "";
    position: absolute;
    inset: -8px -10px;
    z-index: -1;
  }
  .dyw-dock.is-left {
    border-left: none;
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
    transform: translateX(calc(-100% + 8px));
  }
  .dyw-dock.is-right {
    border-right: none;
    border-top-right-radius: 0;
    border-bottom-right-radius: 0;
    transform: translateX(calc(100% - 8px));
  }
  .dyw-dock.is-left.is-expanded {
    border-left: 1px solid var(--dyw-border-strong);
    border-radius: 14px;
    transform: translateX(6px);
    opacity: 1;
  }
  .dyw-dock.is-right.is-expanded {
    border-right: 1px solid var(--dyw-border-strong);
    border-radius: 14px;
    transform: translateX(-6px);
    opacity: 1;
  }
  .dyw-dock.is-dragging {
    border-radius: 14px;
    transform: none !important;
    transition: none !important;
    opacity: 1;
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);
  }
  .dyw-dock-tab {
    position: absolute;
    top: 50%;
    width: 3px;
    height: 36px;
    border-radius: 999px;
    background: linear-gradient(180deg, var(--dyw-accent), var(--dyw-cyan));
    transform: translateY(-50%);
    pointer-events: none;
    transition: opacity 0.16s ease;
  }
  .dyw-dock.is-left .dyw-dock-tab { right: 2px; }
  .dyw-dock.is-right .dyw-dock-tab { left: 2px; }
  .dyw-dock.is-expanded .dyw-dock-tab,
  .dyw-dock.is-dragging .dyw-dock-tab { opacity: 0; }
  .dyw-dock-handle {
    width: 24px;
    height: 6px;
    border-radius: 99px;
    background: var(--dyw-border-strong);
    cursor: grab;
    opacity: 0.25;
    transition: opacity 0.16s ease;
  }
  .dyw-dock.is-expanded .dyw-dock-handle,
  .dyw-dock.is-dragging .dyw-dock-handle { opacity: 1; }
  .dyw-dock.is-dragging .dyw-dock-handle { cursor: grabbing; }
  .dyw-dock-btn {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    border: none;
    background: transparent;
    color: var(--dyw-text-muted);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    pointer-events: none;
    opacity: 0.2;
    transition: all 0.15s ease;
  }
  .dyw-dock.is-expanded .dyw-dock-btn,
  .dyw-dock.is-dragging .dyw-dock-btn {
    pointer-events: auto;
    opacity: 1;
  }
  .dyw-dock-btn:hover {
    background: var(--dyw-accent-soft);
    color: var(--dyw-accent);
  }
  .dyw-dock-btn.primary {
    background: linear-gradient(135deg, var(--dyw-accent), var(--dyw-cyan));
    color: #fff;
  }
  .dyw-dock-btn.primary:hover { filter: brightness(1.08); }

  /* Unified Overlay & Shell Dialog */
  .dyw-backdrop {
    position: fixed !important;
    inset: 0 !important;
    z-index: 2147483100 !important;
    background: rgba(8, 10, 16, 0.62);
    backdrop-filter: blur(6px);
    display: flex !important;
    align-items: center;
    justify-content: center;
    padding: 18px;
  }
  .dyw-backdrop[hidden] { display: none !important; }

  .dyw-shell {
    width: min(1240px, calc(100vw - 36px));
    height: min(820px, calc(100vh - 36px));
    background: var(--dyw-bg);
    border: 1px solid var(--dyw-border-strong);
    border-radius: var(--dyw-radius-shell);
    box-shadow: var(--dyw-shadow);
    display: grid;
    grid-template-columns: var(--dyw-sidebar-w) minmax(0, 1fr);
    overflow: hidden;
  }

  .dyw-sidebar {
    background: var(--dyw-bg-elev);
    border-right: 1px solid var(--dyw-border);
    display: flex;
    flex-direction: column;
    padding: 16px 12px;
    gap: 10px;
  }
  .dyw-brand {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 8px 12px;
    border-bottom: 1px solid var(--dyw-border);
  }
  .dyw-brand-icon {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    background: linear-gradient(135deg, var(--dyw-accent), var(--dyw-cyan));
    color: #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .dyw-brand-title { font-weight: 700; font-size: 14px; line-height: 1.25; }
  .dyw-brand-sub { font-size: 11px; color: var(--dyw-text-muted); margin-top: 1px; }

  .dyw-nav {
    display: flex;
    flex-direction: column;
    gap: 4px;
    flex: 1;
  }
  .dyw-nav-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 12px;
    border-radius: 10px;
    border: none;
    background: transparent;
    color: var(--dyw-text-muted);
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    text-align: left;
    transition: background 0.14s ease, color 0.14s ease;
  }
  .dyw-nav-item:hover {
    background: var(--dyw-bg-hover);
    color: var(--dyw-text);
  }
  .dyw-nav-item.active {
    background: var(--dyw-accent-soft);
    color: var(--dyw-accent);
    font-weight: 600;
  }
  .dyw-sidebar-footer {
    border-top: 1px solid var(--dyw-border);
    padding-top: 10px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 11px;
    color: var(--dyw-text-subtle);
    line-height: 1.45;
  }

  .dyw-main {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: var(--dyw-bg);
  }
  .dyw-topbar {
    height: var(--dyw-topbar-h);
    padding: 0 18px;
    background: var(--dyw-bg-elev);
    border-bottom: 1px solid var(--dyw-border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-shrink: 0;
  }
  .dyw-topbar-left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .dyw-topbar-title {
    font-size: 15px;
    font-weight: 700;
    display: flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
  }
  .dyw-topbar-tabs {
    display: inline-flex;
    align-items: center;
    min-width: 0;
  }
  .dyw-topbar-status {
    font-size: 12px;
    color: var(--dyw-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dyw-topbar-right {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }
  .dyw-topbar-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .dyw-content {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
  }
  .dyw-content.is-flush {
    padding: 0;
    overflow: hidden;
  }

  /* Buttons, Inputs, Badges */
  .dyw-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 6px 12px;
    border-radius: var(--dyw-radius-ctrl);
    border: 1px solid var(--dyw-border-strong);
    background: var(--dyw-bg-card);
    color: var(--dyw-text);
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
  }
  .dyw-btn:hover:not(:disabled) {
    background: var(--dyw-bg-hover);
    border-color: var(--dyw-accent);
  }
  .dyw-btn:disabled { opacity: 0.45; cursor: not-allowed; }
  .dyw-btn-primary {
    background: var(--dyw-accent);
    border-color: var(--dyw-accent);
    color: #fff;
  }
  .dyw-btn-primary:hover:not(:disabled) {
    background: var(--dyw-accent-hover);
    border-color: var(--dyw-accent-hover);
  }
  .dyw-btn-cyan {
    background: var(--dyw-cyan-soft);
    border-color: rgba(37, 244, 238, 0.35);
    color: var(--dyw-cyan);
  }
  .dyw-btn-danger {
    background: var(--dyw-danger-soft);
    border-color: rgba(239, 68, 68, 0.38);
    color: var(--dyw-danger);
  }
  .dyw-btn-danger:hover:not(:disabled) {
    background: var(--dyw-danger);
    border-color: var(--dyw-danger);
    color: #fff;
  }
  .dyw-btn-ghost {
    background: transparent;
    border-color: transparent;
    color: var(--dyw-text-muted);
  }
  .dyw-btn-ghost:hover:not(:disabled) {
    background: var(--dyw-bg-hover);
    border-color: transparent;
    color: var(--dyw-text);
  }
  .dyw-btn-sm { padding: 4px 9px; font-size: 12px; border-radius: 7px; }
  .dyw-btn-icon { width: 30px; height: 30px; padding: 0; }

  .dyw-input, .dyw-select, .dyw-textarea {
    background: var(--dyw-bg-elev);
    border: 1px solid var(--dyw-border-strong);
    color: var(--dyw-text);
    border-radius: var(--dyw-radius-ctrl);
    padding: 6px 10px;
    font-size: 12.5px;
    outline: none;
    transition: border-color 0.14s ease;
  }
  .dyw-input:focus, .dyw-select:focus, .dyw-textarea:focus {
    border-color: var(--dyw-accent);
  }
  .dyw-textarea { width: 100%; min-height: 92px; resize: vertical; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }

  .dyw-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    border-radius: var(--dyw-radius-pill);
    font-size: 11px;
    font-weight: 600;
    background: var(--dyw-bg-hover);
    color: var(--dyw-text-muted);
  }
  .dyw-badge-accent { background: var(--dyw-accent-soft); color: var(--dyw-accent); }
  .dyw-badge-cyan { background: var(--dyw-cyan-soft); color: var(--dyw-cyan); }
  .dyw-badge-warn { background: var(--dyw-warn-soft); color: var(--dyw-warn); }
  .dyw-badge-danger { background: var(--dyw-danger-soft); color: var(--dyw-danger); }
  .dyw-badge-success { background: var(--dyw-success-soft); color: var(--dyw-success); }

  /* Cards & Layout */
  .dyw-card {
    background: var(--dyw-bg-elev);
    border: 1px solid var(--dyw-border);
    border-radius: var(--dyw-radius-card);
    padding: 14px 16px;
    box-shadow: var(--dyw-card-shadow);
  }
  .dyw-card-title { font-size: 13.5px; font-weight: 700; margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .dyw-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .dyw-between { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .dyw-stack { display: flex; flex-direction: column; gap: 12px; }
  .dyw-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .dyw-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
  .dyw-muted { color: var(--dyw-text-muted); font-size: 12px; }

  .dyw-segmented {
    display: inline-flex;
    background: var(--dyw-bg-card);
    border: 1px solid var(--dyw-border);
    border-radius: 9px;
    padding: 2px;
    gap: 2px;
  }
  .dyw-segmented button {
    border: none;
    background: transparent;
    color: var(--dyw-text-muted);
    padding: 4px 11px;
    border-radius: 7px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: background 0.14s ease, color 0.14s ease;
  }
  .dyw-segmented button:hover:not(.active) {
    color: var(--dyw-text);
  }
  .dyw-segmented button.active {
    background: var(--dyw-bg-elev);
    color: var(--dyw-accent);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12);
  }

  .dyw-layout-toggle {
    display: inline-flex;
    background: var(--dyw-bg-card);
    border: 1px solid var(--dyw-border);
    border-radius: 8px;
    padding: 2px;
    gap: 2px;
  }
  .dyw-layout-toggle button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 26px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--dyw-text-muted);
    cursor: pointer;
  }
  .dyw-layout-toggle button.active {
    background: var(--dyw-bg-elev);
    color: var(--dyw-accent);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
  }

  /* Settings Toggle Row */
  .dyw-setting-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 9px 0;
    border-bottom: 1px solid var(--dyw-border);
  }
  .dyw-setting-row:last-child { border-bottom: none; }
  .dyw-setting-label { font-weight: 500; font-size: 12.5px; }
  .dyw-setting-desc { font-size: 11.5px; color: var(--dyw-text-muted); margin-top: 2px; }

  .dyw-switch {
    position: relative;
    width: 36px;
    height: 20px;
    flex-shrink: 0;
    display: inline-block;
  }
  .dyw-switch input { opacity: 0; width: 0; height: 0; }
  .dyw-switch-track {
    position: absolute;
    inset: 0;
    border-radius: 999px;
    background: var(--dyw-bg-hover);
    border: 1px solid var(--dyw-border-strong);
    cursor: pointer;
    transition: background 0.16s ease;
  }
  .dyw-switch-track::after {
    content: "";
    position: absolute;
    width: 14px;
    height: 14px;
    top: 2px;
    left: 2px;
    border-radius: 50%;
    background: #fff;
    transition: transform 0.16s ease;
  }
  .dyw-switch input:checked + .dyw-switch-track {
    background: var(--dyw-accent);
    border-color: var(--dyw-accent);
  }
  .dyw-switch input:checked + .dyw-switch-track::after {
    transform: translateX(16px);
  }

  /* Favorites Split Pane (Unified with Bilibili Split View) */
  .dyw-fav-layout {
    display: grid;
    grid-template-columns: 220px minmax(0, 1fr);
    gap: 14px;
    height: 100%;
    min-height: 0;
    flex: 1;
  }
  .dyw-fav-rail {
    background: var(--dyw-bg-elev);
    border: 1px solid var(--dyw-border);
    border-radius: var(--dyw-radius-card);
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    overflow: auto;
  }
  .dyw-folder-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 7px 9px;
    border-radius: 8px;
    border: none;
    background: transparent;
    color: var(--dyw-text);
    cursor: pointer;
    text-align: left;
    font-size: 12.5px;
    width: 100%;
  }
  .dyw-folder-item:hover { background: var(--dyw-bg-hover); }
  .dyw-folder-item.active { background: var(--dyw-accent-soft); color: var(--dyw-accent); font-weight: 600; }
  .dyw-folder-row {
    display: flex;
    align-items: center;
    gap: 2px;
    border-radius: 8px;
  }
  .dyw-folder-row:hover { background: var(--dyw-bg-hover); }
  .dyw-folder-row.active { background: var(--dyw-accent-soft); }
  .dyw-folder-row .dyw-folder-item {
    flex: 1;
    min-width: 0;
    background: transparent !important;
  }
  .dyw-folder-actions {
    display: flex;
    align-items: center;
    gap: 2px;
    padding-right: 4px;
    opacity: 0;
    transition: opacity 0.14s ease;
    flex-shrink: 0;
  }
  .dyw-folder-row:hover .dyw-folder-actions,
  .dyw-folder-row:focus-within .dyw-folder-actions {
    opacity: 1;
  }
  .dyw-folder-act-btn {
    width: 22px;
    height: 22px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--dyw-text-muted);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    padding: 0;
  }
  .dyw-folder-act-btn:hover { background: var(--dyw-bg-card); color: var(--dyw-text); }
  .dyw-folder-act-btn.danger:hover { color: var(--dyw-danger); }

  .dyw-fav-stage {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    min-height: 0;
    position: relative;
  }
  .dyw-fav-scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding-bottom: 64px;
  }
  .dyw-fav-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(196px, 1fr));
    gap: 10px;
  }
  .dyw-fav-card {
    background: var(--dyw-bg-elev);
    border: 1px solid var(--dyw-border);
    border-radius: 10px;
    overflow: hidden;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    transition: border-color 0.14s ease, transform 0.14s ease;
    position: relative;
  }
  .dyw-fav-card:hover { border-color: var(--dyw-border-strong); transform: translateY(-1px); }
  .dyw-fav-card.selected { border-color: var(--dyw-accent); box-shadow: 0 0 0 1px var(--dyw-accent); }
  .dyw-fav-card.invalid { opacity: 0.74; }
  .dyw-fav-thumb {
    aspect-ratio: 16 / 10;
    background: #0b0d12;
    position: relative;
    overflow: hidden;
  }
  .dyw-fav-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .dyw-fav-check {
    position: absolute;
    top: 7px;
    left: 7px;
    width: 18px;
    height: 18px;
    border-radius: 5px;
    border: 1.5px solid rgba(255, 255, 255, 0.85);
    background: rgba(0, 0, 0, 0.45);
    display: flex;
    align-items: center;
    justify-content: center;
    color: #fff;
    font-size: 11px;
    font-weight: 700;
  }
  .dyw-fav-card.selected .dyw-fav-check { background: var(--dyw-accent); border-color: var(--dyw-accent); }
  .dyw-fav-meta { padding: 8px 10px; display: flex; flex-direction: column; gap: 4px; flex: 1; }
  .dyw-fav-desc {
    font-size: 12.5px;
    font-weight: 500;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .dyw-fav-list-row {
    display: grid;
    grid-template-columns: 24px 68px 1fr 120px 80px 90px;
    align-items: center;
    gap: 10px;
    padding: 7px 10px;
    border-bottom: 1px solid var(--dyw-border);
    cursor: pointer;
  }
  .dyw-fav-list-row:hover { background: var(--dyw-bg-hover); }
  .dyw-fav-list-row.selected { background: var(--dyw-accent-soft); }

  .dyw-action-dock {
    position: sticky;
    bottom: 0;
    z-index: 15;
    background: var(--dyw-bg-elev);
    border: 1px solid var(--dyw-accent);
    border-radius: var(--dyw-radius-card);
    padding: 9px 14px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.32);
  }

  /* Progress & Matrix */
  .dyw-progress-bar {
    height: 7px;
    border-radius: 999px;
    background: var(--dyw-bg-hover);
    overflow: hidden;
  }
  .dyw-progress-fill {
    height: 100%;
    background: linear-gradient(90deg, var(--dyw-accent), var(--dyw-cyan));
    transition: width 0.2s ease;
  }
  .dyw-matrix {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    max-height: 96px;
    overflow: auto;
  }
  .dyw-matrix-cell {
    width: 11px;
    height: 11px;
    border-radius: 3px;
    background: var(--dyw-bg-hover);
  }
  .dyw-matrix-cell.downloading { background: var(--dyw-cyan); }
  .dyw-matrix-cell.done { background: var(--dyw-success); }
  .dyw-matrix-cell.failed { background: var(--dyw-danger); }
  .dyw-matrix-cell.skipped { background: var(--dyw-warn); }

  /* Modal & Toast (Unified) */
  .dyw-modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 2147483200;
    background: rgba(5, 7, 12, 0.68);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
  }
  .dyw-modal {
    width: min(680px, calc(100vw - 40px));
    max-height: calc(100vh - 60px);
    background: var(--dyw-bg-elev);
    border: 1px solid var(--dyw-border-strong);
    border-radius: 14px;
    box-shadow: var(--dyw-shadow);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .dyw-modal-head {
    padding: 13px 16px;
    border-bottom: 1px solid var(--dyw-border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-weight: 700;
    font-size: 14.5px;
  }
  .dyw-modal-body { padding: 14px 16px; overflow: auto; flex: 1; }
  .dyw-modal-foot {
    padding: 11px 16px;
    border-top: 1px solid var(--dyw-border);
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  .dyw-toast-wrap {
    position: fixed;
    top: 18px;
    right: 18px;
    z-index: 2147483300;
    display: flex;
    flex-direction: column;
    gap: 8px;
    pointer-events: none;
  }
  .dyw-toast {
    background: var(--dyw-bg-elev);
    border: 1px solid var(--dyw-border-strong);
    color: var(--dyw-text);
    padding: 10px 14px;
    border-radius: 10px;
    font-size: 12.5px;
    font-weight: 500;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.38);
    pointer-events: auto;
    max-width: 390px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .dyw-toast-text { flex: 1; min-width: 0; word-break: break-word; }
  .dyw-toast-action {
    flex-shrink: 0;
    padding: 3px 10px;
    border-radius: 6px;
    border: 1px solid var(--dyw-accent);
    background: var(--dyw-accent-soft);
    color: var(--dyw-accent);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.14s ease;
  }
  .dyw-toast-action:hover:not(:disabled) {
    background: var(--dyw-accent);
    color: #fff;
  }
  .dyw-toast-action:disabled { opacity: 0.55; cursor: not-allowed; }
  .dyw-toast.success { border-left: 3px solid var(--dyw-success); }
  .dyw-toast.error { border-left: 3px solid var(--dyw-danger); }
  .dyw-toast.warn { border-left: 3px solid var(--dyw-warn); }
  .dyw-toast.info { border-left: 3px solid var(--dyw-cyan); }

  /* Player Tool Button & Popover */
  .dyw-player-btn-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
    margin: 0 6px;
    z-index: 40;
  }
  .dyw-player-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 28px;
    padding: 0 9px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(18, 19, 24, 0.72);
    color: #fff;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    backdrop-filter: blur(8px);
  }
  .dyw-player-btn:hover { background: rgba(254, 44, 85, 0.85); border-color: #fe2c55; }
  .dyw-player-popover {
    position: absolute;
    bottom: 36px;
    right: 0;
    min-width: 204px;
    background: #181a22;
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 12px;
    padding: 6px;
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.56);
    display: flex;
    flex-direction: column;
    gap: 2px;
    z-index: 2147483050;
  }
  .dyw-player-popover button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: 7px 10px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: #f3f5fa;
    font-size: 12px;
    cursor: pointer;
    text-align: left;
  }
  .dyw-player-popover button:hover { background: rgba(254, 44, 85, 0.22); color: #fff; }
  .dyw-player-popover hr { border: none; border-top: 1px solid rgba(255, 255, 255, 0.1); margin: 4px 2px; }

  .dyw-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
  }
  .dyw-table th, .dyw-table td {
    padding: 8px 9px;
    border-bottom: 1px solid var(--dyw-border);
    text-align: left;
    vertical-align: middle;
  }
  .dyw-table th { color: var(--dyw-text-muted); font-weight: 600; }

  .dyw-dropzone {
    border: 1.5px dashed var(--dyw-border-strong);
    border-radius: 10px;
    padding: 16px;
    text-align: center;
    color: var(--dyw-text-muted);
    cursor: pointer;
    transition: border-color 0.15s ease, background 0.15s ease;
  }
  .dyw-dropzone.dragover, .dyw-dropzone:hover {
    border-color: var(--dyw-accent);
    background: var(--dyw-accent-soft);
    color: var(--dyw-text);
  }

  @media (min-width: 861px) {
    .dyw-nav-item[data-tab="settings"] { margin-top: auto; }
  }
  .dyw-backdrop:not([hidden]) ~ .dyw-toast-wrap { top: 84px; }
  .dyw-action-dock [data-batch="cancel_collect"] { margin-left: 8px; }
  .dyw-card:has(> .dyw-table) { overflow-x: auto; }
  @media (min-width:861px) and (max-width:1160px) {
    .dyw-shell { grid-template-columns: 156px minmax(0, 1fr); }
    .dyw-fav-layout { grid-template-columns: 176px minmax(0,1fr); gap: 10px; }
  }
  @media (max-width: 1050px) {
    .dyw-topbar { height: auto; flex-wrap: wrap; padding: 8px 12px; gap: 6px; }
    .dyw-topbar-left { flex-wrap: wrap; }
    .dyw-topbar-right { margin-left: auto; }
    .dyw-topbar-tabs { overflow-x: auto; }
    .dyw-segmented button { white-space: nowrap; }
  }
  @media (max-width: 860px) {
    .dyw-shell {
      width: 100%;
      height: 100dvh;
      border-radius: 0;
      grid-template-columns: 1fr;
      grid-template-rows: auto minmax(0, 1fr);
    }
    .dyw-sidebar {
      flex-direction: row;
      overflow-x: auto;
      padding: 8px;
      border-right: none;
      border-bottom: 1px solid var(--dyw-border);
    }
    .dyw-brand, .dyw-sidebar-footer { display: none; }
    .dyw-nav { flex-direction: row; }
    .dyw-nav-item { white-space: nowrap; }
    .dyw-fav-layout { grid-template-columns: 1fr; grid-template-rows: auto minmax(0, 1fr); }
    .dyw-fav-rail { max-height: 148px; }
  }
`;

export function ensureWorkbenchStyles() {
  if (typeof document === 'undefined') return;
  addStyleTag('dyw-workbench-styles', DYW_STYLES_CSS);
}

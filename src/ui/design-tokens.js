// Synchronized Workbench Design System Tokens (Douyin Edition)
// Neutral palette, spacing, radii, and elevation match Bilibili Workbench 1:1;
// only platform accent colors (--dyw-accent / --dyw-cyan) are customized.

export const DYW_DESIGN_TOKENS_CSS = `
#dyw-root {
  /* Platform Accents */
  --dyw-accent: #FE2C55;
  --dyw-accent-hover: #FF4468;
  --dyw-accent-soft: rgba(254, 44, 85, 0.14);
  --dyw-cyan: #25F4EE;
  --dyw-cyan-soft: rgba(37, 244, 238, 0.14);

  /* Semantic Colors (Shared) */
  --dyw-success: #22C55E;
  --dyw-success-soft: rgba(34, 197, 94, 0.14);
  --dyw-warn: #F59E0B;
  --dyw-warn-soft: rgba(245, 158, 11, 0.16);
  --dyw-danger: #EF4444;
  --dyw-danger-soft: rgba(239, 68, 68, 0.14);

  /* Neutral Dark Palette (Shared) */
  --dyw-bg: #121318;
  --dyw-bg-elev: #1A1C24;
  --dyw-bg-card: #222531;
  --dyw-bg-hover: #292D3B;
  --dyw-border: rgba(255, 255, 255, 0.09);
  --dyw-border-strong: rgba(255, 255, 255, 0.16);
  --dyw-text: #F3F5FA;
  --dyw-text-muted: #9AA3B5;
  --dyw-text-subtle: #6E778A;
  --dyw-shadow: 0 24px 68px rgba(0, 0, 0, 0.54);
  --dyw-card-shadow: 0 2px 12px rgba(0, 0, 0, 0.28);

  /* Geometry & Typography (Shared) */
  --dyw-radius-shell: 16px;
  --dyw-radius-card: 12px;
  --dyw-radius-ctrl: 8px;
  --dyw-radius-pill: 999px;
  --dyw-sidebar-w: 196px;
  --dyw-topbar-h: 52px;

  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  font-size: 13px;
  color: var(--dyw-text);
  color-scheme: dark;
  line-height: 1.48;
  box-sizing: border-box;
}

#dyw-root[data-theme="amoled"] {
  color-scheme: dark;
  --dyw-bg: #000000;
  --dyw-bg-elev: #090A0E;
  --dyw-bg-card: #12141B;
  --dyw-bg-hover: #1B1E28;
  --dyw-border: rgba(255, 255, 255, 0.11);
  --dyw-border-strong: rgba(255, 255, 255, 0.19);
  --dyw-shadow: 0 24px 72px rgba(0, 0, 0, 0.78);
  --dyw-card-shadow: 0 2px 12px rgba(0, 0, 0, 0.45);
}

#dyw-root[data-theme="light"] {
  color-scheme: light;
  --dyw-bg: #F5F6FA;
  --dyw-bg-elev: #FFFFFF;
  --dyw-bg-card: #EEF0F6;
  --dyw-bg-hover: #E5E8F0;
  --dyw-border: rgba(15, 23, 42, 0.09);
  --dyw-border-strong: rgba(15, 23, 42, 0.18);
  --dyw-text: #141824;
  --dyw-text-muted: #5B6475;
  --dyw-text-subtle: #8A93A5;
  --dyw-cyan: #0891B2;
  --dyw-cyan-soft: rgba(8, 145, 178, 0.12);
  --dyw-shadow: 0 22px 60px rgba(15, 23, 42, 0.16);
  --dyw-card-shadow: 0 2px 10px rgba(15, 23, 42, 0.05);
}
`;

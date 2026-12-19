import React, { useMemo } from 'react';

interface SafeAdSlotProps {
  htmlSnippet?: string;
  slotLabel: string;
  minHeight?: number;
  maxWidth?: number;
  className?: string;
  eager?: boolean;
  showSetupHint?: boolean;
  networkName?: string;
}

/**
 * Safely renders third-party display/native banner snippets (Adsterra / Monetag)
 * inside a sandboxed srcDoc iframe without allow-top-navigation or allow-same-origin
 * so ads can NEVER hijack the page, read cookies/storage, or trigger forced redirects.
 */
export const SafeAdSlot: React.FC<SafeAdSlotProps> = ({
  htmlSnippet = '',
  slotLabel,
  minHeight = 90,
  maxWidth = 728,
  className = '',
  eager = false,
}) => {
  const trimmed = String(htmlSnippet || '').trim();

  const srcDoc = useMemo(() => {
    if (!trimmed) return '';
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <base target="_blank" rel="noopener noreferrer" />
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      min-height: ${minHeight}px;
      background: transparent;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow-x: hidden;
      overflow-y: auto;
      font-family: system-ui, -apple-system, sans-serif;
    }
    img, iframe, ins { max-width: 100% !important; }
  </style>
</head>
<body>${trimmed}</body>
</html>`;
  }, [trimmed, minHeight]);

  // Auto-collapse silently when no Adsterra / Monetag banner code is configured yet
  if (!trimmed) {
    return null;
  }

  return (
    <div className={`w-full flex flex-col items-center ${className}`}>
      <div
        className="w-full rounded-xl bg-white border border-slate-200/80 overflow-hidden"
        style={{ maxWidth: `${maxWidth}px` }}
      >
        <div className="px-3 py-1 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
          <span>Advertisement</span>
          <span>{slotLabel}</span>
        </div>
        <iframe
          title={`Ad slot ${slotLabel}`}
          srcDoc={srcDoc}
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="strict-origin-when-cross-origin"
          loading={eager ? 'eager' : 'lazy'}
          style={{ width: '100%', height: `${minHeight}px`, border: '0', display: 'block' }}
        />
      </div>
    </div>
  );
};

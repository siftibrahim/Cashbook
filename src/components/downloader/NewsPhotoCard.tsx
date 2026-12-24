import React, { useMemo, useState } from 'react';

export type NewsPhotoCardVariant = 'crimson' | 'overlay';

interface NewsPhotoCardProps {
  title: string;
  category: string;
  imageUrl?: string;
  cleanImageUrl?: string;
  variant?: NewsPhotoCardVariant;
  size?: 'lead' | 'grid' | 'related';
  headingTag?: 'h1' | 'h2' | 'h3';
  isBreaking?: boolean;
  className?: string;
}

export function getBrandedNewsImageUrl(
  rawUrl?: string,
  pos: 'tl' | 'bl' | 'tr' = 'tl',
  size: 'thumb' | 'full' = 'thumb',
  category?: string,
  seed?: string
): string {
  const clean = String(rawUrl || '').trim();
  if (!clean) {
    return `/api/news/branded-image?pos=${pos}&size=${size}&cat=${encodeURIComponent(category || 'বাংলাদেশ')}&seed=${encodeURIComponent(seed || category || 'twing')}`;
  }
  if (/^\/api\/news\/[^/]+\/image/i.test(clean)) {
    const sep = clean.includes('?') ? '&' : '?';
    return `${clean}${sep}pos=${pos}&size=${size}`;
  }
  if (clean.startsWith('/api/news/')) return clean;
  if (/^https:\/\//i.test(clean)) {
    return `/api/news/branded-image?url=${encodeURIComponent(clean)}&pos=${pos}&size=${size}&cat=${encodeURIComponent(category || 'বাংলাদেশ')}&seed=${encodeURIComponent(seed || clean)}`;
  }
  return clean;
}

function splitHeadlineForOverlay(raw: string): { highlight: string; rest: string } {
  const title = String(raw || '').trim();
  if (!title) return { highlight: '', rest: '' };

  // Highlight quoted opening phrase if present (matches Bangladeshi newsroom photocard style)
  const quoted = title.match(/^([‘'"“][^’'"”]{4,46}[’'"”])\s*(.*)$/);
  if (quoted && quoted[1]) {
    return { highlight: quoted[1], rest: quoted[2] || '' };
  }

  // Otherwise highlight first 2–3 words (up to ~24 chars)
  const words = title.split(/\s+/).filter(Boolean);
  if (words.length <= 3) {
    return { highlight: title, rest: '' };
  }
  const leadCount = words[0].length + (words[1]?.length || 0) < 16 ? 3 : 2;
  return {
    highlight: words.slice(0, leadCount).join(' '),
    rest: words.slice(leadCount).join(' '),
  };
}

export const TwingNewsBadge: React.FC<{ compact?: boolean }> = ({ compact }) => (
  <span
    aria-label="TWING NEWS"
    className={`relative inline-flex items-stretch select-none overflow-hidden rounded-[3px] -skew-x-[10deg] border border-[#facc15]/65 shadow-[0_3px_12px_rgba(0,0,0,0.65)] ${
      compact ? 'text-[8.5px]' : 'text-[9.5px] sm:text-[10.5px]'
    }`}
  >
    {/* Solid dark metallic broadcast base for TWING */}
    <span className="relative flex items-center gap-1 bg-gradient-to-b from-[#1e293b] via-[#0f172a] to-[#020617] px-2 py-[2.5px]">
      <span
        className={`inline-block rounded-full bg-[#facc15] shadow-[0_0_6px_rgba(250,204,21,0.95)] skew-x-[10deg] ${
          compact ? 'w-1 h-1' : 'w-1.5 h-1.5'
        }`}
      />
      <span className="skew-x-[10deg] font-black uppercase tracking-[0.16em] text-white leading-none">
        TWING
      </span>
    </span>
    {/* Vibrant crimson broadcast tag for NEWS */}
    <span className="relative flex items-center bg-gradient-to-r from-[#e11d48] via-[#cc0000] to-[#991b1b] px-1.5 py-[2.5px] border-l border-[#facc15]/70">
      <span className="skew-x-[10deg] font-black uppercase tracking-[0.14em] text-[#fef08a] leading-none">
        NEWS
      </span>
    </span>
    {/* Subtle top specular highlight */}
    <span className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/60 to-transparent" />
  </span>
);

export const NewsPhotoCard: React.FC<NewsPhotoCardProps> = ({
  title,
  category,
  imageUrl,
  cleanImageUrl,
  variant = 'crimson',
  size = 'grid',
  headingTag = 'h3',
  isBreaking = false,
  className = '',
}) => {
  const [cleanFailed, setCleanFailed] = useState(false);
  const [proxyFailed, setProxyFailed] = useState(false);
  const [rawFailed, setRawFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  const badgePos: 'tl' | 'bl' = variant === 'overlay' ? 'bl' : 'tl';
  const imgSize: 'thumb' | 'full' = size === 'lead' ? 'full' : 'thumb';
  const hasCleanDirect = Boolean(
    cleanImageUrl &&
      /^https:\/\//i.test(cleanImageUrl) &&
      !cleanImageUrl.toLowerCase().includes('/og-image/') &&
      !cleanFailed
  );
  const brandedSrc = useMemo(
    () => getBrandedNewsImageUrl(imageUrl, badgePos, imgSize, category, title),
    [imageUrl, badgePos, imgSize, category, title]
  );
  const isUsingCleanDirect = hasCleanDirect;
  const isUsingBranded = !isUsingCleanDirect && Boolean(brandedSrc && brandedSrc.startsWith('/api/news/')) && !proxyFailed;
  const activeSrc = isUsingCleanDirect ? cleanImageUrl! : isUsingBranded ? brandedSrc : imageUrl || '';
  const hasImage = Boolean(activeSrc && activeSrc.trim()) && !rawFailed;

  const handleImgError = () => {
    if (isUsingCleanDirect) {
      setCleanFailed(true);
      setImgLoaded(false);
    } else if (isUsingBranded) {
      setProxyFailed(true);
      setImgLoaded(false);
    } else {
      setRawFailed(true);
    }
  };

  // Show crisp HTML TWING NEWS badge whenever using clean direct photo, loading, or fallback
  // (hides only once a server-baked pixel badge finishes loading so there's never a double logo)
  const showHtmlBadge = isUsingCleanDirect || !hasImage || !isUsingBranded || !imgLoaded;

  const { highlight, rest } = useMemo(() => splitHeadlineForOverlay(title), [title]);
  const Heading = headingTag;

  const titleSizeClass =
    size === 'lead'
      ? 'text-[19px] sm:text-[25px] md:text-[27px] leading-[1.34]'
      : size === 'related'
      ? 'text-[13.5px] sm:text-[14px] leading-[1.36]'
      : 'text-[15.5px] sm:text-[17px] leading-[1.36]';

  if (variant === 'overlay') {
    const aspectClass =
      size === 'lead'
        ? 'aspect-[3/2] sm:aspect-[16/10]'
        : 'aspect-[3/2]';

    return (
      <div
        className={`relative w-full ${aspectClass} rounded-lg overflow-hidden bg-gradient-to-br from-[#230606] via-[#111827] to-[#020617] border border-slate-200/80 shadow-xs ${className}`}
      >
        {hasImage && (
          <img
            src={activeSrc}
            alt={title}
            loading={size === 'lead' ? 'eager' : 'lazy'}
            decoding="async"
            fetchPriority={size === 'lead' ? 'high' : 'auto'}
            referrerPolicy="no-referrer"
            onLoad={() => setImgLoaded(true)}
            onError={handleImgError}
            className={`absolute inset-0 w-full h-full object-cover object-left-top group-hover:scale-[1.03] transition-all duration-300 ${
              imgLoaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}

        {/* Top editorial dark gradient for crisp headline contrast */}
        <div
          className={`absolute inset-0 pointer-events-none ${
            hasImage
              ? 'bg-gradient-to-b from-black/92 via-black/58 via-[46%] to-black/15'
              : 'bg-gradient-to-br from-[#6a0404]/90 via-[#1f0707]/95 to-black'
          }`}
        />

        {/* Headline block with signature gold accent bar */}
        <div
          className={`relative z-10 flex flex-col justify-between h-full ${
            size === 'lead' ? 'p-4 sm:p-5' : size === 'related' ? 'p-2.5' : 'p-3.5'
          }`}
        >
          <div className="max-w-[96%]">
            <div className="flex items-center gap-2 mb-1">
              {isBreaking && (
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#ef4444] animate-pulse" />
              )}
              <span
                className={`font-semibold text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)] ${
                  size === 'lead' ? 'text-xs sm:text-[13px]' : 'text-[10.5px] sm:text-[11px]'
                }`}
              >
                {category || 'সংবাদ'}
              </span>
            </div>

            <Heading
              className={`font-news-serif font-extrabold border-l-[3.5px] border-[#facc15] pl-2.5 sm:pl-3 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] line-clamp-3 ${titleSizeClass}`}
            >
              <span className="text-[#facc15]">{highlight}</span>
              {rest && <span className="text-white"> {rest}</span>}
            </Heading>
          </div>

          {showHtmlBadge && (
            <div className="flex items-center justify-between pt-2">
              <TwingNewsBadge compact={size === 'related'} />
            </div>
          )}
        </div>
      </div>
    );
  }

  // Variant: 'crimson' (Daily Ittefaq signature photo + deep maroon headline banner)
  const photoRatioClass =
    size === 'lead'
      ? 'aspect-[3/2] sm:aspect-[16/9]'
      : 'aspect-[3/2]';

  return (
    <div
      className={`relative w-full rounded-lg overflow-hidden bg-[#4d0303] border border-slate-200/80 shadow-xs flex flex-col ${className}`}
    >
      {/* Photo Area — logo is permanently baked into JPEG and outer 6.5% borders are cropped */}
      <div className={`relative w-full ${photoRatioClass} overflow-hidden bg-gradient-to-br from-[#3c0707] via-[#1e0a0a] to-[#0f172a]`}>
        {hasImage ? (
          <img
            src={activeSrc}
            alt={title}
            loading={size === 'lead' ? 'eager' : 'lazy'}
            decoding="async"
            fetchPriority={size === 'lead' ? 'high' : 'auto'}
            referrerPolicy="no-referrer"
            onLoad={() => setImgLoaded(true)}
            onError={handleImgError}
            className={`w-full h-full object-cover object-left-top group-hover:scale-[1.03] transition-all duration-300 ${
              imgLoaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#6e0606] via-[#4a0303] to-[#230101] flex items-center justify-center">
            <span className="font-news-serif text-xs font-bold tracking-widest uppercase text-[#facc15]/70">
              {category || 'সংবাদ'}
            </span>
          </div>
        )}

        {/* Always show TWING NEWS badge while loading or if falling back to raw URL */}
        {showHtmlBadge && (
          <div className="absolute top-2.5 left-2.5 z-10">
            <TwingNewsBadge compact={size === 'related'} />
          </div>
        )}

        {/* Breaking / Category micro-tag top-right */}
        {(isBreaking || size === 'lead') && (
          <div
            className={`absolute top-2 right-2 z-10 px-2 py-0.5 rounded text-[10px] font-bold tracking-wide text-white shadow-xs ${
              isBreaking ? 'bg-[#cc0000]' : 'bg-black/50 backdrop-blur-[2px] border border-white/15'
            }`}
          >
            {isBreaking ? 'ব্রেকিং' : category}
          </div>
        )}
      </div>

      {/* Signature Deep Crimson / Maroon Headline Banner */}
      <div
        className={`relative bg-gradient-to-b from-[#7a0707] via-[#5e0303] to-[#3c0101] border-t-2 border-[#facc15]/55 flex items-center justify-center text-center ${
          size === 'lead'
            ? 'px-4 py-3.5 sm:px-6 sm:py-4'
            : size === 'related'
            ? 'px-2.5 py-2'
            : 'px-3 py-2.5 sm:px-3.5 sm:py-3'
        }`}
      >
        <Heading
          className={`font-news-serif font-extrabold text-[#fde047] drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] line-clamp-3 ${titleSizeClass}`}
        >
          {title}
        </Heading>
      </div>
    </div>
  );
};

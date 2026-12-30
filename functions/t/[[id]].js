/**
 * Cloudflare Pages Function — GET /t/<uuid> (and /t?id=<uuid>)
 * Also re-exported by /t.html and /tournament/<uuid>.
 *
 * Serves:
 *   1. Dynamic Open Graph & Twitter Card meta tags (title, venue, level,
 *      date, fee, capacity, tournament/organizer logo) so WhatsApp, iMessage,
 *      Instagram, and Telegram render a rich card for every shared tournament.
 *   2. Apple Smart App Banner (`apple-itunes-app`) for Safari users.
 *   3. A branded fallback landing page with the real tournament summary, a
 *      direct `padelite://t/<uuid>` deep-link button (which opens the installed
 *      app from Safari/Chrome/in-app browsers without hitting Apple's
 *      same-domain Universal Link block), and App Store / Google Play buttons.
 */

const SUPABASE_URL = 'https://xpmywslmsaowiggwxxvn.supabase.co';
const SUPABASE_KEY = 'sb_publishable_HHzRELKS71MwGhDS920Zfw_0ICxuEBa';
const SITE_ROOT = 'https://padeliteapp.com';
const DEFAULT_LOGO = `${SITE_ROOT}/assets/logo.png`;
const APP_STORE_URL = 'https://apps.apple.com/eg/app/padelite-eg/id6776759466';
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.padelite.app';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function onRequestGet({ request, params }) {
  const url = new URL(request.url);
  const pathPart = Array.isArray(params?.id) ? params.id[0] : params?.id;
  const rawId = (pathPart || url.searchParams.get('id') || '').trim();
  const id = UUID_RE.test(rawId) ? rawId.toLowerCase() : null;

  const preview = id ? await fetchPreview(id) : null;
  const html = renderHtml({ id, preview });

  return new Response(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=60, s-maxage=120',
      'x-content-type-options': 'nosniff',
    },
  });
}

async function fetchPreview(id) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_tournament_share_preview`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_tournament_id: id }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data && typeof data === 'object' && data.id ? data : null;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function formatCategory(cat) {
  const map = {
    men: 'Men',
    women: 'Women',
    mixed: 'Mixed',
    open: 'Open',
    juniors: 'Juniors',
  };
  return map[String(cat || '').toLowerCase()] || (cat ? String(cat) : '');
}

function formatStatus(status) {
  const map = {
    registration_open: { label: 'Registration Open', cls: 'open' },
    registration_closed: { label: 'Registration Closed', cls: 'closed' },
    live: { label: 'Live Now', cls: 'live' },
    completed: { label: 'Completed', cls: 'done' },
  };
  return map[String(status || '').toLowerCase()] || null;
}

function formatDate(iso, countryCode) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const tzMap = {
      EG: 'Africa/Cairo',
      SA: 'Asia/Riyadh',
      AE: 'Asia/Dubai',
      QA: 'Asia/Qatar',
      KW: 'Asia/Kuwait',
      BH: 'Asia/Bahrain',
      OM: 'Asia/Muscat',
      JO: 'Asia/Amman',
    };
    const timeZone = tzMap[String(countryCode || 'EG').toUpperCase()] || 'Africa/Cairo';
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(d);
  } catch (_) {
    return '';
  }
}

function formatFee(preview) {
  const fee = Number(preview.entry_fee_egp || 0);
  if (!fee) return 'Free entry';
  const cur = (preview.currency_code || 'EGP').trim();
  const isAmer = String(preview.format || '').toLowerCase().startsWith('americano');
  return `${fee} ${cur} / ${isAmer ? 'player' : 'team'}`;
}

function renderHtml({ id, preview }) {
  const canonicalUrl = id ? `${SITE_ROOT}/t/${id}` : `${SITE_ROOT}/t.html`;
  const deepLink = id ? `padelite://t/${id}` : 'padelite://';

  const title = preview?.name
    ? `${preview.name} · Padelite`
    : 'Open Tournament in Padelite';

  const ogTitle = preview?.name || 'Padelite Tournament';
  const logoUrl = (preview?.logo_url && /^https?:\/\//i.test(preview.logo_url))
    ? preview.logo_url
    : DEFAULT_LOGO;

  const isAmer = String(preview?.format || '').toLowerCase().startsWith('americano');
  const category = preview ? formatCategory(preview.category) : '';
  const levelStr = preview && preview.level_min != null && preview.level_max != null
    ? `Level ${Number(preview.level_min).toFixed(1)}–${Number(preview.level_max).toFixed(1)}`
    : '';
  const dateStr = preview ? formatDate(preview.starts_at, preview.country_code) : '';
  const feeStr = preview ? formatFee(preview) : '';
  const statusInfo = preview ? formatStatus(preview.status) : null;
  const spotsStr = preview?.team_capacity
    ? `${preview.confirmed_count || 0}/${preview.team_capacity} ${isAmer ? 'players' : 'teams'}`
    : '';

  const descParts = [];
  if (preview?.venue) descParts.push(`📍 ${preview.venue}`);
  if (dateStr) descParts.push(`🗓 ${dateStr}`);
  const metaLine = [category, levelStr].filter(Boolean).join(' · ');
  if (metaLine) descParts.push(metaLine);
  if (feeStr) descParts.push(feeStr);
  if (spotsStr) descParts.push(spotsStr);

  const ogDescription = descParts.length
    ? descParts.join(' · ')
    : 'Tap to view standings, draw, and register in the Padelite app.';

  const chipsHtml = preview
    ? [
        preview.venue ? `<span class="chip">📍 ${esc(preview.venue)}</span>` : '',
        dateStr ? `<span class="chip">🗓 ${esc(dateStr)}</span>` : '',
        metaLine ? `<span class="chip">🎾 ${esc(metaLine)}</span>` : '',
        feeStr ? `<span class="chip">💳 ${esc(feeStr)}</span>` : '',
        spotsStr ? `<span class="chip">👥 ${esc(spotsStr)}</span>` : '',
      ].filter(Boolean).join('\n        ')
    : '';

  const statusBadgeHtml = statusInfo
    ? `<div class="status-badge ${statusInfo.cls}">${esc(statusInfo.label)}</div>`
    : '';

  const organizerHtml = preview?.organizer_name
    ? `<div class="org-name">Hosted by ${esc(preview.organizer_name)}</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)}</title>
  <meta name="theme-color" content="#FAF7F1">
  <link rel="icon" type="image/png" href="/assets/favicon.png">
  <link rel="canonical" href="${esc(canonicalUrl)}">

  <!-- Apple Smart App Banner -->
  <meta name="apple-itunes-app" content="app-id=6776759466, app-argument=${esc(canonicalUrl)}">

  <!-- Open Graph: Dynamic WhatsApp / iMessage / Instagram preview -->
  <meta property="og:site_name" content="Padelite">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${esc(canonicalUrl)}">
  <meta property="og:title" content="${esc(ogTitle)}">
  <meta property="og:description" content="${esc(ogDescription)}">
  <meta property="og:image" content="${esc(logoUrl)}">
  <meta property="og:image:alt" content="${esc(ogTitle)}">

  <!-- Twitter / X -->
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="${esc(ogTitle)}">
  <meta name="twitter:description" content="${esc(ogDescription)}">
  <meta name="twitter:image" content="${esc(logoUrl)}">

  <link rel="stylesheet" href="/styles.css">
  <style>
    body { min-height: 100vh; display: flex; flex-direction: column; background: var(--bg, #FAF7F1); }
    .share-wrap {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 32px 20px;
    }
    .share-card {
      background: var(--surface, #FFFFFF);
      border: 1px solid var(--border, #E8E1D5);
      border-radius: 20px;
      padding: 32px 26px;
      max-width: 440px;
      width: 100%;
      text-align: center;
      box-shadow: 0 12px 32px rgba(10, 15, 23, 0.08);
    }
    .share-card img.logo {
      width: 84px;
      height: 84px;
      object-fit: cover;
      border-radius: 20px;
      margin: 0 auto 14px;
      display: block;
      border: 1px solid var(--border, #E8E1D5);
      background: #0A0F17;
    }
    .status-badge {
      display: inline-block;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      padding: 5px 12px;
      border-radius: 999px;
      margin-bottom: 12px;
    }
    .status-badge.open { background: rgba(22, 163, 74, 0.12); color: #15803D; }
    .status-badge.live { background: rgba(230, 107, 35, 0.14); color: #C2410C; }
    .status-badge.closed { background: rgba(100, 116, 139, 0.14); color: #475569; }
    .status-badge.done { background: rgba(37, 99, 235, 0.12); color: #1D4ED8; }
    .share-card h1 {
      font-size: 22px;
      font-weight: 900;
      line-height: 1.25;
      margin: 0 0 6px;
      color: var(--text, #0A0F17);
    }
    .org-name {
      font-size: 13px;
      font-weight: 700;
      color: var(--accent, #E66B23);
      margin-bottom: 14px;
    }
    .subtitle {
      color: var(--muted, #55606E);
      font-size: 14px;
      margin: 0 0 18px;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 8px;
      margin: 14px 0 24px;
    }
    .chip {
      font-size: 13px;
      font-weight: 600;
      color: var(--text, #1F2A38);
      background: var(--bg, #FAF7F1);
      border: 1px solid var(--border, #E8E1D5);
      padding: 6px 11px;
      border-radius: 10px;
    }
    .share-buttons {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .share-buttons a {
      display: block;
      background: var(--accent, #E66B23);
      color: #fff !important;
      padding: 14px 16px;
      border-radius: 12px;
      font-weight: 800;
      font-size: 15px;
      text-decoration: none;
    }
    .share-buttons a:hover { background: var(--accent-hover, #C95716); }
    .store-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .share-buttons a.secondary {
      background: var(--bg, #FAF7F1);
      color: var(--text, #0A0F17) !important;
      border: 1px solid var(--border, #E8E1D5);
      font-size: 13px;
      padding: 12px 10px;
    }
    .share-buttons a.secondary:hover { background: var(--border, #E8E1D5); }
    .foot-brand {
      margin-top: 18px;
      font-size: 12px;
      color: var(--muted, #6B7280);
    }
  </style>
</head>
<body>
<div class="share-wrap">
  <div class="share-card">
    <img class="logo" src="${esc(logoUrl)}" alt="${esc(ogTitle)}" onerror="this.src='/assets/logo.png'">
    ${statusBadgeHtml}
    <h1>${esc(preview?.name || 'Open in Padelite')}</h1>
    ${organizerHtml}
    ${chipsHtml
      ? `<div class="chips">\n        ${chipsHtml}\n      </div>`
      : `<p class="subtitle">This link points to a tournament in the Padelite app. Tap below to open it.</p>`}
    <div class="share-buttons">
      <a id="deeplink" href="${esc(deepLink)}">Open in Padelite App</a>
      <div class="store-row">
        <a class="secondary" href="${APP_STORE_URL}" target="_blank" rel="noopener">App Store</a>
        <a class="secondary" href="${PLAY_STORE_URL}" target="_blank" rel="noopener">Google Play</a>
      </div>
    </div>
    <div class="foot-brand">Padelite · Padel Tournament Platform</div>
  </div>
</div>
</body>
</html>`;
}

function esc(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

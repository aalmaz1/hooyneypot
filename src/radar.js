import { createClock } from './time.js';
// A schematic visualization of the last fetched events, not a map or live packet feed.
export function renderRadar(document, { data, demo, disconnected, t, locale, clock = createClock({ locale }) }) {
  const radar = document.getElementById('activity-radar');
  if (!radar) return;
  const state = disconnected && !demo ? 'offline' : demo ? 'demo' : data ? 'ready' : 'waiting';
  radar.dataset.state = state;
  const stateText = { offline: 'Log disconnected', demo: 'SIMULATED SIGNALS', ready: 'SYNCED · 30s POLLING', waiting: 'Waiting for data' }[state];
  document.getElementById('radar-state').textContent = t(stateText);
  document.getElementById('radar-total').textContent = data ? Number(data.stats?.total || 0).toLocaleString(locale) : '—';
  const lifetimeTotal = Number(data?.lifetimeTotal);
  document.getElementById('radar-lifetime-total').textContent = Number.isFinite(lifetimeTotal) ? lifetimeTotal.toLocaleString(locale) : '—';
  const lifetimeStartedAt = Number(data?.lifetimeStartedAt);
  const lifetimeNote = document.getElementById('radar-lifetime-note');
  lifetimeNote.textContent = lifetimeStartedAt > 0
    ? `${t('Since history began')} · ${new Intl.DateTimeFormat(locale, { timeZone: 'UTC', year: 'numeric', month: 'short', day: '2-digit' }).format(new Date(lifetimeStartedAt * 1000))} UTC`
    : '';
  const events = data?.events || [];
  const latest = events.reduce((max, e) => Math.max(max, Number(e.created_at) || 0), 0);
  document.getElementById('radar-latest').textContent = latest ? clock.labeled(latest) : '—';
  document.getElementById('radar-latest').title = latest ? clock.full(latest) : '';
  radar.setAttribute('aria-label', t('Schematic of recent recorded events, not geographic locations.'));
  const points = events.slice(0, 12).map((event, index) => {
    const dot = document.createElement('span');
    dot.className = 'radar-blip';
    // Deterministic event-based placement; never claim the coordinates are geolocation.
    const id = Number(event.id) || index + 1;
    const angle = ((id * 137.508) % 360) * Math.PI / 180;
    const radius = 22 + (Math.abs(id * 17) % 21);
    dot.style.left = `${50 + Math.cos(angle) * radius}%`;
    dot.style.top = `${50 + Math.sin(angle) * radius}%`;
    const age = Math.max(0, (data.updatedAt || latest) - event.created_at);
    dot.style.opacity = String(Math.max(0.25, 1 - age / 86400));
    dot.title = clock.full(event.created_at);
    return dot;
  });
  document.getElementById('radar-blips').replaceChildren(...points);
  document.getElementById('radar-caption').textContent = demo ? t('Demo · simulated events') : t('Last fetched events · schematic');
}

// All history dates are calendar dates in UTC, independent of the display clock.
export function renderHistory(document, data, t, locale) {
  const $ = id => document.getElementById(id);
  const node = (tag, text, className) => { const el = document.createElement(tag); el.textContent = text; if (className) el.className = className; return el; };
  const start = new Date(data.startedAt * 1000).toISOString().slice(0, 10);
  const today = new Date(data.updatedAt * 1000).toISOString().slice(0, 10);
  const totals = new Map(); const categories = new Map();
  for (const item of data.counts) { totals.set(item.day, (totals.get(item.day) || 0) + item.count); categories.set(item.category, (categories.get(item.category) || 0) + item.count); }
  $('history-total').textContent = totals.size ? [...totals.values()].reduce((a, b) => a + b, 0).toLocaleString(locale) : '—';
  const partial = start.slice(0, 7) >= data.month || data.month === today.slice(0, 7);
  $('history-status').textContent = t(!totals.size ? 'No recorded observations · UTC' : partial ? 'Partial month · UTC' : 'Recorded observations · UTC');
  $('history-start').textContent = t('History collection started') + ': ' + new Date(data.startedAt * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const days = new Date(Date.UTC(Number(data.month.slice(0, 4)), Number(data.month.slice(5)), 0)).getUTCDate();
  const max = Math.max(1, ...totals.values());
  const bars = [];
  for (let i = 1; i <= days; i++) {
    const day = data.month + '-' + String(i).padStart(2, '0');
    const count = totals.get(day);
    const flags = data.days.find(x => x.day === day);
    const limited = flags?.global_limited || flags?.unknown_limited;
    const bar = node('div', '', 'history-day' + (count === undefined ? ' no-observations' : '') + (limited ? ' history-limited' : ''));
    const fill = node('i', ''); fill.style.height = count === undefined ? '2px' : Math.max(2, count / max * 100) + '%';
    const description = day > today ? 'Future day' : day < start ? 'Before history collection' : count === undefined ? 'No recorded observations; coverage unknown' : 'Recorded requests';
    bar.title = day + ' UTC · ' + t(description) + (count === undefined ? '' : ': ' + count.toLocaleString(locale)) + (limited ? ' · ' + t('Recording limit reached') : '') + (day === start || day === today ? ' · ' + t('Partial day') : '');
    bar.setAttribute('aria-label', bar.title); bar.tabIndex = 0;
    bar.append(fill, node('small', String(i))); bars.push(bar);
  }
  $('history-bars').replaceChildren(...bars);
  const labels = { secrets: 'Secret probes', cms: 'CMS probes', login: 'Login panel', files: 'File probes', services: 'Service discovery', api: 'API discovery', config: 'Configuration probes', unknown: 'Unclassified request' };
  $('history-categories').replaceChildren(...[...categories].sort((a,b) => b[1]-a[1]).map(([category,count]) => node('span', t(labels[category] || 'Unclassified request') + ': ' + count.toLocaleString(locale))));
}

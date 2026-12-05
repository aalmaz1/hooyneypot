export function timeMode(value) { return value === 'utc' ? 'utc' : 'local'; }
export function browserTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; }
  catch { return 'UTC'; }
}
// Formatting only: timestamps, rolling statistics and UTC collection budgets are unchanged.
export function createClock({ mode = 'local', locale = 'en-GB', localZone = browserTimeZone() } = {}) {
  let zone = timeMode(mode) === 'utc' ? 'UTC' : localZone;
  try { new Intl.DateTimeFormat(locale, { timeZone: zone }).format(0); }
  catch { zone = 'UTC'; }
  const time = new Intl.DateTimeFormat(locale, { timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const short = new Intl.DateTimeFormat(locale, { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const full = new Intl.DateTimeFormat(locale, { timeZone: zone, year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'longOffset' });
  return {
    zone,
    time: seconds => time.format(new Date(seconds * 1000)),
    short: seconds => short.format(new Date(seconds * 1000)),
    full: seconds => full.format(new Date(seconds * 1000)) + ' · ' + zone,
    labeled: seconds => time.format(new Date(seconds * 1000)) + ' ' + zone
  };
}

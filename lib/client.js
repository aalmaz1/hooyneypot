// User-Agent is untrusted and spoofable. Store only an allowlisted family,
// never the original header, versions, device identifiers or arbitrary text.
export function clientFamily(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const ua = value.slice(0, 2048);
  const families = [
    [/\bcurl\//i, 'curl'], [/\bWget\//i, 'Wget'],
    [/\bpython-requests\//i, 'python-requests'], [/\bpython-httpx\//i, 'HTTPX'],
    [/\bGo-http-client\//i, 'Go HTTP client'], [/\baxios\//i, 'Axios'],
    [/\bGooglebot\b/i, 'Googlebot'], [/\bbingbot\b/i, 'Bingbot'],
    [/\bEdg(?:A|iOS)?\//i, 'Edge'], [/\bOPR\//i, 'Opera'],
    [/\bSamsungBrowser\//i, 'Samsung Internet'], [/\b(?:Firefox|FxiOS)\//i, 'Firefox'],
    [/\b(?:Chrome|CriOS)\//i, 'Chrome'], [/\bVersion\/[^ ]+.*\bSafari\//i, 'Safari']
  ];
  return families.find(([pattern]) => pattern.test(ua))?.[1] || 'Other';
}

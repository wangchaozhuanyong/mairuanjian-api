function normalizeString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function isPlaceholderLikeString(value) {
  const text = normalizeString(value);
  if (!text) return false;

  if (
    /(^|[\s:/._@-])(replace_with|placeholder|your-admin-api|your-domain)([\s:/._@-]|$)/i.test(text)
  ) {
    return true;
  }

  try {
    const url = new URL(text);
    const hostname = url.hostname.toLowerCase();
    if (
      hostname === 'example.com' ||
      hostname.endsWith('.example.com') ||
      hostname === 'example.net' ||
      hostname.endsWith('.example.net') ||
      hostname === 'example.org' ||
      hostname.endsWith('.example.org') ||
      hostname.endsWith('.test') ||
      hostname.endsWith('.invalid')
    ) {
      return true;
    }
  } catch {
    // Not a URL. Fall through to plain text placeholder checks.
  }

  return false;
}

function collectPlaceholderLikeInput(value, path = '$', findings = []) {
  if (findings.length >= 12) return findings;
  if (typeof value === 'string') {
    if (isPlaceholderLikeString(value)) findings.push(path);
    return findings;
  }
  if (!value || typeof value !== 'object') return findings;
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      collectPlaceholderLikeInput(item, `${path}[${index}]`, findings)
    );
    return findings;
  }
  for (const [key, entryValue] of Object.entries(value)) {
    collectPlaceholderLikeInput(entryValue, `${path}.${key}`, findings);
    if (findings.length >= 12) break;
  }
  return findings;
}

export function assertNoPlaceholderSmokeInput(input, smokeName) {
  const findings = collectPlaceholderLikeInput(input);
  if (!findings.length) return;
  throw new Error(
    `${smokeName} input still contains placeholder values at ${findings.join(
      ', '
    )}; replace every example value with real production-equivalent settings, credentials, IDs, and safe test payloads before running this smoke.`
  );
}

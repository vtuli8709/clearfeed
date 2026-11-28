// Read only structured disclosure UI from the main video's watch data.
export function hasWatchDisclosure(html) {
  const match = html.match(/(?:\bvar ytInitialData|window\["ytInitialData"\])\s*=\s*(\{[^]*?\})\s*;?\s*<\/script>/);
  if (!match) return false;
  let data;
  try { data = JSON.parse(match[1]); } catch { return false; }
  const watch = data.contents?.twoColumnWatchNextResults;
  const rows = watch?.results?.results?.contents ?? [];
  const primary = [
    ...rows.flatMap(row => [row.videoPrimaryInfoRenderer, row.videoSecondaryInfoRenderer]),
    ...(data.engagementPanels ?? []).filter(panel =>
      /structured-description/.test(panel.engagementPanelSectionListRenderer?.targetId ?? ''))
  ].filter(Boolean);
  const label = /^(?:AI|AI.generated or altered|altered or synthetic content)$/i;
  function inspect(value, inBadge = false) {
    if (!value || typeof value !== 'object') {
      return inBadge && typeof value === 'string' && label.test(value.trim());
    }
    return Object.entries(value).some(([key, child]) => {
      if (/^(?:title|description|subtitle)$/.test(key) && !inBadge) return false;
      if (/^(?:url|trackingParams|shortDescription)$/.test(key)) return false;
      return inspect(child, inBadge || /badge|disclosure|metadataRow|infoPanel|videoDescriptionHeader|buttonViewModel/i.test(key));
    });
  }
  return primary.some(section => inspect(section));
}

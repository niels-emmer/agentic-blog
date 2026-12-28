/** Estimate reading time for a sectioned article at ~200 words per minute. */
export function readingTimeMinutes(sections: { paragraphs: string[] }[]): number {
  const words = sections.reduce((total, section) => {
    const text = section.paragraphs.join(' ');
    return total + (text.trim() ? text.trim().split(/\s+/).length : 0);
  }, 0);
  return Math.max(1, Math.round(words / 200));
}

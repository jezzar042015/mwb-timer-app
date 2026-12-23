export function formatMeetingTime(
  timestamp: number,
  timezone: string,
  includeSeconds = false,
): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    second: includeSeconds ? '2-digit' : undefined,
    hourCycle: 'h12',
  }).format(new Date(timestamp))
}

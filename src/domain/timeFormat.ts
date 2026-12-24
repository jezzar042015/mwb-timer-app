export function formatMeetingTime(
  timestamp: number,
  timezone: string,
  includeSeconds = false,
  includeDayPeriod = true,
): string {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    second: includeSeconds ? '2-digit' : undefined,
    hourCycle: 'h12',
  })
  const date = new Date(timestamp)
  return includeDayPeriod
    ? formatter.format(date)
    : formatter.formatToParts(date)
      .filter((part) => part.type !== 'dayPeriod')
      .map((part) => part.value)
      .join('')
      .trim()
}

export function formatMeetingDuration(minutes: number): string {
  const totalSeconds = Math.round(minutes * 60)
  const wholeMinutes = Math.floor(totalSeconds / 60)
  const remainingSeconds = totalSeconds % 60

  if (wholeMinutes === 0) {
    return `${remainingSeconds} sec`
  }
  if (remainingSeconds === 0) {
    return `${wholeMinutes} min`
  }
  return `${wholeMinutes} min ${remainingSeconds} sec`
}

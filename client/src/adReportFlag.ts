/** `?adReport=1` shows this tab's in-memory ad exposure report (nothing is sent anywhere). */
export function adReportRequested() {
  return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('adReport') === '1'
}

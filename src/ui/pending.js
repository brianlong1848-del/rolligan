// The code someone scanned on Android before they had the app. Chrome and the
// installed app share this site's storage, so after the install the app can
// open straight onto their game. Good for two hours.
export const PENDING_KEY = 'rolligan:pendingCode'

export function pendingJoinCode() {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null')
    return p && /^[A-Z]{4}$/.test(p.code) && Date.now() - p.at < 2 * 3600_000 ? p.code : ''
  } catch { return '' }
}

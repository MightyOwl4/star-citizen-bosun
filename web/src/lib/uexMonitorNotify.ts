/**
 * The UEX monitor's browser notification (072): the browser's own
 * Notification, raised by the open page. No service worker and no
 * push subscription — a notification with the site closed would need
 * the browser maker's push service to carry it, and Bosun's promise
 * is that one outside service hears from the browser (COMMITMENT §3.1).
 * With the tab closed, the desktop app is the notifier.
 *
 * The switch is this browser's, not the account's: permission is
 * given per browser, so it is kept in localStorage.
 */
const KEY = 'bosun.uexMonitor.browserNotify';

export type BrowserNotify = 'unsupported' | 'denied' | 'on' | 'off';

const supported = (): boolean => typeof window !== 'undefined' && 'Notification' in window;

export function browserNotifyState(): BrowserNotify {
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.permission === 'granted' && localStorage.getItem(KEY) === '1' ? 'on' : 'off';
}

/** on: asks the browser's permission when it was never asked — only
 * ever from the player's click on the tab's button */
export async function setBrowserNotify(on: boolean): Promise<BrowserNotify> {
  if (!supported()) return 'unsupported';
  if (!on) {
    localStorage.removeItem(KEY);
    return browserNotifyState();
  }
  const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (permission === 'granted') localStorage.setItem(KEY, '1');
  return browserNotifyState();
}

/** one notification; a later one replaces it instead of stacking */
export function raiseBrowserNotice(title: string, body: string, onClick: () => void): void {
  if (browserNotifyState() !== 'on') return;
  try {
    const n = new Notification(title, { body, tag: 'bosun-uex-monitor' });
    n.onclick = () => {
      window.focus();
      onClick();
      n.close();
    };
  } catch {
    // some browsers allow notifications only from a service worker: the notice in the page still shows
  }
}

export const CUBBY_VERSION = __CUBBY_VERSION__;

/**
 * A hint when Decaid has installed a different Cubby than the one running, or
 * null. The webview keeps running the old bundle until Cubby is reopened.
 */
export function installedVersionNote(running: string, installed: string | undefined): string | null {
  if (!installed || installed === running) return null;
  return `Decaid has installed ${installed}. Reopen Cubby to load it.`;
}

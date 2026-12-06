// Stand-in for @devvit/web/client when the game runs outside Reddit (local preview only).
export const context = { userId: 't2_local', username: 'local_thief', subredditName: 'CheesePanic', postId: 't3_local' } as const;
export function requestExpandedMode(_e: MouseEvent, entry: string) {
  location.href = `/dev/${entry === 'game' ? 'game' : 'splash'}.html${location.search}`;
}
export function navigateTo(url: string) {
  window.open(url, '_blank');
}
export function showToast(t: string | { text: string }) {
  const msg = typeof t === 'string' ? t : t.text;
  const el = document.createElement('div');
  el.textContent = msg;
  el.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#222;color:#fff;padding:10px 16px;border-radius:10px;font:600 14px sans-serif;z-index:99';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}
export function showLoginPrompt() {
  showToast('(login prompt)');
}
export function getWebViewMode() {
  return 'expanded';
}
export function exitExpandedMode() {}

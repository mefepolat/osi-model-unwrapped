// A random id for this browser, so the server can keep its messages apart from
// everyone else's. It says nothing about who you are.

const KEY = 'osi-visitor-id';
let current = null;

export function visitorId() {
  if (current) return current;
  try {
    current = localStorage.getItem(KEY);
  } catch {
    // Storage can be blocked. The id then lasts until the page is reloaded.
  }
  if (!current) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    current = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    try {
      localStorage.setItem(KEY, current);
    } catch {
      // Same as above.
    }
  }
  return current;
}

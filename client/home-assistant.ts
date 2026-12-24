// Home Assistant shows the app in a frame. By default it pads that frame by the
// screen's safe areas and paints the padding in its own colour, which leaves a
// band at the bottom of an iPhone. An app that asks to handle the safe area
// itself gets the frame full-bleed, with the inset values sent by message.

const SUBSCRIBE = 'home-assistant/subscribe-properties';
const PROPERTIES = 'home-assistant/properties';

// A CSS length as Home Assistant sends it, such as "34px" or "0px".
const cssLength = /^\d+(\.\d+)?px$/;

function bottomInset(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) {
    return null;
  }
  const message = data as { type?: unknown; safeAreaInsets?: unknown };
  if (message.type !== PROPERTIES) {
    return null;
  }
  const insets = message.safeAreaInsets;
  if (typeof insets !== 'object' || insets === null) {
    return null;
  }
  const bottom = (insets as { bottom?: unknown }).bottom;
  return typeof bottom === 'string' && cssLength.test(bottom) ? bottom : null;
}

export function isEmbedded(): boolean {
  return window.self !== window.top;
}

export function handleHomeAssistantSafeArea(): void {
  const parent = window.parent;
  window.addEventListener('message', (event) => {
    if (event.source !== parent) {
      return;
    }
    const bottom = bottomInset(event.data);
    if (bottom !== null) {
      document.documentElement.style.setProperty('--inset-bottom', bottom);
    }
  });
  parent.postMessage({ type: SUBSCRIBE, handleSafeArea: true }, '*');
}

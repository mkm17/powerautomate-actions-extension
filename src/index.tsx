import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { Mode } from './models';
import { initializeIcons } from '@fluentui/react';

initializeIcons();

// The popup is sized by its content (600px wide); the side panel and a tab have a size of their own, which the
// layout should fill instead.
const isPopup = !!chrome.extension?.getViews?.({ type: 'popup' })?.includes(window);
if (!isPopup) {
  document.documentElement.classList.add('is-panel');
}

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);
root.render(
  <React.StrictMode>
    <App isRecording={false}
      isPowerAutomatePage={false}
      isRecordingPage={false}
      hasActionsOnPageToCopy={false}
      actions={[]}
      myClipboardActions={[]}
      currentMode={Mode.Requests}
      myCopiedActionsV3={[]}
      favoriteActions={[]} />
  </React.StrictMode>
);

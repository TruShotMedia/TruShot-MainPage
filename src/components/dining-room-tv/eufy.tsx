import { useEffect, useRef } from "react";
import { eufyScreenHtml } from "./eufy-screen-html";
import styles from "./eufy.module.css";

export function EufyScreen({ onFullscreen }: { onFullscreen: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    function handleMessage(event: MessageEvent<unknown>) {
      // The isolated frame has an opaque origin. Only its fullscreen request is accepted.
      if (event.source === frame.current?.contentWindow && event.origin === "null"
        && event.data === "eufy-toggle-fullscreen") onFullscreen();
    }
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [onFullscreen]);

  return <iframe ref={frame} className={styles.frame} title="Eufy night dashboard"
    sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={eufyScreenHtml} />;
}

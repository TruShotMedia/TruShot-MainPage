import { memo, type ReactNode } from "react";
import { Activity, Camera, Clock3, DoorClosed, House, LockKeyhole, Maximize, Moon, Shield, Sunrise, TreePine, Warehouse } from "lucide-react";
import styles from "./vigil.module.css";
import { TV_TIME_ZONE } from "./overnight";

const timeFormat = new Intl.DateTimeFormat("en-AU", { timeZone: TV_TIME_ZONE, hour: "numeric", minute: "2-digit", hour12: true });
const dateFormat = new Intl.DateTimeFormat("en-AU", { timeZone: TV_TIME_ZONE, weekday: "long", day: "numeric", month: "long" });
const zones = [
  { name: "Front door", detail: "Entry", Icon: DoorClosed },
  { name: "Driveway", detail: "Exterior", Icon: Warehouse },
  { name: "Backyard", detail: "Exterior", Icon: TreePine },
  { name: "Living room", detail: "Interior", Icon: House },
  { name: "Side gate", detail: "Perimeter", Icon: DoorClosed },
  { name: "Hallway", detail: "Interior", Icon: House },
] as const;

const pictures = [
  { name: "Front door", path: "M0 78V25L38 8l54 12v58Zm15 0V41h28v37M58 78V32h19v46M1 26l90-7M92 78l27-15 41 6", light: "M18 38h23v4H18z" },
  { name: "Driveway", path: "M0 58l160-17M0 75l60-27 40-12 60-1M33 73l34-23 67-10 26 3M17 48V20h39v25M29 20v-7l36 4v24M117 39l12-16 24 8 7 11", light: "M73 49l30-8 21 1-29 7z" },
  { name: "Backyard", path: "M0 61h160M0 46h160M8 46v15M26 46v15M47 46v15M66 46v15M84 46v15M104 46v15M124 46v15M145 46v15M103 46V12m-16 24 16-24 17 24M24 46V15M6 34l18-20 16 20", light: "M0 62h160v2H0z" },
  { name: "Living room", path: "M0 11l46 15h74l40-8M0 85l43-19h74l43 15M46 26v40m74-40v40M52 63v-9h48l8 9M59 54V43h35v11M13 54v18m0-23 8 4H7zM126 53h24v11h-24z", light: "M61 30h28v8H61z" },
] as const;

function Panel({ title, detail, icon, children }: { title: string; detail: string; icon: ReactNode; children: ReactNode }) {
  return <section className={styles.panel}>
    <header className={styles.panelHeading}><h2>{icon}{title}</h2><span>{detail}</span></header>
    {children}
  </section>;
}

const PreviewCameras = memo(function PreviewCameras() {
  return <Panel title="Cameras" detail="Illustrated views" icon={<Camera aria-hidden="true" />}>
    <div className={styles.cameras}>{pictures.map(({ name, path, light }) => (
      <figure key={name}>
        <svg viewBox="0 0 160 86" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path d={path} fill="#212f3a" stroke="#65768a" strokeWidth="1" />
          <path d={light} fill="#9ab4bd" opacity=".45" />
        </svg>
        <figcaption>{name}</figcaption>
      </figure>
    ))}</div>
  </Panel>;
});

const Radar = memo(function Radar() {
  return <div className={styles.radar} aria-hidden="true">
    <div className={styles.aura} />
    <svg viewBox="0 0 256 256" className={styles.dial}>
      <circle cx="128" cy="128" r="123" fill="none" stroke="#73c9ee" opacity=".64" strokeWidth="3" strokeDasharray="1 5.4" />
      <circle cx="128" cy="128" r="114" fill="none" stroke="#82d5f7" opacity=".45" strokeDasharray="33 5 7 5 74 9" />
      <circle cx="128" cy="128" r="103" fill="none" stroke="#3e6275" opacity=".66" strokeWidth=".6" />
      <circle cx="128" cy="128" r="81" fill="none" stroke="#3e6275" opacity=".8" strokeWidth=".65" />
      <path d="M9 128h238M128 9v238" fill="none" stroke="#5988a1" strokeDasharray="2 6" opacity=".28" />
      <g fill="#9adeff">
        <circle cx="151" cy="27" r="2.7" /><circle cx="215" cy="85" r="2.4" />
        <circle cx="217" cy="165" r="2.2" /><circle cx="162" cy="218" r="2.5" />
        <circle cx="82" cy="216" r="2" /><circle cx="30" cy="158" r="2.5" />
        <circle cx="48" cy="76" r="2.2" /><circle cx="94" cy="35" r="2" />
      </g>
    </svg>
    <div className={styles.sweep} />
    <div className={styles.core}><LockKeyhole aria-hidden="true" /></div>
  </div>;
});

export function VigilScreen({ now, sunrise, onLock, onFullscreen }: { now: Date; sunrise: Date; onLock: () => void; onFullscreen: () => void }) {
  const clockParts = timeFormat.formatToParts(now);
  const suffix = clockParts.find(part => part.type === "dayPeriod")?.value;
  const clock = clockParts.filter(part => part.type !== "dayPeriod").map(part => part.value).join("").trim();
  const sunriseText = timeFormat.format(sunrise);
  return <div className={styles.screen}>
    <header className={styles.mast}>
      <div className={styles.mark}><Shield aria-hidden="true" /><strong>Eufy</strong><span>Night display</span></div>
      <div className={styles.actions}>
        <span className={styles.simulation}><i /> Simulation</span>
        <button type="button" title="Toggle full screen" aria-label="Toggle full screen" onClick={onFullscreen}><Maximize aria-hidden="true" /></button>
        <button type="button" title="Lock display" aria-label="Lock display" onClick={onLock}><LockKeyhole aria-hidden="true" /></button>
      </div>
    </header>
    <div className={styles.layout}>
      <div className={styles.side}>
        <Panel title="Zones" detail="Example layout" icon={<Shield aria-hidden="true" />}>
          <ul className={styles.zones}>{zones.map(({ name, detail, Icon }) => <li key={name}>
            <span className={styles.zoneIcon}><Icon aria-hidden="true" /></span>
            <span><strong>{name}</strong><small>{detail}</small></span><i aria-hidden="true" />
          </li>)}</ul>
        </Panel>
        <Panel title="System" detail="Display settings" icon={<Activity aria-hidden="true" />}>
          <dl className={styles.system}>
            <div><dt>Mode <Moon aria-hidden="true" /></dt><dd>Overnight</dd></div>
            <div><dt>Location <House aria-hidden="true" /></dt><dd>Brisbane</dd></div>
            <div><dt>Starts <Clock3 aria-hidden="true" /></dt><dd>10:00 pm</dd></div>
            <div><dt>Sunrise <Sunrise aria-hidden="true" /></dt><dd>{sunriseText}</dd></div>
          </dl>
        </Panel>
      </div>
      <section className={styles.centre} aria-label="Eufy overnight display">
        <div className={styles.clock}>
          <p>{dateFormat.format(now)}</p>
          <time dateTime={now.toISOString()}>{clock}<small>{suffix}</small></time>
        </div>
        <Radar />
        <div className={styles.status}>
          <span className={styles.badge}><i /> Night mode active</span>
          <h1>Overnight display</h1>
          <p>Normal slides resume at <strong>{sunriseText}</strong></p>
        </div>
      </section>
      <div className={styles.side}>
        <PreviewCameras />
        <Panel title="Activity" detail="Night schedule" icon={<Activity aria-hidden="true" />}>
          <svg className={styles.trace} viewBox="0 0 320 62" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 18h320M0 38h320M0 58h320" stroke="#304453" strokeWidth=".65" fill="none" />
            <path d="M0 49c18 0 21-8 37-8s26 5 43 5 19-9 34-9 16 5 28 5 22-12 35-12 22 9 36 9 24-17 37-17 19 4 33 4 26-13 37-13v49H0Z" fill="#76cdf2" opacity=".09" />
            <path d="M0 49c18 0 21-8 37-8s26 5 43 5 19-9 34-9 16 5 28 5 22-12 35-12 22 9 36 9 24-17 37-17 19 4 33 4 26-13 37-13" stroke="#76cdf2" strokeWidth="1.5" fill="none" />
          </svg>
          <ol className={styles.schedule}>
            <li><Clock3 aria-hidden="true" /><span>Night display starts</span><strong>10:00 pm</strong></li>
            <li><Sunrise aria-hidden="true" /><span>Slides resume</span><strong>{sunriseText}</strong></li>
          </ol>
        </Panel>
      </div>
    </div>
    <footer className={styles.footer}><span>Dining Room TV</span><span>Display only · No alarm or cameras connected</span><span>Brisbane time</span></footer>
  </div>;
}

import { useState } from "react";
import { t } from "./i18n.js";

const APP_STORE_URL = "https://apps.apple.com/us/app/rolligan/id6774974562";
// Google Play — live 2026-11-07 (FEAT-ROL-022). The referrer shows up in Play Console → Acquisition.
const PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=com.clarendonlabs.rolligan&referrer=" +
  encodeURIComponent("utm_source=rolligan.com&utm_medium=badge&utm_campaign=website");

function PlayBadge({ className = "" }) {
  return (
    <a
      className={`app-badge ${className}`}
      href={PLAY_STORE_URL}
      target="_blank"
      rel="noreferrer"
      aria-label={t("Get Rolligan on Google Play")}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="app-badge-logo">
        <path fill="#00d7fe" d="M3.6 2.3 13.4 12 3.6 21.7c-.4-.2-.6-.7-.6-1.2V3.5c0-.5.2-1 .6-1.2z" />
        <path fill="#ffce00" d="m16.6 15.2-3.2-3.2 3.2-3.2 3.9 2.2c1.1.6 1.1 1.4 0 2z" />
        <path fill="#ff3a44" d="M13.4 12 3.6 21.7c.4.3 1 .3 1.6 0l11.4-6.5z" />
        <path fill="#00f076" d="M13.4 12 16.6 8.8 5.2 2.3c-.6-.3-1.2-.3-1.6 0z" />
      </svg>
      <span className="app-badge-text">
        <small>{t("Get it on")}</small>
        <strong>Google Play</strong>
      </span>
    </a>
  );
}

function StoreBadges({ className = "" }) {
  return (
    <div className={`store-badges ${className}`}>
      <AppStoreBadge />
      <PlayBadge />
    </div>
  );
}

function AppStoreBadge({ className = "" }) {
  return (
    <a
      className={`app-badge ${className}`}
      href={APP_STORE_URL}
      target="_blank"
      rel="noreferrer"
      aria-label={t("Download Rolligan on the App Store")}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="app-badge-logo">
        <path
          fill="currentColor"
          d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.45 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"
        />
      </svg>
      <span className="app-badge-text">
        <small>{t("Download on the")}</small>
        <strong>App Store</strong>
      </span>
    </a>
  );
}

function HeroDice() {
  return (
    <img
      className="dice-art"
      src="/hero-dice.png"
      alt={t("Three Rolligan dice mid-roll")}
      width="724"
      height="369"
      fetchPriority="high"
    />
  );
}

function PipMark() {
  return (
    <svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="32" height="32" rx="6" fill="#1A1A20" stroke="rgba(248,247,244,0.15)" />
      <circle cx="11" cy="16" r="5.5" fill="#FF6B35" />
      <circle cx="22" cy="10" r="3.2" fill="#4ECDC4" />
      <circle cx="22" cy="22" r="3.2" fill="#4ECDC4" />
    </svg>
  );
}

function Nav() {
  return (
    <nav className="nav" aria-label={t("Primary")}>
      <div className="nav-inner">
        <a href="#top" className="nav-logo" aria-label={t("Rolligan home")}>
          <span className="nav-dot" aria-hidden="true" />
          Rolligan
        </a>
        <div className="nav-links">
          <a href="#see">{t("See it")}</a>
          <a href="#duo">iPhone Duo</a>
          <a href="#android">Android</a>
          <a href="#how">{t("How it works")}</a>
          <a href="#ios" className="pill-cta pill-cta-sm">{t("Get the app")}</a>
        </div>
      </div>
    </nav>
  );
}

function Hero() {
  return (
    <section className="hero" id="top" aria-labelledby="hero-h">
      <div className="hero-grid">
        <div className="hero-text">
          <p className="tracker">{t("Push your luck · Dice party game")}</p>
          <h1 id="hero-h" className="wordmark">Rolligan</h1>
          <p className="hook">{t("The dice game where we can hang out, laugh, and not have to strategize while playing.")}</p>
          <p className="hero-sub">{t("For 2+ players. First 3 games free, then $2.99 once.")}</p>
          <div className="cta-row">
            <StoreBadges />
            <a href="#see" className="pill-cta pill-glass">{t("See it in action ↓")}</a>
          </div>
          <p className="hero-chips">
            <span className="chip">iPhone</span>
            <span className="chip">iPhone Duo</span>
            <a className="chip chip--link" href="#android">{t("Android: host or join")}</a>
          </p>
        </div>
        <div className="hero-visual">
          <div className="hero-glow" aria-hidden="true" />
          <HeroDice />
        </div>
      </div>
    </section>
  );
}

const SCREENS = [
  { key: "board", label: t("The pot"), alt: t("Rolligan game board: the pot at 348 with players banking") },
  { key: "winner", label: t("The winner"), alt: t("Rolligan winner screen with final scores") },
  { key: "setup", label: t("Game setup"), alt: t("Rolligan setup screen: add players and choose real or virtual dice") },
  { key: "home", label: t("Home"), alt: t("Rolligan home screen") },
];

// Device frames (FEAT-CLA-028): drawn in CSS — iPhone (titanium, side buttons; the
// screenshots carry their own Dynamic Island) and Android (flat graphite, right-side
// buttons; the Android shots carry a status bar + punch-hole camera baked in).
const SHOT_H = { iphone: 1434, android: 1455 };

function PhoneFrame({ src, alt, className = "", eager = false, device = "iphone", w = 660, h = SHOT_H[device] }) {
  return (
    <figure className={`phone phone--${device} ${className}`}>
      <div className="phone-body">
        <span className="phone-btns" aria-hidden="true" />
        <img
          src={src}
          alt={alt}
          width={w}
          height={h}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
        />
        <span className="glass-sheen" aria-hidden="true" />
      </div>
    </figure>
  );
}

const DEVICES = [
  { key: "iphone", label: "iPhone" },
  { key: "android", label: "Android" },
];

function PhoneRow() {
  const [device, setDevice] = useState("iphone");
  const name = device === "android" ? "Android" : "iPhone";
  return (
    <>
      <div className="seg seg--devices" role="tablist" aria-label={t("Show Rolligan on")}>
        {DEVICES.map((d) => (
          <button
            key={d.key}
            role="tab"
            aria-selected={d.key === device}
            className={`seg-btn ${d.key === device ? "is-on" : ""}`}
            onClick={() => setDevice(d.key)}
            type="button"
          >
            {d.label}
          </button>
        ))}
      </div>
      <div className="phone-row">
        {SCREENS.map((s, i) => (
          <PhoneFrame
            key={`${device}-${s.key}`}
            device={device}
            src={`/shots/${device}-${s.key}.jpg`}
            alt={t("{0} on {1}", s.alt, name)}
            className={`phone--${i + 1}`}
          />
        ))}
      </div>
    </>
  );
}

function Showcase() {
  return (
    <section className="section" id="see" aria-labelledby="see-h">
      <div className="page">
        <p className="tracker">{t("02 — See it")}</p>
        <h2 id="see-h">{t("Built for the table.")}</h2>
        <p className="lede">
          {t("Big dice, big buttons, one shared pot. Everyone plays on their own phone, so the only thing on the table is the drama.")}
        </p>
      </div>
      <PhoneRow />
      <p className="fine page">{t("Player faces shown are fictional demo avatars.")}</p>
    </section>
  );
}

function DuoSection() {
  const [i, setI] = useState(0);
  const cur = SCREENS[i];
  return (
    <section className="section duo" id="duo" aria-labelledby="duo-h">
      <div className="page">
        <p className="tracker">{t("03 — iPhone Duo")}</p>
        <h2 id="duo-h">{t("Open it up. Rolligan fills the whole screen.")}</h2>
        <p className="lede">
          {t("Rolligan is built for iPhone Duo. Unfold it and the game spreads across the inner display: the scoreboard on one side, the big roll button on the other, and a hinge roll to throw the dice. Fold it shut and it plays like a regular iPhone.")}
        </p>

        <div className="duo-stage">
          <div className="duo-device" role="img" aria-label={t("iPhone Duo unfolded, showing Rolligan: {0}", cur.label)}>
            <div className="duo-bezel">
              {SCREENS.map((s, n) => (
                <img
                  key={s.key}
                  className={`duo-img ${n === i ? "is-on" : ""}`}
                  src={`/shots/duo-${s.key}.jpg`}
                  alt=""
                  width="1600"
                  height="1126"
                  loading={n === 0 ? "eager" : "lazy"}
                  decoding="async"
                />
              ))}
              <span className="duo-crease" aria-hidden="true" />
              <span className="duo-btns" aria-hidden="true" />
              <span className="glass-sheen" aria-hidden="true" />
            </div>
          </div>

          <div className="seg" role="tablist" aria-label={t("Rolligan screens on iPhone Duo")}>
            {SCREENS.map((s, n) => (
              <button
                key={s.key}
                role="tab"
                aria-selected={n === i}
                className={`seg-btn ${n === i ? "is-on" : ""}`}
                onClick={() => setI(n)}
                type="button"
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
        <p className="fine">{t("Real screens from the app on the iPhone Duo simulator. Player faces are fictional demo avatars.")}</p>
      </div>
    </section>
  );
}

function AndroidSection() {
  const ways = [
    { n: "A", title: t("Scan the QR code"), body: t("The host's phone shows a QR code. Point your camera at it and tap the link. The game opens right in your browser.") },
    { n: "B", title: t("Tap the invite link"), body: t("The host can text you an invite from the app. Tap it and you land in their game.") },
    { n: "C", title: t("Type the room code"), body: t("Go to rolligan.com/join, enter the four-letter code and your name, and you're in.") },
  ];
  return (
    <section className="section" id="android" aria-labelledby="android-h">
      <div className="page">
        <p className="tracker">{t("04 — Android")}</p>
        <div className="android-grid">
          <div>
            <h2 id="android-h">{t("On Android? Get it on Google Play.")}</h2>
            <p className="lede">
              {t("Rolligan is on Google Play. Host from your Android phone, with your first 3 games free and $2.99 once to unlock the rest. Friends without the app still join from their own phone's browser: free, no account, no download.")}
            </p>
            <p className="fine">{t("Joining a game without the app:")}</p>
            <ol className="ways">
              {ways.map((w) => (
                <li key={w.n} className="glass-card way">
                  <span className="way-n">{w.n}</span>
                  <span className="way-body">
                    <strong>{w.title}</strong>
                    <span>{w.body}</span>
                  </span>
                </li>
              ))}
            </ol>
            <div className="cta-row">
              <PlayBadge />
              <a href="/join" className="pill-cta">{t("Join a game now")}</a>
            </div>
            <p className="fine">
              {t("Host from iPhone or Android. Anyone can join from any phone's browser, and joining is always free.")}
            </p>
          </div>
          <div className="android-visual">
            <PhoneFrame
              device="android"
              src="/shots/android-home.jpg"
              alt={t("Rolligan home screen on an Android phone: host a game or join one")}
              className="android-phone android-phone--back"
            />
            <PhoneFrame
              device="android"
              src="/shots/android-board.jpg"
              alt={t("Rolligan game board on an Android phone: the pot at 160 with players banking")}
              className="android-phone android-phone--front"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function WhyPlay() {
  return (
    <section className="section" aria-labelledby="why-h">
      <div className="page">
        <p className="tracker">{t("01 — Why play")}</p>
        <div className="glass-card why-card">
          <h2 id="why-h">{t("A game for the table, not the spreadsheet.")}</h2>
          <p>
            {t("Rolligan is the dice game where you can hang out, laugh, and not have to strategize while playing. Bring it out when the conversation's loose and nobody wants to think — roll the dice, build the pot, and bank your points before someone rolls a 7. That's the whole game.")}
          </p>
          <p>
            {t("It doesn't punish you for being half-checked-out. The tension comes free — every roll, you're either pushing your luck or banking it, and either choice gets a reaction at the table.")}
          </p>
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  const steps = [
    { n: "01", title: t("Roll"), body: t("Players take turns rolling two dice, and every roll adds to one shared pot. In the first three rolls a 7 is worth 70.") },
    { n: "02", title: t("Bank"), body: t("Anyone can bank at any time to lock in the pot. Once you bank, you're safe for the rest of the round.") },
    { n: "03", title: t("Bust"), body: t("After three rolls, doubles double the pot, but a 7 wipes it out for everyone who hasn't banked.") },
  ];
  return (
    <section className="section" id="how" aria-labelledby="how-h">
      <div className="page">
        <p className="tracker">{t("05 — How it works")}</p>
        <h2 id="how-h">{t("Three moves. That's the whole game.")}</h2>
        <ol className="steps-grid">
          {steps.map((s) => (
            <li key={s.n} className="glass-card step-card">
              <span className="step-n">{s.n}</span>
              <strong>{s.title}</strong>
              <span className="step-body">{s.body}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function GetTheApp() {
  return (
    <section className="section" id="ios" aria-labelledby="ios-h">
      <div className="page">
        <p className="tracker">{t("06 — Get the app")}</p>
        <div className="glass-card ios-card">
          <div className="ios-copy">
            <span className="ios-pill">
              <span className="ios-pill-dot" aria-hidden="true" />
              {t("Now on iPhone + Android")}
            </span>
            <h2 id="ios-h">{t("Try 3 games free.")}</h2>
            <p className="ios-lede">
              {t("Download Rolligan, gather two or more friends, and you're playing in under a minute. Everyone joins from their own phone — no account needed.")}
            </p>
            <p className="ios-lede">
              {t("Your first 3 games are free. After that, one $2.99 unlock keeps you playing forever: unlimited games, hosting rooms and every house rule. No subscription. Friends always join free, in the app or right here on the web.")}
            </p>
            <div className="cta-row">
              <StoreBadges />
              <a href="/join" className="pill-cta pill-glass">{t("Joining a friend? Enter a code")}</a>
            </div>
          </div>
          <div className="ios-phones" aria-hidden="false">
            <PhoneFrame src="/shots/iphone-home.jpg" alt={t("Rolligan home screen on iPhone")} className="ios-phone ios-phone--back" />
            <PhoneFrame src="/shots/iphone-board.jpg" alt={t("Rolligan game board on iPhone")} className="ios-phone ios-phone--front" />
          </div>
        </div>
      </div>
    </section>
  );
}

function About() {
  return (
    <section className="section" id="about" aria-labelledby="about-h">
      <div className="page">
        <p className="tracker">{t("07 — Who builds it")}</p>
        <h2 id="about-h">{t("An independent studio in Chicago.")}</h2>
        <p>
          {t("Rolligan is made by")}{" "}
          <a href="https://clarendon.dev" target="_blank" rel="noreferrer">Clarendon Labs</a>{" "}{t("— an independent app studio building games, home tools, and everyday utilities. One well-made app at a time.")}
        </p>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer>
      <div className="page footer-inner">
        <span className="footer-mark">
          <PipMark />
          © 2026 Clarendon Labs LLC
        </span>
        <span className="footer-links">
          <a href="/privacy.html">{t("Privacy Policy")}</a>
          <span aria-hidden="true">·</span>
          <a href="mailto:support@clarendon.dev">{t("Support")}</a>
          <span aria-hidden="true">·</span>
          rolligan.com
        </span>
      </div>
    </footer>
  );
}

export default function App() {
  return (
    <>
      <div className="ambient" aria-hidden="true">
        <span className="orb orb--a" />
        <span className="orb orb--b" />
        <span className="orb orb--c" />
      </div>
      <Nav />
      <Hero />
      <WhyPlay />
      <Showcase />
      <DuoSection />
      <AndroidSection />
      <HowItWorks />
      <GetTheApp />
      <About />
      <Footer />
    </>
  );
}

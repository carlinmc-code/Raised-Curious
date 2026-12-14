/* Basic consent mode: no Google library or requests until an adult opts in.
   This file is shared verbatim with Campfire. No game or input events. */
(() => {
  'use strict';
  if (window.rcAnalyticsChoices) return;
  const ID = 'G-2TDGR1R3VF', KEY = 'rc-analytics-consent-v1';
  const AGE = 180 * 86400000;
  const path = location.pathname.replace(/index\.html$/, '').replace(/\/?$/, '/');
  const titles = {
    '/': 'RaisedCurious — family science and play', '/about/': 'About RaisedCurious',
    '/experiments/': 'The Lab', '/outside/': 'Outside', '/printables/': 'Printables',
    '/weekend/': 'Weekend', '/privacy/': 'Privacy and measurement'
  };
  const host = location.hostname;
  const production = location.protocol === 'https:' &&
    (host === 'raisedcurious.com' || host === 'campfire.raisedcurious.com');
  const campfire = host === 'campfire.raisedcurious.com';
  const eligible = campfire ? path === '/' : Object.hasOwn(titles, path);
  const disabled = 'ga-disable-' + ID;
  window[disabled] = true;
  // Clear old automatic-GA cookies as well as our own after a refusal/expiry.
  function clearCookies() {
    for (const part of document.cookie.split(';')) {
      const name = part.trim().split('=')[0];
      if (!/^_ga(?:_[A-Za-z0-9_]+)?$/.test(name)) continue;
      for (const domain of ['', host, '.' + host, 'raisedcurious.com', '.raisedcurious.com']) {
        document.cookie = name + '=; Max-Age=0; Path=/; SameSite=Lax; Secure' + (domain ? '; Domain=' + domain : '');
      }
    }
  }
  if (!eligible) { clearCookies(); return; }
  let choice = null, loaded = false, panel;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && saved.version === 1 && ['granted', 'denied'].includes(saved.value) &&
      Number.isFinite(saved.at) && saved.at <= Date.now() && Date.now() - saved.at < AGE) choice = saved.value;
  } catch (_) { /* Storage may be disabled; default to no Google requests. */ }
  function save(value) {
    choice = value;
    try { localStorage.setItem(KEY, JSON.stringify({ version: 1, value, at: Date.now() })); } catch (_) {}
  }
  function enable() {
    if (!production || choice !== 'granted' || loaded) return;
    loaded = true; window[disabled] = false;
    window.dataLayer = window.dataLayer || [];
    const tag = function () { window.dataLayer.push(arguments); };
    window.gtag = tag;
    tag('consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    tag('consent', 'update', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    tag('js', new Date());
    const fields = {
      send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false,
      cookie_domain: 'none', cookie_expires: 180 * 86400, cookie_update: false,
      cookie_flags: 'SameSite=Lax;Secure', page_location: location.origin + path,
      page_title: campfire ? 'Campfire — family conversation cards' : titles[path], page_referrer: ''
    };
    tag('config', ID, fields);
    tag('event', 'page_view', { send_to: ID, page_location: fields.page_location, page_title: fields.page_title, page_referrer: '' });
    const script = document.createElement('script');
    script.async = true; script.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
    script.referrerPolicy = 'no-referrer'; document.head.appendChild(script);
  }
  function choose(value) {
    const wasLoaded = loaded;
    save(value);
    if (value === 'granted') enable();
    else { window[disabled] = true; clearCookies(); }
    panel.hidden = true;
    if (wasLoaded && value === 'denied') location.reload();
  }
  function mount() {
    const hostElement = document.createElement('div');
    hostElement.id = 'rc-analytics-choices';
    const shadow = hostElement.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>
      :host{font:15px/1.45 Lato,Arial,sans-serif;color:#1C1A16}*{box-sizing:border-box}
      [hidden]{display:none!important}.choices{position:fixed;z-index:10000;left:12px;right:12px;bottom:12px;max-width:640px;margin:auto;padding:16px;background:#FAF7F0;border:2px solid #2D5A3D;border-radius:12px;box-shadow:0 4px 24px #1C1A1626}
      h2{font:bold 20px Georgia,serif;margin:0 0 6px}p{margin:0 0 12px}.buttons{display:flex;gap:12px;flex-wrap:wrap}button{font:inherit;cursor:pointer;min-height:44px;padding:8px 14px;border:2px solid #2D5A3D;border-radius:8px;background:#FAF7F0;color:#2D5A3D;flex:1}
      button:focus-visible,a:focus-visible{outline:3px solid #C9922A;outline-offset:3px}a{color:#2D5A3D}.open{display:block;margin:16px auto;background:transparent;max-width:340px;min-height:44px;border:0;text-decoration:underline}
    </style><section class="choices" role="region" aria-label="Optional analytics" hidden>
      <h2>Optional analytics for adults</h2><p>May we send page-visit measurements to Google Analytics? Only choose allow if you are an adult. We do not send searches, form entries or game moves. <a href="https://raisedcurious.com/privacy/">Privacy notice</a></p>
      <div class="buttons"><button type="button" data-choice="denied">No thanks</button><button type="button" data-choice="granted">I'm an adult — allow</button></div>
      </section><button type="button" class="open">Privacy &amp; analytics choices</button>`;
    panel = shadow.querySelector('.choices');
    shadow.querySelectorAll('[data-choice]').forEach(b => b.addEventListener('click', () => choose(b.dataset.choice)));
    shadow.querySelector('.open').addEventListener('click', () => { panel.hidden = false; shadow.querySelector('[data-choice]').focus(); });
    document.body.appendChild(hostElement);
    window.rcAnalyticsChoices = () => { panel.hidden = false; shadow.querySelector('[data-choice]').focus(); };
    panel.hidden = choice !== null;
    if (choice === 'granted') enable(); else clearCookies();
    // A choice made in another tab takes effect here too.
    window.addEventListener('storage', e => { if (e.key === KEY) { window[disabled] = true; location.reload(); } });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();
})();

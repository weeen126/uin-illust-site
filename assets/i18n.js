(function () {
  const STORAGE_KEY = 'uin_lang';

  const TAG_MAP = {
    'すべて': 'All',
    'オリジナル': 'Original',
    'ユズハ': 'Yuzuha',
    'アキナ': 'Akina',
    '宵花鏡': 'Yoihana Kagami',
    '鈴音': 'Suzune',
    '和風': 'Japanese',
    'メイド': 'Maid',
    '冬': 'Winter',
    'クリスマス': 'Christmas',
    '日常': 'Daily Life',
    '制服': 'Uniform',
    '衣装': 'Outfits',
    '体操服': 'Gym Wear',
    '年賀状': 'New Year',
    'ファンタジー': 'Fantasy',
    '夜空': 'Night Sky',
    'くノ一': 'Kunoichi',
    '忍者': 'Ninja',
    '黒髪': 'Black Hair',
    '日本刀': 'Katana',
    'マフラー': 'Scarf',
    '茶々': 'Chacha',
    '狸耳': 'Tanuki Ears',
    '紅葉': 'Autumn Leaves',
    '猫耳': 'Cat Ears',
    '椿': 'Camellia',
    '満月': 'Full Moon',
    '眼鏡': 'Glasses',
    'ネモフィラ': 'Nemophila',
    '三日月': 'Crescent Moon',
    'ドット絵': 'Pixel Art',
    '巳琴': 'Mikoto',
    '白蛇': 'White Snake',
    '牡丹': 'Peony',
    '着物': 'Kimono'
  };

  const CHAR_MAP = {
    'ユズハ': 'Yuzuha',
    'アキナ': 'Akina',
    '鈴音': 'Suzune',
    '茶々': 'Chacha',
    '巳琴': 'Mikoto',
    'くノ一': 'Kunoichi',
    'ユズハ・アキナ': 'Yuzuha & Akina'
  };

  const STATIC_PAGES = {
    about: {
      title: "About｜Uin's Illustration Book",
      small: 'ABOUT',
      h1: 'About This Site',
      html: `
      <h2>Creator</h2>
      <p><strong>Uin (宇IN)</strong></p>
      <p>I create digital illustrations of original characters and seasonal scenes, primarily using ComfyUI. "Uin's Illustration Book" brings together original works separated into All Ages and Swimsuit &amp; Soft categories, accompanied by short production notes.</p>

      <h2>Original Characters</h2>
      <div class="char-cards">
        <div class="char-card">
          <h3>Yuzuha</h3>
          <p>An original character recognizable by her orange hair tied in a high side ponytail, green ribbon scrunchie, and cat ears. Often depicted in cheerful expressions and seasonal outfits.</p>
        </div>
        <div class="char-card">
          <h3>Akina</h3>
          <p>An original character with pale blue hair and glasses, featured in quiet everyday scenes, outfit variations, and atmospheric lighting studies.</p>
        </div>
      </div>

      <h2>Policy &amp; Environment</h2>
      <ul>
        <li><strong>Content</strong>: Original illustrations organized into All Ages and Swimsuit &amp; Soft sections. Exclusive series and high-resolution sets are available on Patreon.</li>
        <li><strong>Tools</strong>: ComfyUI-based workflow with composition refinement, color adjustment, and upscaling.</li>
        <li><strong>Copyright &amp; AI Training</strong>: Unauthorized reproduction, redistribution, commercial use, claiming authorship, and AI training (using images as datasets for machine learning or image-generation models) are strictly prohibited.</li>
      </ul>

      <h2>Links &amp; Social</h2>
      <ul>
        <li>X: <a href="https://x.com/S0dRiypxTRl2Kxe" target="_blank" rel="noopener">@S0dRiypxTRl2Kxe</a></li>
        <li>pixiv: <a href="https://www.pixiv.net/users/779134" target="_blank" rel="noopener">pixiv Profile</a></li>
        <li>Bluesky: <a href="https://bsky.app/profile/weeen127.bsky.social" target="_blank" rel="noopener">@weeen127.bsky.social</a></li>
        <li>Instagram: <a href="https://www.instagram.com/uin_bakueki/" target="_blank" rel="noopener">@uin_bakueki</a></li>
        <li>Threads: <a href="https://www.threads.com/@uin_bakueki" target="_blank" rel="noopener">@uin_bakueki</a></li>
        <li>DeviantArt: <a href="https://www.deviantart.com/weeen127" target="_blank" rel="noopener">weeen127</a></li>
        <li>Support (Patreon): <a href="https://www.patreon.com/cw/weeen127" target="_blank" rel="noopener">Patreon Page</a></li>
      </ul>

      <p>For feedback, inquiries, or copyright matters, please visit the <a href="contact.html">Contact page</a>.</p>`
    },
    contact: {
      title: "Contact｜Uin's Illustration Book",
      small: 'CONTACT',
      h1: 'Contact',
      html: `
      <p>For feedback, questions about the gallery, or copyright inquiries, please reach out via the contact below.</p>

      <h2>Contact via X</h2>
      <ul>
        <li>X (DM / Reply): <a href="https://x.com/S0dRiypxTRl2Kxe" target="_blank" rel="noopener">@S0dRiypxTRl2Kxe</a></li>
      </ul>

      <h2>Replies</h2>
      <p>I typically respond within a few days. Please note that I may not be able to reply to every inquiry.</p>
      <p>For details on how personal information is handled, please review the <a href="privacy.html">Privacy Policy</a>.</p>`
    },
    privacy: {
      title: "Privacy Policy｜Uin's Illustration Book",
      small: 'PRIVACY POLICY',
      h1: 'Privacy Policy &amp; Disclaimer',
      html: `
      <p>Uin's Illustration Book ("this site") recognizes the importance of visitors' personal information and handles it appropriately according to the following policy.</p>

      <h2>1. Advertising</h2>
      <p>This site may use third-party advertising services (such as Google AdSense and Ninja AdMax) and affiliate programs. These services may use cookies to display ads tailored to your interests. Cookies do not include personally identifiable information such as your name, address, email address, or phone number.</p>
      <p>For details on how to opt out of Google advertising cookies, please see <a href="https://policies.google.com/technologies/ads?hl=en" target="_blank" rel="noopener">Google's Advertising Policies</a> or adjust your <a href="https://www.google.com/settings/ads" target="_blank" rel="noopener">Ad Settings</a>.</p>

      <h2>2. Analytics</h2>
      <p>This site may use analytics tools (such as Cloudflare Web Analytics or Google Analytics) to understand traffic and improve the site. Data collected is anonymous and does not identify individuals. You can disable cookies in your browser settings to refuse data collection.</p>

      <h2>3. Use of Personal Information</h2>
      <p>Any personal information submitted during an inquiry (such as an email address) is used solely to respond and will not be shared with third parties except as required by law.</p>

      <h2>4. Copyright &amp; AI Training</h2>
      <p>All illustrations, text, and other content on this site belong to the creator (Uin) or their rightful owners. Except where permitted by law, unauthorized reproduction, redistribution, resale, claiming authorship, and AI training (use as training data for machine learning or image-generation models) are strictly prohibited.</p>

      <h2>5. Disclaimer</h2>
      <p>This site assumes no responsibility for information or services provided on external websites linked from this site. While every effort is made to ensure accuracy, no guarantees are made regarding completeness or safety, and no liability is accepted for damages arising from use of this site.</p>

      <h2>6. Policy Changes</h2>
      <p>This policy may be revised without prior notice to comply with legal changes or operational updates. The latest version will always be published on this page.</p>

      <h2>7. Contact</h2>
      <p>For questions regarding this policy or site content, please reach out via the <a href="contact.html">Contact page</a>.</p>

      <p style="margin-top:24px;font-size:13px;color:var(--ink-soft);">Effective Date: December 28, 2026<br>Operator: Uin (宇IN)</p>`
    }
  };

  function getInitialLang() {
    const params = new URLSearchParams(location.search);
    const q = params.get('lang');
    if (q === 'en' || q === 'ja') {
      try { localStorage.setItem(STORAGE_KEY, q); } catch (_) {}
      return q;
    }
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'ja') return saved;
    } catch (_) {}
    return 'ja';
  }

  let currentLang = getInitialLang();
  const originalPageCache = {};

  function cacheStaticPage(pageKey) {
    if (originalPageCache[pageKey]) return;
    const smallEl = document.querySelector('.page-header small');
    const h1El = document.querySelector('.page-header h1');
    const proseEl = document.querySelector('.prose');
    if (!proseEl) return;
    originalPageCache[pageKey] = {
      title: document.title,
      small: smallEl ? smallEl.innerHTML : '',
      h1: h1El ? h1El.innerHTML : '',
      html: proseEl.innerHTML
    };
  }

  function applyTextAttributes(lang) {
    document.querySelectorAll('[data-i18n-en]').forEach(el => {
      if (el.dataset.i18nJa === undefined) {
        el.dataset.i18nJa = el.textContent;
      }
      el.textContent = lang === 'en' ? el.dataset.i18nEn : el.dataset.i18nJa;
    });
    document.querySelectorAll('[data-i18n-html-en]').forEach(el => {
      if (el.dataset.i18nHtmlJa === undefined) {
        el.dataset.i18nHtmlJa = el.innerHTML;
      }
      el.innerHTML = lang === 'en' ? el.dataset.i18nHtmlEn : el.dataset.i18nHtmlJa;
    });
    document.querySelectorAll('[data-i18n-title-en]').forEach(el => {
      if (el.dataset.i18nTitleJa === undefined) {
        el.dataset.i18nTitleJa = document.title;
      }
      document.title = lang === 'en' ? el.dataset.i18nTitleEn : el.dataset.i18nTitleJa;
    });
  }

  function applyStaticPage(lang) {
    const pageKey = document.body.dataset.i18nPage;
    if (!pageKey || !STATIC_PAGES[pageKey]) return;
    cacheStaticPage(pageKey);
    const data = lang === 'en' ? STATIC_PAGES[pageKey] : originalPageCache[pageKey];
    if (!data) return;
    const smallEl = document.querySelector('.page-header small');
    const h1El = document.querySelector('.page-header h1');
    const proseEl = document.querySelector('.prose');
    document.title = data.title;
    if (smallEl) smallEl.innerHTML = data.small;
    if (h1El) h1El.innerHTML = data.h1;
    if (proseEl) proseEl.innerHTML = data.html;
  }

  function updateToggleButtons(lang) {
    document.querySelectorAll('.lang-switch button').forEach(btn => {
      const active = btn.dataset.lang === lang;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function ensureToggle() {
    const wrap = document.querySelector('header.site-head .wrap');
    if (!wrap) return;
    let sw = wrap.querySelector('.lang-switch');
    if (!sw) {
      sw = document.createElement('div');
      sw.className = 'lang-switch';
      sw.setAttribute('role', 'group');
      sw.setAttribute('aria-label', 'Language switcher');
      sw.innerHTML = '<button type="button" data-lang="ja">JP</button><span aria-hidden="true">/</span><button type="button" data-lang="en">EN</button>';
      wrap.appendChild(sw);
    }
    sw.querySelectorAll('button').forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => setLang(btn.dataset.lang));
    });
  }

  function applyLang(lang) {
    currentLang = lang === 'en' ? 'en' : 'ja';
    document.documentElement.lang = currentLang;
    document.body.dataset.lang = currentLang;
    applyTextAttributes(currentLang);
    applyStaticPage(currentLang);
    updateToggleButtons(currentLang);
    window.dispatchEvent(new CustomEvent('uin:langchange', { detail: { lang: currentLang } }));
  }

  function setLang(lang) {
    const next = lang === 'en' ? 'en' : 'ja';
    try { localStorage.setItem(STORAGE_KEY, next); } catch (_) {}
    applyLang(next);
  }

  function init() {
    ensureToggle();
    applyLang(currentLang);
  }

  window.UIN_I18N = {
    lang: () => currentLang,
    t: (ja, en) => (currentLang === 'en' ? (en || ja) : ja),
    tag: (ja) => (currentLang === 'en' ? (TAG_MAP[ja] || ja) : ja),
    character: (ja) => (currentLang === 'en' ? (CHAR_MAP[ja] || ja) : ja),
    countLabel: (n) => (currentLang === 'en' ? `${n} ${n === 1 ? 'work' : 'works'}` : `${n} 作品`),
    collectionCount: (total, gen) => {
      if (total === 0) return currentLang === 'en' ? 'Coming soon' : '準備中';
      if (gen === total) return currentLang === 'en' ? `${total} ${total === 1 ? 'work' : 'works'}` : `${total} 作品`;
      return currentLang === 'en'
        ? `${total} works (${gen} All Ages)`
        : `${total} 作品（全年齢 ${gen}）`;
    },
    setLang
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

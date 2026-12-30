#!/usr/bin/env node
/**
 * 宇印のイラスト帳 — 静的サイトビルドスクリプト (Node.js標準機能のみ)
 *
 * 実行: node build.js
 * Cloudflare Pages / GitHub Pages でもそのままビルドコマンドとして動作します。
 *
 * 生成物:
 *   - data/works.json       (ギャラリー一覧用JSON)
 *   - p/<slug>.html         (個別作品ページ / SEO・AdSense審査向け)
 *   - sitemap.xml           (サイトマップ)
 *   - robots.txt            (site.config.json の siteUrl を反映)
 *   - ads.txt               (adsenseClient 設定時のみ自動生成)
 *   - 各HTMLの広告タグ・フッター・サイト情報マーカーの同期
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const CONFIG_FILE = path.join(ROOT, 'site.config.json');
const WORKS_DIR = path.join(ROOT, 'works');
const DATA_DIR = path.join(ROOT, 'data');
const PAGES_DIR = path.join(ROOT, 'p');
const COLLECTIONS_DIR = path.join(ROOT, 'c');
const IMAGE_EXTS = ['.webp', '.jpg', '.jpeg', '.png', '.svg'];

function readJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(str) {
  return escapeHtml(str);
}

/**
 * フラット形式とObsidian/ComfyUI形式(YAML配列・ブロック文字列)の両方に対応したパーサー
 */
function parseFrontmatter(raw) {
  const clean = raw.replace(/^\uFEFF/, '');
  const match = clean.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n?([\s\S]*)$/);
  const data = {};
  let body = clean.trim();
  if (!match) return { data, body };

  body = match[2].trim();
  const lines = match[1].split(/\r?\n/);
  let currentKey = null;
  let blockMode = null; // 'list' | 'scalar'
  let blockLines = [];

  const flush = () => {
    if (!currentKey) return;
    if (blockMode === 'list') {
      data[currentKey] = blockLines.slice();
    } else if (blockMode === 'scalar') {
      data[currentKey] = blockLines.join('\n').trim();
    }
    currentKey = null;
    blockMode = null;
    blockLines = [];
  };

  for (const line of lines) {
    // ブロック内のインデント行
    if (currentKey && (line.startsWith('  ') || line.startsWith('\t') || line.trim() === '')) {
      const trimmed = line.trim();
      if (blockMode === 'list') {
        if (trimmed.startsWith('- ')) {
          blockLines.push(unquote(trimmed.slice(2).trim()));
        } else if (trimmed !== '') {
          blockLines.push(unquote(trimmed));
        }
        continue;
      }
      if (blockMode === 'scalar') {
        blockLines.push(line.replace(/^\s{2}/, ''));
        continue;
      }
      if (trimmed.startsWith('- ')) {
        blockMode = 'list';
        blockLines.push(unquote(trimmed.slice(2).trim()));
        continue;
      }
      if (trimmed === '') continue;
    }

    const idx = line.indexOf(':');
    if (idx === -1) continue;
    flush();

    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();

    if (val === '|' || val === '|-' || val === '>' || val === '>-') {
      currentKey = key;
      blockMode = 'scalar';
      blockLines = [];
    } else if (val === '') {
      currentKey = key;
      blockMode = null;
      blockLines = [];
      data[key] = '';
    } else if (val.startsWith('[') && val.endsWith(']')) {
      data[key] = val
        .slice(1, -1)
        .split(',')
        .map(v => unquote(v.trim()))
        .filter(Boolean);
    } else {
      data[key] = unquote(val);
    }
  }
  flush();
  return { data, body };
}

function unquote(v) {
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1);
  }
  return v;
}

function normalizeDate(raw) {
  if (!raw) return { sort: '', display: '', iso: '' };
  const s = String(raw).trim();
  const m = s.match(/(\d{4})[-./](\d{1,2})(?:[-./](\d{1,2}))?/);
  if (!m) return { sort: s, display: s, iso: '' };
  const y = m[1];
  const mo = m[2].padStart(2, '0');
  const d = m[3] ? m[3].padStart(2, '0') : '';
  return {
    sort: `${y}-${mo}-${d || '01'}`,
    display: d ? `${y}.${mo}.${d}` : `${y}.${mo}`,
    iso: d ? `${y}-${mo}-${d}` : `${y}-${mo}-01`
  };
}

function makeSlug(raw, fallback) {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

function parseTags(rawTags, character) {
  let list = [];
  if (Array.isArray(rawTags)) {
    list = rawTags.map(t => String(t).trim()).filter(Boolean);
  } else if (typeof rawTags === 'string' && rawTags.trim()) {
    list = rawTags.split(',').map(t => t.trim()).filter(Boolean);
  }
  if (character) {
    String(character)
      .split(/[・\/,]/)
      .map(c => c.trim())
      .filter(Boolean)
      .forEach(c => {
        if (!list.includes(c)) list.unshift(c);
      });
  }
  // 重複除去
  return [...new Set(list)];
}

function deriveNote(data, body) {
  if (data.note) return String(data.note).trim();
  // Obsidian形式の生Markdownから見出し・Wikiリンク・プロンプト解説を除外して最初の本文段落だけ使う
  const lines = body
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#') && !l.startsWith('![[') && !l.startsWith('|') && !l.startsWith('- '));
  return lines[0] || '';
}

function findMatchingImage(files, base, explicitName) {
  if (explicitName) {
    const clean = path.basename(explicitName);
    if (files.includes(clean)) return clean;
  }
  for (const ext of IMAGE_EXTS) {
    const candidate = files.find(f => f.toLowerCase() === (base + ext).toLowerCase());
    if (candidate) return candidate;
  }
  return null;
}

function buildAdHeadTag(config) {
  const client = (config.adsenseClient || '').trim();
  if (!client) return '';
  return `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${escapeHtml(client)}" crossorigin="anonymous"></script>`;
}

function buildAdUnit(config, slotKey, rating) {
  const alt = config.altAdHtml || {};
  const client = (config.adsenseClient || '').trim();
  const slot = ((config.adsenseSlots || {})[slotKey] || '').trim();

  // 水着・やや露出ありページでは AdSense を出さず、代替広告/アフィリエイト枠のみ表示
  if (rating === 'swimsuit') {
    const html = (alt.sensitive || alt[slotKey] || '').trim();
    if (!html) return '';
    return `<div class="ad-container"><div class="ad-label">広告</div>${html}</div>`;
  }

  if (client && slot) {
    return `<div class="ad-container"><div class="ad-label">広告</div><ins class="adsbygoogle" style="display:block" data-ad-client="${escapeHtml(client)}" data-ad-slot="${escapeHtml(slot)}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle = window.adsbygoogle || []).push({});</script></div>`;
  }
  const fallback = (alt[slotKey] || '').trim();
  if (!fallback) return '';
  return `<div class="ad-container"><div class="ad-label">広告</div>${fallback}</div>`;
}

function buildSupportBanner(config) {
  const sb = config.supportBanner || {};
  if (!sb.enabled || !sb.url) return '';
  const titleEn = sb.titleEn ? ` data-i18n-en="${escapeHtml(sb.titleEn)}"` : '';
  const textEn = sb.textEn ? ` data-i18n-en="${escapeHtml(sb.textEn)}"` : '';
  const btnEn = sb.buttonLabelEn ? ` data-i18n-en="${escapeHtml(sb.buttonLabelEn)}"` : '';
  return `<section class="support-banner"><div><h3${titleEn}>${escapeHtml(sb.title || '制作支援のご案内')}</h3><p${textEn}>${escapeHtml(sb.text || '')}</p></div><a class="support-btn" href="${escapeHtml(sb.url)}" target="_blank" rel="noopener"${btnEn}>${escapeHtml(sb.buttonLabel || '支援ページを見る')}</a></section>`;
}

function buildFooterHtml(config, prefix) {
  const year = new Date().getFullYear();
  const s = config.social || {};
  const links = [];
  if (s.x) links.push(`<a href="${escapeHtml(s.x)}" target="_blank" rel="noopener">X</a>`);
  if (s.pixiv) links.push(`<a href="${escapeHtml(s.pixiv)}" target="_blank" rel="noopener">pixiv</a>`);
  if (s.bluesky) links.push(`<a href="${escapeHtml(s.bluesky)}" target="_blank" rel="noopener">Bluesky</a>`);
  links.push(`<a href="${prefix}about.html" data-i18n-en="About">このサイトについて</a>`);
  links.push(`<a href="${prefix}privacy.html" data-i18n-en="Privacy Policy">プライバシーポリシー</a>`);
  links.push(`<a href="${prefix}contact.html" data-i18n-en="Contact">お問い合わせ</a>`);
  const copyEn = `© ${year} ${config.siteNameEn || config.siteName} / ${config.authorNameEn || config.authorName}`;
  return `<footer><div class="wrap"><div data-i18n-en="${escapeHtml(copyEn)}">© ${year} ${escapeHtml(config.siteName)} / ${escapeHtml(config.authorName)}</div><nav>${links.join('')}</nav></div></footer>`;
}

function buildHeaderHtml(config, prefix, activePage) {
  const wordmark = escapeHtml(config.siteName).replace('の', '<span>の</span>');
  const wordmarkEn = escapeHtml(config.siteNameEn || config.siteName);
  const nav = [
    { href: `${prefix}index.html`, key: 'home', label: 'ギャラリー', en: 'Gallery' },
    { href: `${prefix}about.html`, key: 'about', label: 'プロフィール', en: 'About' },
    { href: `${prefix}contact.html`, key: 'contact', label: 'お問い合わせ', en: 'Contact' },
    { href: `${prefix}privacy.html`, key: 'privacy', label: 'プライバシー', en: 'Privacy' }
  ]
    .map(item => `<a href="${item.href}"${item.key === activePage ? ' class="active"' : ''} data-i18n-en="${item.en}">${item.label}</a>`)
    .join('');
  const langSwitch = '<div class="lang-switch" role="group" aria-label="Language switcher"><button type="button" data-lang="ja">JP</button><span aria-hidden="true">/</span><button type="button" data-lang="en">EN</button></div>';
  return `<header class="site-head"><div class="wrap"><a class="wordmark" href="${prefix}index.html" data-i18n-html-en="${wordmarkEn}">${wordmark}</a><nav class="site-nav">${nav}</nav>${langSwitch}</div></header>`;
}

function buildContactBlock(config) {
  const formUrl = (config.contactFormUrl || '').trim();
  const email = (config.contactEmail || '').trim();
  if (!formUrl && !email) {
    return '';
  }
  const items = [];
  if (formUrl) {
    items.push(`<li>お問い合わせフォーム: <a href="${escapeHtml(formUrl)}" target="_blank" rel="noopener">フォームを開く</a></li>`);
  }
  if (email) {
    items.push(`<li>メール: <a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></li>`);
  }
  return `\n      <h2>フォーム・メール</h2>\n      <ul>${items.join('')}</ul>\n      `;
}

function replaceMarker(html, name, replacement) {
  const re = new RegExp(`(<!-- AUTO:${name} -->)[\\s\\S]*?(<!-- /AUTO:${name} -->)`, 'g');
  return html.replace(re, `$1${replacement}$2`);
}

function detectCollection(data, tags, collections) {
  if (data.collection) return String(data.collection).trim().toLowerCase();
  const hay = [data.character || '', ...(tags || [])].join(' ');
  if (hay.includes('宵花鏡') || hay.includes('鈴音') || hay.includes('茶々') || hay.includes('巳琴')) return 'yoihana';
  if (hay.includes('ユズハ')) return 'yuzuha';
  if (hay.includes('アキナ')) return 'akina';
  if (collections.some(c => c.slug === 'other')) return 'other';
  return collections.length ? collections[0].slug : 'other';
}

function buildCollectionsGridHtml(collections, works) {
  return collections.map(c => {
    const cWorks = works.filter(w => w.collection === c.slug);
    const generalCount = cWorks.filter(w => w.rating !== 'swimsuit').length;
    const cover = c.cover || (cWorks[0] ? cWorks[0].image : '');
    const countLabel = cWorks.length === 0
      ? '準備中'
      : generalCount === cWorks.length
        ? `${cWorks.length} 作品`
        : `${cWorks.length} 作品（全年齢 ${generalCount}）`;
    const countEn = cWorks.length === 0
      ? 'Coming soon'
      : generalCount === cWorks.length
        ? `${cWorks.length} ${cWorks.length === 1 ? 'work' : 'works'}`
        : `${cWorks.length} works (${genCountLabel(generalCount)})`;
    const nameEn = c.nameEn ? ` data-i18n-en="${escapeHtml(c.nameEn)}"` : '';
    const subEn = c.subtitleEn ? ` data-i18n-en="${escapeHtml(c.subtitleEn)}"` : '';
    const descEn = c.descriptionEn ? ` data-i18n-en="${escapeHtml(c.descriptionEn)}"` : '';
    const mediaHtml = cover
      ? `<div class="collection-media"><img src="${escapeHtml(cover)}" alt="${escapeHtml(c.name)}"><span class="collection-count" data-i18n-en="${escapeHtml(countEn)}">${escapeHtml(countLabel)}</span></div>`
      : `<div class="collection-media is-empty"><span class="collection-placeholder"${nameEn}>${escapeHtml(c.name)}</span><span class="collection-count" data-i18n-en="${escapeHtml(countEn)}">${escapeHtml(countLabel)}</span></div>`;
    return `<a class="collection-card" href="c/${escapeHtml(c.slug)}.html">
      ${mediaHtml}
      <div class="collection-body">
        <small${subEn}>${escapeHtml(c.subtitle || 'COLLECTION')}</small>
        <div class="collection-head">
          <h3${nameEn}>${escapeHtml(c.name)}</h3>
          <span class="collection-arrow" data-i18n-en="View →">見る →</span>
        </div>
        <p${descEn}>${escapeHtml(c.description || '')}</p>
      </div>
    </a>`;
  }).join('\n    ');
}

function genCountLabel(gen) {
  return `${gen} All Ages`;
}

function getCssVersion() {
  const cssPath = path.join(ROOT, 'assets', 'style.css');
  if (!fs.existsSync(cssPath)) return '';
  return crypto.createHash('sha1').update(fs.readFileSync(cssPath)).digest('hex').slice(0, 8);
}

function versionCssLinks(html, prefix, cssVersion) {
  if (!cssVersion) return html;
  const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(href="${escapedPrefix}assets/style\\.css)(?:\\?v=[^"]*)?(")`, 'g');
  return html.replace(re, `$1?v=${cssVersion}$2`);
}

function renderCollectionPage(col, allCollections, colWorks, config, cssVersion) {
  const siteUrl = (config.siteUrl || '').replace(/\/+$/, '');
  const canonical = siteUrl ? `${siteUrl}/c/${col.slug}.html` : '';
  const coverWork = colWorks.find(w => w.rating !== 'swimsuit') || colWorks[0];
  const ogImage = col.cover
    ? (siteUrl ? `${siteUrl}/${col.cover}` : `../${col.cover}`)
    : (coverWork ? (siteUrl ? `${siteUrl}/${coverWork.image}` : `../${coverWork.image}`) : '');

  const hasGeneral = colWorks.some(w => w.rating !== 'swimsuit');
  const hasSwimsuit = colWorks.some(w => w.rating === 'swimsuit');
  const defaultRating = hasGeneral ? 'general' : 'all';

  // 安全設計: 全年齢作品だけのページ、または初期表示が全年齢のときに控えめに AdSense を表示
  const adHead = buildAdHeadTag(config);
  const adTop = hasGeneral ? buildAdUnit(config, 'top', 'general') : '';
  const supportHtml = buildSupportBanner(config);

  const switcherHtml = allCollections.map(c =>
    `<a href="${escapeHtml(c.slug)}.html"${c.slug === col.slug ? ' class="active"' : ''} data-i18n-en="${escapeHtml(c.nameEn || c.name)}">${escapeHtml(c.name)}</a>`
  ).join('');

  const worksJson = JSON.stringify(colWorks).replace(/</g, '\\u003c');
  const colNameEn = col.nameEn || col.name;
  const colSubEn = col.subtitleEn || col.subtitle || 'COLLECTION';
  const colDescEn = col.descriptionEn || col.description || '';
  const pageTitleEn = `${colNameEn}｜${config.siteNameEn || config.siteName}`;

  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(col.name)}｜${escapeHtml(config.siteName)}</title>
<meta name="description" content="${escapeHtml(col.description || `${col.name}のイラスト一覧。`)}">
${canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}">` : ''}
<meta property="og:type" content="website">
<meta property="og:title" content="${escapeHtml(col.name)}｜${escapeHtml(config.siteName)}">
<meta property="og:description" content="${escapeHtml(col.description || '')}">
${ogImage ? `<meta property="og:image" content="${escapeHtml(ogImage)}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@500;700&family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="../assets/style.css${cssVersion ? `?v=${cssVersion}` : ''}">
${adHead}
</head>
<body data-i18n-title-en="${escapeHtml(pageTitleEn)}">
${buildHeaderHtml(config, '../', 'home')}
<main class="page">
  <div class="wrap">
    <p class="breadcrumb"><a href="../index.html" data-i18n-en="← Back to Gallery">← ギャラリー一覧へ戻る</a></p>
    <div class="collection-hero">
      <small data-i18n-en="${escapeHtml(colSubEn)}">${escapeHtml(col.subtitle || 'COLLECTION')}</small>
      <h1 data-i18n-en="${escapeHtml(colNameEn)}">${escapeHtml(col.name)}</h1>
      <p data-i18n-en="${escapeHtml(colDescEn)}">${escapeHtml(col.description || '')}</p>
    </div>
    <nav class="collection-switcher" aria-label="コレクション切り替え">${switcherHtml}</nav>
    ${adTop}
    <div class="gallery-head">
      <h2 data-i18n-en="Works">作品一覧</h2>
      <div class="count" id="galleryCount"></div>
    </div>
    <p class="gallery-notice" data-i18n-en="※ Unauthorized reproduction, redistribution, and AI training (using images for machine learning or image-generation datasets) are strictly prohibited.">※ 当サイトに掲載しているイラストの無断転載・再配布・AI学習（機械学習・画像生成モデルの学習データ等への利用）を禁止します。（No AI training / No unauthorized reproduction）</p>
    ${(hasGeneral && hasSwimsuit) ? `<div class="rating-tabs" id="ratingTabs" aria-label="表示区分の切り替え">
      <button type="button" data-rating="general" class="active" data-i18n-en="All Ages">全年齢向け</button>
      <button type="button" data-rating="swimsuit" data-i18n-en="Swimsuit &amp; Soft">水着・セクシー衣装</button>
      <button type="button" data-rating="all" data-i18n-en="All">すべて表示</button>
    </div>
    <p class="rating-note" id="ratingNote"></p>` : ''}
    <div class="tagbar" id="tagbar" aria-label="タグで絞り込み"></div>
    <div class="grid" id="grid"></div>
  </div>
</main>
<div class="wrap">
  ${supportHtml}
</div>
${buildFooterHtml(config, '../')}

<div class="modal-bg" id="modalBg" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
  <div class="modal">
    <button class="modal-close" id="modalClose" aria-label="Close">×</button>
    <div class="modal-figure"><img id="modalImg" src="" alt="" style="max-width:100%;max-height:88vh;width:auto;height:auto;object-fit:contain;"><video id="modalVideo" controls muted playsinline preload="metadata" hidden style="display:none;max-width:100%;max-height:88vh;width:auto;height:auto;object-fit:contain;background:#000;"></video></div>
    <div class="modal-info">
      <h3 id="modalTitle"></h3>
      <div class="variant-tabs" id="modalVariants" aria-label="表示の切り替え" hidden></div>
      <div class="tags" id="modalTags"></div>
      <p class="note" id="modalNote"></p>
      <div class="meta" id="modalMeta"></div>
      <a class="btn-link" id="modalPageLink" href="#" data-i18n-en="View Detail Page">詳細ページを開く</a>
    </div>
  </div>
</div>

<script src="../assets/i18n.js"></script>
<script>
const WORKS = ${worksJson};
const I18N = window.UIN_I18N;
let activeRating = '${defaultRating}';
let activeTag = 'すべて';
let currentModalWork = null;
let currentModalVariantIdx = 0;
let currentModalMediaMode = 'image';

const ratingTabs = document.getElementById('ratingTabs');
const ratingNote = document.getElementById('ratingNote');
const tagbar = document.getElementById('tagbar');
const grid = document.getElementById('grid');
const galleryCount = document.getElementById('galleryCount');

function workTitle(w) {
  return I18N.t(w.title, w.titleEn);
}
function workNote(w) {
  return I18N.t(w.note || '制作メモは準備中です。', w.noteEn || w.note || 'Production notes coming soon.');
}

function updateRatingNote() {
  if (!ratingNote) return;
  if (activeRating === 'swimsuit') {
    ratingNote.textContent = I18N.t(
      '水着ややや露出のある衣装作品をまとめています（限定・過激なものは Patreon にて公開中）。',
      'Swimsuit and soft-suggestive outfit works (exclusive sets are on Patreon).'
    );
  } else if (activeRating === 'all') {
    ratingNote.textContent = I18N.t(
      '全年齢向けと水着・セクシー衣装をすべて表示しています。',
      'Showing all works across All Ages and Swimsuit & Soft.'
    );
  } else {
    ratingNote.textContent = I18N.t(
      '初期表示は全年齢向け作品です。水着ややや露出のある衣装作品はタブで切り替えられます。',
      'Showing All Ages works by default. Switch tabs to view Swimsuit & Soft outfits.'
    );
  }
}

function getRatingFiltered() {
  if (activeRating === 'all') return WORKS;
  return WORKS.filter(w => (w.rating || 'general') === activeRating);
}

if (ratingTabs) {
  ratingTabs.querySelectorAll('button').forEach(btn => {
    btn.addEventListener('click', () => {
      activeRating = btn.dataset.rating;
      activeTag = 'すべて';
      ratingTabs.querySelectorAll('button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      updateRatingNote();
      renderTagbar();
      renderGrid();
    });
  });
}

function renderTagbar() {
  tagbar.innerHTML = '';
  const baseWorks = getRatingFiltered();
  if (baseWorks.length <= 1) return;
  const allTags = ['すべて', ...new Set(baseWorks.flatMap(w => w.tags || []))];
  allTags.forEach(tag => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = I18N.tag(tag);
    if (tag === activeTag) btn.classList.add('active');
    btn.addEventListener('click', () => {
      activeTag = tag;
      tagbar.querySelectorAll('button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      renderGrid();
    });
    tagbar.appendChild(btn);
  });
}

function renderGrid() {
  grid.innerHTML = '';
  const baseWorks = getRatingFiltered();
  if (baseWorks.length === 0) {
    galleryCount.textContent = I18N.countLabel(0);
    grid.innerHTML = '<div class="empty-state">' + I18N.t('このカテゴリーの作品は準備中です。', 'Works in this category are coming soon.') + '</div>';
    return;
  }
  const filtered = activeTag === 'すべて'
    ? baseWorks
    : baseWorks.filter(w => (w.tags || []).includes(activeTag));
  galleryCount.textContent = I18N.countLabel(filtered.length);

  filtered.forEach(w => {
    const card = document.createElement('a');
    card.className = 'card in';
    card.href = '../' + w.page;

    if (w.rating === 'swimsuit' && activeRating === 'all') {
      const badge = document.createElement('span');
      badge.className = 'card-badge';
      badge.textContent = I18N.t('水着・衣装', 'Swimsuit & Soft');
      card.appendChild(badge);
    }

    if (w.variants && w.variants.length > 1) {
      const vAlt = w.variants[1];
      const vBadge = document.createElement('span');
      vBadge.className = 'card-badge is-variant';
      vBadge.textContent = I18N.t(vAlt.badge || vAlt.label, vAlt.badgeEn || vAlt.labelEn || vAlt.label);
      card.appendChild(vBadge);
    }

    const img = document.createElement('img');
    img.src = '../' + (w.thumb || w.image);
    img.alt = workTitle(w);
    img.loading = 'lazy';
    card.appendChild(img);

    const cap = document.createElement('div');
    cap.className = 'cap';
    const titleEl = document.createElement('div');
    titleEl.className = 't';
    titleEl.textContent = workTitle(w);
    cap.appendChild(titleEl);
    if (w.tags && w.tags.length) {
      const tagsEl = document.createElement('div');
      tagsEl.className = 'tags';
      tagsEl.textContent = w.tags.slice(0, 3).map(t => I18N.tag(t)).join(' / ');
      cap.appendChild(tagsEl);
    }
    card.appendChild(cap);

    card.addEventListener('click', (e) => {
      if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault();
        openModal(w);
      }
    });
    grid.appendChild(card);
  });
}

const modalBg = document.getElementById('modalBg');
const modalImg = document.getElementById('modalImg');
const modalVideo = document.getElementById('modalVideo');
const modalVariants = document.getElementById('modalVariants');
function stopModalVideo() {
  modalVideo.pause();
  modalVideo.currentTime = 0;
  modalVideo.hidden = true;
  modalVideo.style.display = 'none';
}
function applyModalMediaMode(mode, shouldPlay) {
  const w = currentModalWork;
  const list = w && w.variants && w.variants.length > 1 ? w.variants : null;
  const active = list ? (list[currentModalVariantIdx] || list[0]) : null;
  const hasVideo = !!(active && active.video);
  currentModalMediaMode = (hasVideo && mode === 'video') ? 'video' : 'image';
  const toggleBtn = modalVariants.querySelector('.variant-media-toggle');
  if (currentModalMediaMode === 'video') {
    const targetSrc = '../' + active.video;
    if (modalVideo.getAttribute('src') !== targetSrc) {
      modalVideo.setAttribute('src', targetSrc);
    }
    modalVideo.poster = '../' + active.image;
    modalImg.hidden = true;
    modalImg.style.display = 'none';
    modalVideo.hidden = false;
    modalVideo.style.display = 'block';
    if (shouldPlay) {
      modalVideo.currentTime = 0;
      const p = modalVideo.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          if (currentModalMediaMode === 'video' && modalVideo.paused) {
            // Autoplay blocked: keep controls visible so user can press play
          }
        });
      }
    }
    if (toggleBtn) {
      toggleBtn.hidden = false;
      toggleBtn.textContent = I18N.t('静止画で見る', 'Show Still');
    }
  } else {
    stopModalVideo();
    modalImg.hidden = false;
    modalImg.style.display = 'block';
    if (toggleBtn) {
      if (hasVideo) {
        toggleBtn.hidden = false;
        toggleBtn.textContent = I18N.t('動画を再生', 'Play Video');
      } else {
        toggleBtn.hidden = true;
      }
    }
  }
}
modalVideo.addEventListener('ended', () => {
  if (modalBg.classList.contains('open') && currentModalMediaMode === 'video') {
    applyModalMediaMode('image', false);
  }
});
modalVideo.addEventListener('error', () => {
  if (currentModalMediaMode === 'video') {
    applyModalMediaMode('image', false);
  }
});
function renderModalVariant(preserveMedia) {
  const w = currentModalWork;
  if (!w) return;
  const list = (w.variants && w.variants.length > 1) ? w.variants : null;
  const active = list ? (list[currentModalVariantIdx] || list[0]) : null;
  const displayTitle = active ? I18N.t(active.title || w.title, active.titleEn || w.titleEn || w.title) : workTitle(w);
  const displayNote = active ? I18N.t(active.note || w.note || '制作メモは準備中です。', active.noteEn || w.noteEn || w.note || 'Production notes coming soon.') : workNote(w);
  modalImg.src = '../' + (active ? active.image : w.image);
  modalImg.alt = displayTitle;
  document.getElementById('modalTitle').textContent = displayTitle;
  document.getElementById('modalNote').textContent = displayNote;
  modalVariants.innerHTML = '';
  if (list) {
    modalVariants.hidden = false;
    list.forEach((v, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = I18N.t(v.label, v.labelEn || v.label);
      if (idx === currentModalVariantIdx) btn.classList.add('active');
      btn.addEventListener('click', () => {
        if (idx === currentModalVariantIdx) return;
        currentModalVariantIdx = idx;
        renderModalVariant(false);
      });
      modalVariants.appendChild(btn);
    });
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'variant-media-toggle';
    toggleBtn.hidden = true;
    toggleBtn.addEventListener('click', () => {
      if (currentModalMediaMode === 'video') {
        applyModalMediaMode('image', false);
      } else {
        applyModalMediaMode('video', true);
      }
    });
    modalVariants.appendChild(toggleBtn);
  } else {
    modalVariants.hidden = true;
  }
  const hasVideo = !!(active && active.video);
  const nextMode = preserveMedia ? currentModalMediaMode : (hasVideo ? 'video' : 'image');
  applyModalMediaMode(nextMode, !preserveMedia && nextMode === 'video');
}
function openModal(w, keepVariant) {
  const preserve = !!(keepVariant && currentModalWork === w);
  if (!preserve) currentModalVariantIdx = 0;
  currentModalWork = w;
  renderModalVariant(preserve);
  const modalTags = document.getElementById('modalTags');
  modalTags.innerHTML = '';
  (w.tags || []).forEach(t => {
    const s = document.createElement('span');
    s.textContent = I18N.tag(t);
    modalTags.appendChild(s);
  });
  const metaParts = [];
  if (w.tool) metaParts.push(I18N.t('制作環境: ', 'Tool: ') + w.tool);
  if (w.date) metaParts.push(w.date);
  document.getElementById('modalMeta').textContent = metaParts.join(' ・ ');
  document.getElementById('modalPageLink').href = '../' + w.page;
  modalBg.classList.add('open');
}
function closeModal() {
  stopModalVideo();
  modalBg.classList.remove('open');
  currentModalWork = null;
}
document.getElementById('modalClose').addEventListener('click', closeModal);
modalBg.addEventListener('click', (e) => { if (e.target === modalBg) closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

function refreshAll() {
  updateRatingNote();
  renderTagbar();
  renderGrid();
  if (currentModalWork && modalBg.classList.contains('open')) openModal(currentModalWork, true);
}
window.addEventListener('uin:langchange', refreshAll);
refreshAll();
</script>
</body>
</html>
`;
}

function buildHeroFigureHtml(featured) {
  if (!featured) {
    return '<a class="hero-figure" id="heroFigure" href="#gallery"><img id="heroImg" src="" alt=""><div class="cap"><small id="heroSmall">FEATURED</small><div class="title" id="heroTitle"></div></div></a>';
  }
  const titleEn = featured.titleEn || featured.title;
  return `<a class="hero-figure" id="heroFigure" href="${escapeHtml(featured.page || '#gallery')}"><img id="heroImg" src="${escapeHtml(featured.image)}" alt="${escapeHtml(featured.title)}"><div class="cap"><small id="heroSmall">FEATURED</small><div class="title" id="heroTitle" data-i18n-en="${escapeHtml(titleEn)}">${escapeHtml(featured.title)}</div></div></a>`;
}

function buildLatestHtml(featured) {
  if (!featured) return '<div class="t" id="latestTitle"></div>';
  const title = featured.date ? `${featured.title}（${featured.date}）` : featured.title;
  const titleEnBase = featured.titleEn || featured.title;
  const titleEn = featured.date ? `${titleEnBase} (${featured.date})` : titleEnBase;
  return `<div class="t" id="latestTitle" data-i18n-en="${escapeHtml(titleEn)}">${escapeHtml(title)}</div>`;
}

function syncStaticPage(fileName, config, activePage, collectionsHtml, featuredWork, cssVersion) {
  const filePath = path.join(ROOT, fileName);
  if (!fs.existsSync(filePath)) return;
  let html = fs.readFileSync(filePath, 'utf-8');
  html = versionCssLinks(html, '', cssVersion);
  html = replaceMarker(html, 'HEAD_ADS', buildAdHeadTag(config));
  html = replaceMarker(html, 'HEADER', buildHeaderHtml(config, '', activePage));
  html = replaceMarker(html, 'AD_TOP', buildAdUnit(config, 'top', 'general'));
  html = replaceMarker(html, 'AD_MID', buildAdUnit(config, 'mid', 'general'));
  if (collectionsHtml !== undefined) {
    html = replaceMarker(html, 'COLLECTIONS', collectionsHtml);
  }
  if (featuredWork !== undefined) {
    html = replaceMarker(html, 'HERO_FIGURE', buildHeroFigureHtml(featuredWork));
    html = replaceMarker(html, 'LATEST', buildLatestHtml(featuredWork));
  }
  html = replaceMarker(html, 'SUPPORT_BANNER', buildSupportBanner(config));
  html = replaceMarker(html, 'CONTACT_BLOCK', buildContactBlock(config));
  html = replaceMarker(html, 'FOOTER', buildFooterHtml(config, ''));
  html = replaceMarker(html, 'I18N_SCRIPT', '<script src="assets/i18n.js" defer></script>');
  fs.writeFileSync(filePath, html, 'utf-8');
}

function renderWorkPage(w, prevWork, nextWork, config, colObj, cssVersion) {
  const siteUrl = (config.siteUrl || '').replace(/\/+$/, '');
  const canonical = siteUrl ? `${siteUrl}/p/${w.slug}.html` : '';
  const ogImage = siteUrl ? `${siteUrl}/${w.image}` : `../${w.image}`;
  const rating = w.rating === 'swimsuit' ? 'swimsuit' : 'general';
  // 水着・やや露出ありページでは AdSense スクリプトを読み込まず安全に分離
  const adHead = rating === 'swimsuit' ? '' : buildAdHeadTag(config);
  const adWork = buildAdUnit(config, 'work', rating);
  const supportHtml = buildSupportBanner(config);
  const tagsHtml = w.tags.map(t => `<span data-tag-ja="${escapeHtml(t)}">${escapeHtml(t)}</span>`).join('');
  const metaRows = [];
  if (w.character) metaRows.push(`<dt data-i18n-en="Character">キャラクター</dt><dd data-char-ja="${escapeHtml(w.character)}">${escapeHtml(w.character)}</dd>`);
  metaRows.push(`<dt data-i18n-en="Category">区分</dt><dd data-i18n-en="${rating === 'swimsuit' ? 'Swimsuit &amp; Soft' : 'All Ages'}">${rating === 'swimsuit' ? '水着・セクシー衣装' : '全年齢向け'}</dd>`);
  if (w.tool) metaRows.push(`<dt data-i18n-en="Tool">制作環境</dt><dd>${escapeHtml(w.tool)}</dd>`);
  if (w.date) metaRows.push(`<dt data-i18n-en="Date">制作時期</dt><dd>${escapeHtml(w.date)}</dd>`);
  if (w.width && w.height) metaRows.push(`<dt data-i18n-en="Image Size">画像サイズ</dt><dd>${w.width} × ${w.height} px</dd>`);

  const pagerPrev = prevWork
    ? `<a href="${encodeURIComponent(prevWork.slug)}.html" data-i18n-en="← ${escapeHtml(prevWork.titleEn || prevWork.title)}">← ${escapeHtml(prevWork.title)}</a>`
    : '<span></span>';
  const pagerNext = nextWork
    ? `<a href="${encodeURIComponent(nextWork.slug)}.html" data-i18n-en="${escapeHtml(nextWork.titleEn || nextWork.title)} →">${escapeHtml(nextWork.title)} →</a>`
    : '<span></span>';

  const desc = w.note || `${config.siteName}のオリジナルイラスト「${w.title}」。`;
  const titleEn = w.titleEn || w.title;
  const noteEn = w.noteEn || w.note || 'Production notes coming soon.';
  const pageTitleEn = `${titleEn}｜${config.siteNameEn || config.siteName}`;
  const hasVariants = Array.isArray(w.variants) && w.variants.length > 1;
  const variantTabsHtml = hasVariants
    ? `<div class="variant-tabs" id="variantTabs" aria-label="表示の切り替え">${w.variants.map((v, i) => `<button type="button" data-variant-idx="${i}"${i === 0 ? ' class="active"' : ''} data-i18n-en="${escapeHtml(v.labelEn || v.label)}">${escapeHtml(v.label)}</button>`).join('')}<button type="button" class="variant-media-toggle" id="workMediaToggle" hidden></button></div>`
    : '';
  const variantsJson = hasVariants ? JSON.stringify(w.variants).replace(/</g, '\\u003c') : 'null';
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(w.title)}｜${escapeHtml(config.siteName)}</title>
<meta name="description" content="${escapeHtml(desc)}">
${canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}">` : ''}
<meta property="og:type" content="article">
<meta property="og:title" content="${escapeHtml(w.title)}｜${escapeHtml(config.siteName)}">
<meta property="og:description" content="${escapeHtml(desc)}">
<meta property="og:image" content="${escapeHtml(ogImage)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@500;700&family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="../assets/style.css${cssVersion ? `?v=${cssVersion}` : ''}">
${adHead}
</head>
<body data-i18n-title-en="${escapeHtml(pageTitleEn)}">
${buildHeaderHtml(config, '../', 'home')}
<main class="page">
  <div class="wrap">
    <p class="breadcrumb">${colObj ? `<a href="../c/${escapeHtml(colObj.slug)}.html" data-i18n-en="← Back to ${escapeHtml(colObj.nameEn || colObj.name)}">← ${escapeHtml(colObj.name)}の一覧へ戻る</a> ／ ` : ''}<a href="../index.html" data-i18n-en="Gallery">ギャラリー一覧</a></p>
    <div class="work-layout">
      <div class="work-frame">
        <img id="workImg" src="../${escapeHtml(w.image)}" alt="${escapeHtml(w.title)}"${w.width ? ` width="${w.width}"` : ''}${w.height ? ` height="${w.height}"` : ''}>
        <video id="workVideo" controls muted playsinline preload="metadata" hidden style="display:none;width:100%;height:auto;max-width:100%;background:#000;"></video>
        ${variantTabsHtml}
      </div>
      <div class="work-info">
        <h1 id="workTitle" data-i18n-en="${escapeHtml(titleEn)}">${escapeHtml(w.title)}</h1>
        ${tagsHtml ? `<div class="work-tags">${tagsHtml}</div>` : ''}
        <p id="workNote" class="work-note" data-i18n-en="${escapeHtml(noteEn)}">${escapeHtml(w.note || '制作メモは準備中です。')}</p>
        ${metaRows.length ? `<div class="work-meta"><dl>${metaRows.join('')}</dl></div>` : ''}
        <p class="work-notice" data-i18n-en="※ Unauthorized reproduction, redistribution, and AI training are strictly prohibited. (No AI training)">※ 無断転載・再配布・AI学習への利用を禁止します。（No AI training）</p>
      </div>
    </div>
    ${adWork}
    ${supportHtml}
    <nav class="work-pager" aria-label="前後の作品">${pagerPrev}${pagerNext}</nav>
  </div>
</main>
${buildFooterHtml(config, '../')}
<script src="../assets/i18n.js"></script>
<script>
const VARIANTS = ${variantsJson};
let activeVariantIdx = 0;
let activeMediaMode = 'image';
const workImgEl = document.getElementById('workImg');
const workVideoEl = document.getElementById('workVideo');
const workMediaToggleEl = document.getElementById('workMediaToggle');
function applyWorkMediaMode(mode, shouldPlay) {
  const I18N = window.UIN_I18N;
  const v = VARIANTS && VARIANTS.length ? (VARIANTS[activeVariantIdx] || VARIANTS[0]) : null;
  const hasVideo = !!(v && v.video);
  activeMediaMode = (hasVideo && mode === 'video') ? 'video' : 'image';
  if (activeMediaMode === 'video' && workVideoEl) {
    const targetSrc = '../' + v.video;
    if (workVideoEl.getAttribute('src') !== targetSrc) {
      workVideoEl.setAttribute('src', targetSrc);
    }
    workVideoEl.poster = '../' + v.image;
    if (workImgEl) { workImgEl.hidden = true; workImgEl.style.display = 'none'; }
    workVideoEl.hidden = false;
    workVideoEl.style.display = 'block';
    if (shouldPlay) {
      workVideoEl.currentTime = 0;
      const p = workVideoEl.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
    }
    if (workMediaToggleEl) {
      workMediaToggleEl.hidden = false;
      workMediaToggleEl.textContent = I18N ? I18N.t('静止画で見る', 'Show Still') : '静止画で見る';
    }
  } else {
    if (workVideoEl) {
      workVideoEl.pause();
      workVideoEl.currentTime = 0;
      workVideoEl.hidden = true;
      workVideoEl.style.display = 'none';
    }
    if (workImgEl) { workImgEl.hidden = false; workImgEl.style.display = 'block'; }
    if (workMediaToggleEl) {
      if (hasVideo) {
        workMediaToggleEl.hidden = false;
        workMediaToggleEl.textContent = I18N ? I18N.t('動画を再生', 'Play Video') : '動画を再生';
      } else {
        workMediaToggleEl.hidden = true;
      }
    }
  }
}
if (workVideoEl) {
  workVideoEl.addEventListener('ended', () => {
    if (activeMediaMode === 'video') applyWorkMediaMode('image', false);
  });
  workVideoEl.addEventListener('error', () => {
    if (activeMediaMode === 'video') applyWorkMediaMode('image', false);
  });
}
if (workMediaToggleEl) {
  workMediaToggleEl.addEventListener('click', () => {
    if (activeMediaMode === 'video') {
      applyWorkMediaMode('image', false);
    } else {
      applyWorkMediaMode('video', true);
    }
  });
}
function applyWorkVariant(preserveMedia) {
  if (!VARIANTS || !VARIANTS.length) return;
  const I18N = window.UIN_I18N;
  const v = VARIANTS[activeVariantIdx] || VARIANTS[0];
  const titleEl = document.getElementById('workTitle');
  const noteEl = document.getElementById('workNote');
  const titleText = I18N ? I18N.t(v.title, v.titleEn || v.title) : v.title;
  const noteText = I18N ? I18N.t(v.note, v.noteEn || v.note) : v.note;
  if (workImgEl) {
    workImgEl.src = '../' + v.image;
    workImgEl.alt = titleText;
  }
  if (titleEl) {
    titleEl.dataset.i18nJa = v.title;
    titleEl.dataset.i18nEn = v.titleEn || v.title;
    titleEl.textContent = titleText;
  }
  if (noteEl) {
    noteEl.dataset.i18nJa = v.note;
    noteEl.dataset.i18nEn = v.noteEn || v.note;
    noteEl.textContent = noteText;
  }
  document.querySelectorAll('#variantTabs button[data-variant-idx]').forEach((btn, i) => {
    btn.classList.toggle('active', i === activeVariantIdx);
  });
  const nextMode = preserveMedia ? activeMediaMode : (v.video ? 'video' : 'image');
  applyWorkMediaMode(nextMode, !preserveMedia && nextMode === 'video');
}
if (VARIANTS && VARIANTS.length > 1) {
  document.querySelectorAll('#variantTabs button[data-variant-idx]').forEach((btn, i) => {
    btn.addEventListener('click', () => {
      if (i === activeVariantIdx) return;
      activeVariantIdx = i;
      applyWorkVariant(false);
    });
  });
}
function syncWorkMeta() {
  const I18N = window.UIN_I18N;
  if (!I18N) return;
  document.querySelectorAll('[data-tag-ja]').forEach(el => {
    el.textContent = I18N.tag(el.dataset.tagJa);
  });
  document.querySelectorAll('[data-char-ja]').forEach(el => {
    el.textContent = I18N.character(el.dataset.charJa);
  });
  applyWorkVariant(true);
}
window.addEventListener('uin:langchange', syncWorkMeta);
syncWorkMeta();
</script>
</body>
</html>
`;
}

function writeSitemapAndRobots(works, collections, config) {
  const siteUrl = (config.siteUrl || '').replace(/\/+$/, '');
  if (!siteUrl) return;
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: `${siteUrl}/`, lastmod: today },
    { loc: `${siteUrl}/about.html`, lastmod: today },
    { loc: `${siteUrl}/contact.html`, lastmod: today },
    { loc: `${siteUrl}/privacy.html`, lastmod: today },
    ...collections.map(c => ({
      loc: `${siteUrl}/c/${encodeURIComponent(c.slug)}.html`,
      lastmod: today
    })),
    ...works.map(w => ({
      loc: `${siteUrl}/p/${encodeURIComponent(w.slug)}.html`,
      lastmod: w.dateIso || today
    }))
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${escapeXml(u.loc)}</loc><lastmod>${escapeXml(u.lastmod)}</lastmod></url>`).join('\n')}
</urlset>
`;
  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), xml, 'utf-8');
  fs.writeFileSync(
    path.join(ROOT, 'robots.txt'),
    `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`,
    'utf-8'
  );
}

function writeAdsTxt(config) {
  const client = (config.adsenseClient || '').trim();
  const m = client.match(/pub-\d+/);
  if (!m) return;
  const content = `google.com, ${m[0]}, DIRECT, f08c47fec0942fa0\n`;
  fs.writeFileSync(path.join(ROOT, 'ads.txt'), content, 'utf-8');
}

function main() {
  const config = readJson(CONFIG_FILE, {
    siteName: '宇印のイラスト帳',
    siteUrl: '',
    authorName: '宇IN（ウイン）',
    social: {}
  });

  if (!fs.existsSync(WORKS_DIR)) {
    fs.mkdirSync(WORKS_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(PAGES_DIR)) {
    fs.mkdirSync(PAGES_DIR, { recursive: true });
  }
  if (!fs.existsSync(COLLECTIONS_DIR)) {
    fs.mkdirSync(COLLECTIONS_DIR, { recursive: true });
  }

  // 古い生成ページを掃除
  for (const f of fs.readdirSync(PAGES_DIR)) {
    if (f.endsWith('.html')) fs.unlinkSync(path.join(PAGES_DIR, f));
  }
  for (const f of fs.readdirSync(COLLECTIONS_DIR)) {
    if (f.endsWith('.html')) fs.unlinkSync(path.join(COLLECTIONS_DIR, f));
  }

  const collections = Array.isArray(config.collections) ? config.collections : [];

  const files = fs.readdirSync(WORKS_DIR);
  const mdFiles = files.filter(f => {
    const low = f.toLowerCase();
    return low.endsWith('.md') && low !== 'readme.md' && !f.startsWith('_');
  });

  const works = [];
  const usedSlugs = new Set();

  mdFiles.forEach((mdFile, idx) => {
    const base = mdFile.slice(0, -3);
    const raw = fs.readFileSync(path.join(WORKS_DIR, mdFile), 'utf-8');
    const { data, body } = parseFrontmatter(raw);

    if (String(data.published).toLowerCase() === 'false') {
      console.log(`ℹ️  非公開のためスキップ: ${mdFile}`);
      return;
    }

    const imageFile = findMatchingImage(files, base, data.image);
    if (!imageFile) {
      console.warn(`⚠️  ${mdFile} に対応する画像が見つからないためスキップしました`);
      return;
    }

    const thumbCandidate = data.thumb
      ? path.basename(data.thumb)
      : files.find(f => f.toLowerCase() === `${base}-thumb.webp`.toLowerCase());
    const thumbFile = thumbCandidate && files.includes(thumbCandidate) ? thumbCandidate : imageFile;

    const dateInfo = normalizeDate(data.date || data.created);
    const tags = parseTags(data.tags, data.character || '');
    const defaultSlug = `w-${String(idx + 1).padStart(3, '0')}`;
    let slug = makeSlug(data.slug || base, defaultSlug);
    let suffix = 2;
    while (usedSlugs.has(slug)) {
      slug = `${makeSlug(data.slug || base, defaultSlug)}-${suffix++}`;
    }
    usedSlugs.add(slug);

    const tool =
      data.tool ||
      (tags.some(t => t.toLowerCase() === 'comfyui') ? 'ComfyUI' : '');

    const note = deriveNote(data, body);
    const title = data.title || base;
    const titleEn = data.title_en || data.titleEn || '';
    const noteEn = data.note_en || data.noteEn || '';
    const variants = [];
    if (data.variant_image) {
      const vImg = findMatchingImage(files, '', data.variant_image);
      if (vImg) {
        const vThumb = data.variant_thumb && files.includes(path.basename(data.variant_thumb))
          ? path.basename(data.variant_thumb)
          : vImg;
        const vVideoFile = data.variant_video && files.includes(path.basename(data.variant_video))
          ? path.basename(data.variant_video)
          : '';
        variants.push({
          label: data.variant_default_label || '通常版',
          labelEn: data.variant_default_label_en || 'Original',
          image: `works/${imageFile}`,
          thumb: `works/${thumbFile}`,
          title,
          titleEn,
          note,
          noteEn
        });
        variants.push({
          label: data.variant_label || '別バージョン',
          labelEn: data.variant_label_en || 'Variant',
          badge: data.variant_badge || data.variant_label || '差分あり',
          badgeEn: data.variant_badge_en || data.variant_label_en || 'Variant',
          image: `works/${vImg}`,
          thumb: `works/${vThumb}`,
          ...(vVideoFile ? { video: `works/${vVideoFile}` } : {}),
          title: data.variant_title || title,
          titleEn: data.variant_title_en || titleEn,
          note: data.variant_note || note,
          noteEn: data.variant_note_en || noteEn
        });
      }
    }

    works.push({
      slug,
      title,
      titleEn,
      character: data.character || '',
      tags,
      note,
      noteEn,
      tool,
      date: dateInfo.display,
      dateIso: dateInfo.iso,
      dateSort: dateInfo.sort,
      rating: String(data.rating || 'general').toLowerCase() === 'swimsuit' ? 'swimsuit' : 'general',
      collection: detectCollection(data, tags, collections),
      span: ['tall', 'wide', 'big'].includes(data.span) ? data.span : '',
      image: `works/${imageFile}`,
      thumb: `works/${thumbFile}`,
      width: Number(data.width) || 0,
      height: Number(data.height) || 0,
      featured: String(data.featured).toLowerCase() === 'true',
      page: `p/${slug}.html`,
      ...(variants.length > 1 ? { variants } : {})
    });
  });

  works.sort((a, b) =>
    (Number(b.featured) - Number(a.featured)) ||
    (b.dateSort || '').localeCompare(a.dateSort || '') ||
    (Number(b.span === 'big') - Number(a.span === 'big')) ||
    a.slug.localeCompare(b.slug)
  );
  works.forEach((w, i) => {
    w.id = i + 1;
    delete w.dateSort;
  });

  // data/works.json 出力
  fs.writeFileSync(path.join(DATA_DIR, 'works.json'), JSON.stringify(works, null, 2), 'utf-8');

  // コレクションページ生成
  const cssVersion = getCssVersion();
  collections.forEach(col => {
    const colWorks = works.filter(w => w.collection === col.slug);
    fs.writeFileSync(
      path.join(COLLECTIONS_DIR, `${col.slug}.html`),
      renderCollectionPage(col, collections, colWorks, config, cssVersion),
      'utf-8'
    );
  });

  // 個別作品ページ生成
  works.forEach((w, i) => {
    const prevWork = i > 0 ? works[i - 1] : null;
    const nextWork = i < works.length - 1 ? works[i + 1] : null;
    const colObj = collections.find(c => c.slug === w.collection) || null;
    fs.writeFileSync(
      path.join(PAGES_DIR, `${w.slug}.html`),
      renderWorkPage(w, prevWork, nextWork, config, colObj, cssVersion),
      'utf-8'
    );
  });

  // 静的ページのマーカー同期
  const collectionsHtml = buildCollectionsGridHtml(collections, works);
  const featuredWork = works.find(w => (w.rating || 'general') === 'general') || works[0] || null;
  ['index.html', 'about.html', 'privacy.html', 'contact.html'].forEach(f => {
    const key = f === 'index.html' ? 'home' : f.replace('.html', '');
    syncStaticPage(
      f,
      config,
      key,
      f === 'index.html' ? collectionsHtml : undefined,
      f === 'index.html' ? featuredWork : undefined,
      cssVersion
    );
  });

  writeSitemapAndRobots(works, collections, config);
  writeAdsTxt(config);

  console.log(`✅ ${works.length} 件の作品 / ${collections.length} コレクションをビルドしました -> data/works.json, c/*.html, p/*.html, sitemap.xml`);
}

main();

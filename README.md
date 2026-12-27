# 宇印のイラスト帳 — 公開・運用ガイド（Cloudflare Pages + AdSense）

全年齢向け・オリジナルイラスト専用の静的ギャラリーサイトです。  
Cloudflare Pages での高速配信と Google AdSense 審査を見据えて、以下を組み込んでいます。

- 元PNGを軽量な **WebP（表示用＋サムネイル）** に変換し、EXIF / ComfyUI メタデータを自動除去する `import_work.py`
- 全年齢向け（`general`）と水着・セクシー衣装（`swimsuit`）をタブ＆個別ページ単位で分離
- **AdSense 審査用ページと代替広告（忍者AdMax・アフィリエイト等）の自動出し分け**（`swimsuit` ページには AdSense を出力しない安全設計）
- Patreon 制作支援バナーを `site.config.json` から一括表示
- 作品ごとの静的HTMLページ（`p/<slug>.html`）と `sitemap.xml` を自動生成する `build.js`（Node標準機能のみ）
- サイト設定・広告ID・連絡先を1か所で管理できる `site.config.json`
- プライバシーポリシー（`privacy.html`）・プロフィール（`about.html`）・お問い合わせ（`contact.html`）

## ファイル構成

```text
homepage/
├── index.html                  # トップ＆ギャラリー一覧
├── about.html                  # 運営者・オリジナルキャラ紹介
├── privacy.html                # プライバシーポリシー・免責事項（AdSense必須）
├── contact.html                # お問い合わせページ
├── site.config.json            # サイトURL・連絡先・AdSense ID の一元管理
├── build.js                    # ビルドスクリプト（data/works.json, p/*.html, sitemap.xml 等を生成）
├── import_work.py              # 元画像→軽量WebP変換＋works/ 取り込み（Python + Pillow）
├── _headers                    # Cloudflare Pages 用セキュリティ・キャッシュ設定
├── robots.txt                  # クローラー案内（build.js が自動更新）
├── ads.txt                     # AdSense 認証ファイル（adsenseClient 設定後に自動生成）
├── assets/style.css            # 共通デザイン
├── works/                      # 公開用 WebP と .md（Git管理対象）
├── data/works.json             # build.js が自動生成
├── p/*.html                    # build.js が自動生成する個別作品ページ
└── .github/workflows/deploy.yml # GitHub Pages でも使う場合のワークフロー
```

---

## 1. 作品を追加する手順

`homepage/` フォルダ内で `import_work.py` を実行します（`--build` を付けると続けて `node build.js` も走ります）。

```powershell
python -I import_work.py "..\オリジナル\01.ユズハ\ファイル名.png" `
  --title "春のユズハ" `
  --note "柔らかな逆光と髪の揺れを意識して仕上げました。" `
  --tags "ユズハ, オリジナル, 春" `
  --build
```

### 主なオプション
- `--rating general` / `swimsuit`: 全年齢向け / 水着・セクシー衣装の区分（省略時は `general`）
- `--featured`: トップのメインビジュアルに固定
- `--slug my-work-01`: URL用の英数字ファイル名（省略時は自動生成）
- `--span wide` / `tall` / `big`: トップのギャラリーで大きめに表示
- `--dry-run`: 書き込まずに動作だけ確認
- `--date 2026-12-28`: 制作日（同名の `.md` があれば自動で引き継ぎます）

> **運用方法**  
> `G:\マイドライブ\データベース\創作\投稿イラスト\オリジナル\` に新しい完成画像を追加したタイミングで、チャットで「新しいイラストを追加して」と依頼していただければ、目視で区分（全年齢 / 水着・セクシー）と制作メモを整えて WebP 変換・ビルドまでまとめて行います。

> **安全ガードについて**  
> パスやファイル名に `[patoron限定]`・`R-18`・`エロ` 等が含まれる場合は自動停止します。水着・露出系の作品を載せるときは `--rating swimsuit` を付けることで、AdSense 非表示の区分に安全に取り込めます。

---

## 2. ローカルで確認する

`index.html` を直接ダブルクリックすると `fetch()` が制限されるため、簡易サーバー経由で開きます。

```powershell
cd "G:\マイドライブ\データベース\創作\投稿イラスト\homepage"
node build.js
python -m http.server 8000
```

ブラウザで `http://localhost:8000` を開いて確認してください。

---

## 3. Cloudflare Pages で公開する（おすすめ）

1. **GitHub にこの `homepage/` の中身だけの専用リポジトリを作成**して push します  
   （※親フォルダの `投稿イラスト/` 全体は 18GB あるので、**必ず `homepage/` だけ**を別リポジトリにしてください）
2. Cloudflare ダッシュボード → **Workers & Pages** → **Create** → **Pages** → **Connect to Git** でリポジトリを選択
3. ビルド設定:
   - **Framework preset**: `None`
   - **Build command**: `node build.js`
   - **Build output directory**: `.`（または空欄）
4. デプロイ完了後、`.pages.dev` の URL が発行されます。
5. **独自ドメインの接続**（AdSense 審査に必須級）:
   - Cloudflare Registrar 等で年1,000〜1,500円程度のドメインを取得
   - Pages プロジェクト → **Custom domains** から接続
   - `site.config.json` の `"siteUrl"` を `https://あなたのドメイン` に書き換えて push

---

## 4. Google AdSense 申請〜広告表示までの流れ

### 申請前チェックリスト
- [ ] 独自ドメインで公開済み（`site.config.json` の `siteUrl` を更新済み）
- [ ] **全年齢向け・オリジナル作品が最低 15〜20 点以上**公開されている
- [ ] 各作品に制作メモ（テキスト）がしっかり書かれている
- [ ] `site.config.json` に `contactFormUrl`（Googleフォーム等）または `contactEmail` を設定済み
- [ ] Google Search Console に `sitemap.xml` を送信し、数週間ほど運用している
- [ ] 既存の `homepage/` 直下にある仮PNG・`001-sample.md` など不要ファイルを整理済み（`.gitignore` により元PNGはGitに入りません）

### 審査通過後
1. Google AdSense でサイトを追加し、表示される `ca-pub-XXXXXXXXXXXX` を取得
2. ディスプレイ広告ユニット（レスポンシブ）を作成し、スロットID（`top` / `mid` / `work`）をメモ
3. `site.config.json` を編集:
   ```json
   "adsenseClient": "ca-pub-0000000000000000",
   "adsenseSlots": {
     "top": "1234567890",
     "mid": "2345678901",
     "work": "3456789012"
   }
   ```
4. `node build.js` を実行して push すると、以下がすべて自動で反映されます:
   - 全HTMLの `<head>` に AdSense スクリプト挿入
   - トップページ上部・下部・個別作品ページ下部に広告ユニット挿入
   - ルートの `ads.txt` を自動生成

> **代替広告（忍者AdMax・アフィリエイト等）の併用**  
> AdSense の審査前、または「水着・セクシー衣装」ページ向けの収益化には、`site.config.json` の `altAdHtml` に広告タグ HTML を貼り付けるだけで反映されます:
> ```json
> "altAdHtml": {
>   "top": "",
>   "mid": "",
>   "work": "",
>   "sensitive": "<ここに忍者AdMaxやアフィリエイトのタグ>"
> }
> ```
> `rating: swimsuit` の個別ページには `adsenseClient` を設定していても AdSense スクリプトを読み込まず、`altAdHtml.sensitive` のみ出力する安全設計です。

> **補足**: `adsenseClient` と `altAdHtml` が空の間は、見栄えを損なわないよう広告枠は非表示になります。

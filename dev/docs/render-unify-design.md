# エディタの描き方を保存HTMLと1つにする(設計)

- 状態: ① は実装済み(v314。ブランチ `render-unify-1`)。② は実装済み(v315〜v316。ブランチ `render-unify-2`。§6 の頭の「実装」の注と §6.10。②-6 の残りは v318 で済み)。③ は前半(§7.2 の順 1〜4)が v317、後半(5〜9)と②-6 の残りが v318 で実装済み(ブランチ `render-unify-3`。§7 の頭の「実装」の注。8・9 は値だけ。下の注)。Issue #287 の方針(2026-10-29 にユーザーと決めた。下の §2)にもとづく。
- 依頼: Issue #287 の方針(決定済み)にもとづく設計を書く。
- 読む人: この計画で実装するセッション、レビューするユーザー。決めてほしいことは §9 に並べた。
- 調べた所: main e02dfb7(build v313)。行番号はこの時点のもの。「未確認」と書いたものは、コードを読んだだけで動かしていない。
- 関係: Issue #287(本体)・#268(二重の作りの洗い出し)、DESIGN_PRINCIPLES P28、HANDOVER §4.45・§4.57〜§4.68、docs/format-2.0-design.md。

---

## 0. 要点

| 段 | 何をするか | 一言の理由 |
|---|---|---|
| ① 共通の準備 | 文の中の部品(参照・日付・色・インラインコード・数式・リンク)を、**エディタと保存HTMLで同じ HTML** にする(エディタは `contenteditable=false`・`title` などを外から足すだけ)。保存HTMLの CSS を `:where(.doc-body)` の下へ絞り、エディタの道具に当たらないようにする | どの段でも、ブロックをまたぐ選択・コピーで部品の情報が落ちないことが前提。CSS を絞らないと、③ でエディタに保存HTMLの CSS を入れられない |
| ② 木にする | **アプリの中の文書を 2.0 の manifest と同じ木**(`children`・`extraIndent`・`columns` のブロック)にし、**画面(DOM)も木**にする。平らな並びは「木を前から順に読んだ見え方」として、読むだけに残す | トグル・段組み・番号の続き方・保存形式 2.0 は木の考え方。平らな作りの利点は作りやすさだけ(ユーザー)。② の間、保存HTMLは1バイトも変えない(安全網) |
| ③ 中身を1つに | 種類ごとに、触っていないブロックを保存HTMLと同じ関数(`renderPortableBlock`)で描き、エディタ専用の閲覧の HTML・CSS を消す。文字のブロックは描いたものをそのまま編集、形の大きく違うものは入れ替えるか道具を外に重ねる | 二重の作りそのものを無くす(#287 の目的)。最後は「合わせない種類」を作らない |

- ブランチは段ごとに1本(`render-unify-1`・`-2`・`-3`)。段の終わりにユーザーが品質を見てマージを決める。
- 保存形式の版は上げない(manifest は変わらない)。2.0.0 の公開とは関係させない。

---

## 1. 目的

エディタ(app.js が DOM を組み立てる + style.css)と保存HTML(document-format.js が文字列を組み立てる + document-style.js)が、同じ部品を
**2回作っている**。片方だけ直すとずれる(#268 の洗い出しで、見た目のずれ 10 件・二重の作り 10 件以上)。ずれを見つけて直すのではなく、
**二重の作りそのものを無くす**(ユーザー指示 2026-10-29「毎回直すのは嫌だ。仕組みそのもので本質的に改善したい」)。

調べた結果(2026-10-29。機能見本 + 補いの文書で、種類ごとにエディタの行と `renderPortableBlocks` の出力を比べた):
- 文字のブロックの中身は、すでに保存HTMLとほぼ同じ文字列(段落 97/98・見出し 58/58・リスト・ToDo・引用・呼び出し・トグルは全部)。違いは外の入れ物と、
  番号・印の置き場所。
- 文の中の部品は作り方が違う(参照: エディタ `span[data-ref]`、保存 `a[href]`。日付: `span[data-date]` と `time[datetime]`。色: `style="color: rgb(…)"` と
  `class="c-red"`。コード: `data-code` の有無)。保存HTMLの形のままでは、またぐ選択・コピーで参照の id などが落ちる。
- トグル・字下げ・段組みの違いの根は、エディタが「平らな並び + 字下げの数」、保存HTMLと保存形式 2.0 が「木」であること。
- 速さ(3,000 ブロック): エディタの描画 0.35〜0.42 秒(2 フレームで 0.46〜0.53 秒)、保存HTMLの関数 0.03〜0.05 秒(DOM に入れて組むまで約 0.06 秒)。

---

## 2. 決まっていること(Issue #287 のコメント 2026-10-29)

1. 文字のブロックは、保存HTMLと同じ関数で描いたものを**そのまま編集する(入れ替えない)**。閲覧と編集で形が大きく違うもの(表・添付・グラフ・
   トグルの開閉)は、入れ替えるか、編集の道具を外に重ねる。最後は「合わせない種類」を作らない。
2. **エディタも木にする**。画面(DOM)だけでなく、アプリの中のデータも木にする(ユーザー「木構造で行く方針にしよう」)。
3. 順番: ① 共通の準備 → ② 木にする → ③ 種類ごとに中身を1つにする。
4. ブランチは段ごとに1本。段の終わりに品質を見てマージを判断する。
5. 今ずれている見た目(#268 の A〜J)は、種類を移すたびに画像を並べて選んでもらう。
6. 見出しの番号は、保存HTMLでは今のまま文字で持つ(エディタ側で本文として扱わない)。
7. 保存形式の版は上げない(manifest は変わらない)。2.0.0 の公開とは関係させない。

---

## 3. 前提(変えないもの)

- **P1**: 保存HTMLは JS なしで読める。トグルは `<details>`、表のグループは checkbox と `:has`。この組みは保存HTMLだけのもの(§7.1)。
- **P4・P10・P12**: 文の中の数式・コードは「普通の文字 + 区切り」。触っている所は素の文字。ブラウザの編集の動きを上書きしない。日本語入力は第一級。
- **P11**: 編集している本文(編集の芯。§7.1)の中に飾りを入れない。触っていないブロックは保存HTMLと同じ要素を持ってよい(P28)。
- **P16**: 親子は意味のある構造。操作は部分木で。② はこれを、データと DOM の形そのもので表す。
- **P25**: 対になる概念は同じ関数へ。② の木の操作は1か所(§6.2)に置き、すべての入口が使う。
- **P27**: 位置は途中の変化に動じない形で覚える。行を動かしてもキャレットは「ブロックの id + 文字数」で戻す。
- **P28**: 描き方は1つ。エディタ = 閲覧版 + 編集の層。分けるのは種類ではなく状態。
- **保存形式 2.0**(docs/format-2.0-design.md): manifest の形・版は変えない。CLAUDE.md の「必ず守ること」5 の内部の識別子(形式名・クリップボードの形式名・
  localStorage のキーなど)も変えない。
- 字下げの決まり(#139・2.0 の §4.3): 0〜20 段、飛ばしは許す(`extraIndent`)、兄弟の深さは前の兄弟より深くしない。Tab は「そのブロックだけ」
  (v211 のユーザー決定。閉じたトグルは子ごと)。番号の続き方は 2.0 の §4.4。

---

## 4. 不採用の案

### 4.1 HANDOVER §4.57 で不採用にしたもの(2026-10-27〜28 ユーザーと決めた)

- ProseMirror などへの作り替え: 既存の編集の決まり(チップ・表・IME。P4・P10・P12)を作り直すことになり、得るものより壊すものが大きい。
- 保存HTMLを開くたびに JS で描き直すだけにする: JS なしで読めない(P1)。
- 1つの定義から2つの実装を変換で作る: 組み立ての手順(ビルド)が増える(P24)。
- Mermaid を自前で作る: 大きすぎる。

### 4.2 案ア(触っていないブロックは閲覧の形、触ったら編集の形へ全部入れ替える)を、文字のブロックで採らない理由

#287 の本文の最初の案は、コードブロック(v300)と同じく「触ったら入れ替える」を全種類へ広げるものだった。文字のブロックでは採らない:

| 観点 | 入れ替える(案ア) | そのまま編集する(採った案) |
|---|---|---|
| 中身の違い | 文字のブロックの中身は、すでに保存HTMLとほぼ同じ文字列(§1)。入れ替えても DOM はほぼ同じものに替わるだけ | 違いは部品(①)と外の入れ物(②)で、どちらも直せる |
| またぐ選択 | ドラッグで選んでいる間、選択の両端のブロックが「触っている」になり、入れ替えるとブラウザが掴んでいた節が消えて選択が切れる(コードで実際に起きた。§4.57)。またぐ選択・全選択・Shift+クリック・矩形選択のすべてで、入れ替えの時機を合わせる必要がある | 入れ替えないので、選択は今の静的選択モードのまま動く |
| 日本語入力・↑↓・Enter・Backspace | ブロックを移るたびに2回(戻す・入る)入れ替わる。キャレットを文字数で移し直すが、変換中・連続のキー入力で取りこぼしやすい | 移るのはフォーカスだけ |
| 速さ | 押すたびにブロック1つを描き直す(大きいコードで 0.2→0.45 秒になった前例) | 何もしない |
| 二重が残るか | 入れ替える2つの形(閲覧・編集)を両方持つ = 二重が形を変えて残る | 1つの形 |

→ 文字のブロックは「保存HTMLと同じ関数で描いたものに、編集の層(属性・道具)を足す」だけにする。入れ替えは、閲覧と編集で形がほんとうに違うもの
(コード・数式・グラフ・Mermaid のソース、表、トグルの開閉)に限る。

### 4.3 保存形式 2.0 の設計 §4.2(案 B: エディタの中は平らなまま、境目で変換)を改める理由

2.0 の設計では、エディタの作り直しを避けるため、中は平らな並びのまま境目で変換した(案 B)。今回、ユーザーが木を選んだ(§2 の 2)。理由:
- 平らな並びの利点は作りやすさ(行の挿入・削除が配列の添字で済む)だけ。トグル・段組み・番号の続き方・保存形式 2.0 は木の考え方で、平らな並びでは
  「子」と「続きの切れ目」を読み解く処理(`blockTreeOf`・`columnRun`・`subtreeCountOf`)が、エディタ・保存HTML・2.0 の境目のそれぞれに要る。
- ③ で画面を保存HTMLと同じ描き方にするとき、保存HTMLは木(トグルの `<details>` の中に子、段組みの列の中に子)なので、エディタの DOM も木でないと
  組みが合わない(P28 の表の 9「組みが違う」の根)。
- 2.0 の境目(`innerOfFormat2`・`format2BlocksOf`)の木 ⇄ 平らの変換がほぼ消え、manifest の木とアプリの中の木が同じ形になる。

---

## 5. ① 共通の準備(詳細設計)

ブランチ `render-unify-1`。**画面の見た目・保存HTMLの見た目は変えない**(変わるのは HTML の属性と CSS の書き方だけ)。

> 実装(v314。HANDOVER §4.69): 設計から変えた所 — §5.7 の 1 と 3 は分けられず1つのコミットにした。書式バーの色を当てる前にクラスを style へ戻す
> (`paletteClassesToStyle`。クラスの上ではブラウザが色を外せない)を足した。CSS の見張りの許す一覧に印刷の改ページの規則の `img`・`figure` を足した。
> 本文の外が受けていた性質は、目次の li・ul、ページの帯・見出しの位置・拡大表示の button、拡大表示のグラフの写しだった。書式の無い段落の文中のコードにも
> `data-code` を付けた(`renderInlineMarkdown`)。§5.6 の `savedLookUnchangedByScope` は全テストに入れず `tests/scope-compare.mjs` にした。

### 5.1 今の違い(部品ごと)

| 部品 | エディタ(`editorInlineMarks`・`createFigureRef` など。app.js) | 保存HTML(`exportInlineMarks`・`paletteClassesInHtml`。document-format.js) |
|---|---|---|
| 図表・見出しへの参照 | `<span class="figure-ref" contenteditable="false" data-ref="h1" title="クリックで…">見出し1</span>` | `<a class="figure-ref" href="#block-h1">見出し1</a>` |
| ブロックへのリンク | `<span class="figure-ref is-block" … data-ref="q1" data-ref-kind="block">` | `<a class="figure-ref is-block" href="#block-q1">` |
| ページへのリンク | `<span class="figure-ref is-page" … data-ref="P2">` | `<a class="figure-ref is-page" href="#page-P2">` |
| 行き先の無い参照 | `<span class="figure-ref is-missing" …>参照先なし</span>` | `<span class="figure-ref is-missing">参照先なし</span>` |
| 日付 | `<span class="date-mention" contenteditable="false" data-date="2026-10-30" title="…">` | `<time class="date-mention" datetime="2026-10-30">` |
| 色 | `<span style="color: rgb(212, 76, 71);">`(execCommand の値のまま) | パレットの色は `<span class="c-red">`、自由な色は `<span style="color:#010203">` |
| インラインコード | `<code class="inline-code" contenteditable="false" spellcheck="false" data-code="a+b">` | `<code class="inline-code">`(`data-code` なし) |
| インライン数式 | `<span class="inline-math" contenteditable="false" spellcheck="false" data-tex="x^2">MathML</span>` | `<span class="inline-math" data-tex="x^2">MathML</span>` |
| リンク | `<a href="…">` | `<a class="doc-link" href="…" target="_blank" rel="noopener noreferrer">` |

困ること: 保存HTMLの形から参照の id・種類を戻すには href を読み解く必要があり、コードは `data-code` が無いと中身の文字(表示)から読むしかない。
③ で触っていないブロックを保存HTMLの形で描くと、そこからのコピー・またぐ選択の削除で、この違いがそのまま情報の落ちになる。

### 5.2 1つの形

**正の形 = 保存HTMLの形に、読み戻しに要る属性を足したもの**。エディタも保存HTMLも同じ文字列を出す。

| 部品 | 1つの形 |
|---|---|
| 参照(図表・見出し) | `<a class="figure-ref" href="#block-h1" data-ref="h1">見出し1</a>` |
| ブロックへのリンク | `<a class="figure-ref is-block" href="#block-q1" data-ref="q1" data-ref-kind="block">引用</a>` |
| ページへのリンク | `<a class="figure-ref is-page" href="#page-P2" data-ref="P2">子ページ</a>` |
| 行き先の無い参照 | `<span class="figure-ref is-missing" data-ref="x9">参照先なし</span>`(リンクにしない) |
| 日付 | `<time class="date-mention" datetime="2026-10-30">2026年10月30日</time>`(正は `datetime`。`data-date` は読むだけ残す: 古いタブ・外から貼った HTML) |
| 色 | パレットの色は `class="c-<名前>"`・`class="bg-<名前>"`、自由な色は `style="color:#rrggbb"`・`style="background-color:#rrggbb"`(今の保存HTMLの形) |
| インラインコード | `<code class="inline-code" data-code="a+b">a+b</code>` |
| インライン数式 | `<span class="inline-math" data-tex="x^2">MathML</span>`(変換できない数式は `math-error` と `$$…$$` の文字。今と同じ) |
| リンク | `<a class="doc-link" href="…" target="_blank" rel="noopener noreferrer">` |

- **エディタが外から足すもの(編集の層)**: 参照・日付・コード・数式に `contenteditable="false"`、コード・数式に `spellcheck="false"`、参照・日付に `title`(押したときの
  案内)。足すのは1つの関数 `decorateInlineForEditing(root)`(app.js)だけで、行を描くとき・チップを見せ替えたときに通す。
- 足したものは読み直しで捨てる(無害化が印を作り直すとき、属性は形の表の分しか書かない)。だから `block.html` には入らない(今は
  `contenteditable="false"` などが `block.html` に入っている)。
- アプリの中の `block.html` も、この1つの形にする(今は execCommand の `rgb()` の色などが残る)。

### 5.3 無害化・読み直しの直し

| 関数 | 今 | 直すこと |
|---|---|---|
| `fmt.sanitizeInlineHtml(html, marks)` | 印の作り直しを使う側が `marks` で渡す(エディタ用と保存用の2組) | **`marks` を1組にする**(`inlineMarks`)。参照は `activeRefTargets`(描き直し・書き出しの間の行き先)で番号・錨・`is-page` などを付ける(エディタの描き直しも `renderMemo.targets` を渡す)。色は `paletteClassesInHtml` の整えを中に取り込む(パレットの色はクラス、ほかは `#rrggbb`)。残す属性に `class="c-…/bg-…"`・`datetime` を足す。**同じ入力を2回通しても同じ**(冪等)にする |
| `paletteClassesInHtml` | 書き出しのときだけ通す | 上に吸収して消す(`renderInlineContent` は `sanitizeInlineHtml` だけ) |
| `serializeInlineHtml(node)`(app.js) | `sanitizeInlineHtml(node.innerHTML)`(エディタの印) | そのまま(1組の印で作り直す)。編集中の DOM に execCommand の `<font>`・`rgb()` があっても、ここで1つの形になる |
| `serializeInlineMarkdown(node)`(app.js) | 子をたどって text を作る。参照・日付は中の文字 | `a.figure-ref`・`time.date-mention` も今と同じく中の文字(変わらない)。`a.doc-link` を印として読まない(今と同じ) |
| `fmt.format2TextOfInlineHtml` | `style` の色を読んでパレットの名前へ | `class="c-…/bg-…"` も読む(どちらからも同じ区切り)。`time[datetime]`・`a[data-ref]` を部品として読む |
| `fmt.inlineOfFormat2Text` | 区切り → エディタの html(`style` の色) | 1つの形(クラス)で書く |
| `createFigureRef`・`paintFigureRef`・`createDateMention`・`createInlineCode`・`createInlineMath`(app.js) | エディタの形を自前で組む | 1つの形の関数(fmt。保存HTMLの書き出しと同じ)を呼び、`decorateInlineForEditing` を通すだけにする。参照の番号の付け直し(`paintFigureRef`)は同じ関数の部分を呼ぶ |
| 日付・参照を読む所(app.js `dataset.date` 5 か所・`data-ref` 11 か所) | `span` と `data-date` が前提 | 読む関数を1つにする(`dateOfMention(el)`: `datetime` か `data-date`)。参照は `data-ref` のまま |
| リンクを扱う所(app.js `closest("a")`・`nodeName === "A"` など 6 か所。リンクの小窓・外す・書式のクリア) | `a` はみな人が付けたリンク | **`a.figure-ref` を除く**(1つの判定 `isUserLink(el)`)。参照の印をリンクの小窓で外せてはいけない |

- 色の読み取り(書式バーの色の印・`syncColorPickersFromSelection` など、`style.color` を読む 16 か所)は、**計算した色(computed style)** を読むようにする
  (クラスでも style でも同じ値になる)。エディタにもパレットの色のクラスの CSS(`paletteColorCss` の全色)を入れる(document-style.js の SHARED_CSS に移す)。
- execCommand(`foreColor`・`hiliteColor`)が作る `<font>`・`rgb()` は、編集の途中には残ってよい。打鍵のたびの同期(`syncEditableBlock`)で1つの形になる。
  **未確認**: 打鍵のたびに色の span を作り直して、キャレットが動かないか。動くなら、同期では文字だけ読み、1つの形にするのは描き直しのときにする。

### 5.4 保存HTMLの変化

- 見た目: 変わらない(CSS の値・要素の種類を変えない)。
- 中身(文字列): 参照に `data-ref`(・`data-ref-kind`)、インラインコードに `data-code` が増える。黄金ハッシュ(portablePagesSuite)を直す。
- manifest: 変わらない(区切りの形は同じ。format2Suite・format2CoverageSuite が見張る)。
- うれしいこと: 保存HTMLをブラウザで開いてコピーし、エディタへ貼ると、参照・コードが印のまま戻る(今は文字になる)。

### 5.5 CSS の絞り方

今の PORTABLE_BASE_CSS(document-style.js:226)は、`body`・`main`・`h1`・`p`・`li`・`ul`・`pre`・`hr`・`button`・`table.doc-table`… の**要素名の規則**で書かれている。
そのままエディタに入れると、つまみ・メニュー・入力欄(`button`・`input`・`div`)にも当たる(#268 の A: 保存HTMLの全 button の規則で、Download が青地になる)。

- 規則を3つに分ける:
  1. **本文の部品**(段落・見出し・リスト・トグル・番号・ToDo・引用・呼び出し・表・題名・グラフの枠・添付・目次・段組み・字下げ・参照・リンク・`.meta` など):
     **`:where(.doc-body) <今のセレクタ>`** に書き換える。`:where()` は詳細度 0 なので、保存HTMLの規則どうしの勝ち負けは変わらない。保存HTMLは本文の入れ物
     (今の `<main>`)に `class="doc-body"` を付ける。エディタは ③ で、移した種類の描いた中身の入れ物に付ける(① では付けない = エディタの見た目は変わらない)。
  2. **頁の枠**(`body`・`main`・ページの題名の `h1`・`.status`・印刷の頁の決まり): 保存HTMLだけ。今のまま(エディタには入れない)。
  3. **要素名だけの広い規則のうち、道具に当たるもの**: `button{…}` は `:where(.doc-body) .attachment button, :where(.doc-body) .image-attachment button`
     (本文の中の button は添付の Download だけ — **未確認**、① で数える。本文の外の button(ページの帯・見出しの位置・拡大表示の道具)が今この規則から
     受けている性質(`font`・`cursor` など)は、それぞれの規則へ移す。漏れは §5.6 の計算値の比べで見つける)。
- 見張り(静的): **`:where(.doc-body)` の下の規則のうち、最後の部分が要素名だけのもの**は、許した一覧(`p`・`li`・`ul`・`h2`〜`h6`・`pre`・`hr`・`table` の中・
  `details`・`summary`・`time`・`code`)に限る(`button`・`input`・`div`・`span`・`svg`・`img`・`a` だけの規則を書いたら落ちる)。エディタの道具がこれらの要素を
  本文の入れ物の中で使わないことは、③ の見張り (b) で見る。
- 同じ値の二重(#268 の E〜I の一部): ① では値を動かさない(見た目を変えない段にする)。

### 5.6 見張り(テスト)

| 名前(案) | 見ること |
|---|---|
| `inlinePartsSameInEditorAndSaved` | 全部の部品を持つ段落(機能見本の `b-inline` と補い)で、エディタの行の中身から編集の層の属性(`contenteditable`・`spellcheck`・`title`)を外した HTML が、保存HTMLの段落の中身と**同じ文字列** |
| `inlineSanitizeIdempotent` | `sanitizeInlineHtml` を2回通しても同じ。execCommand の `<font color>`・`rgb()`・`style` のパレットの色が、1つの形(クラス)になる |
| `crossSelectCopyKeepsParts` | 部品を含む2つのブロックをまたいで選び、コピー → 貼り付け・切り取り → Undo で、参照の行き先・ブロックへのリンク・日付・色(パレット・自由)・コード・数式が残る |
| `savedHtmlPartsReadBack` | 保存HTMLをブラウザで開いて本文をコピーし、エディタへ貼ると、参照・日付・コードが印のまま入る |
| `userLinkSkipsFigureRef` | 参照の上でリンクの小窓が出ない・「リンクを外す」で参照が消えない |
| `savedLookUnchangedByScope`(① の PR だけで一度) | 機能見本(日・英)の保存HTMLの**全要素の計算値**が、CSS を絞る前と後で同じ(1280px・800px)。前の CSS は git の main から読む |
| `portableCssScoped`(静的) | §5.5 の見張り |
| 既存 | format2Suite・format2CoverageSuite(manifest が変わらない)、文の中のチップ・日付・参照・リンク・色のスイート、IME のスイート |

### 5.7 進め方(コミットの単位)

1. 1つの形の関数(fmt)と `decorateInlineForEditing`、`sanitizeInlineHtml` の印を1組に(+ 冪等のテスト)。
2. 色をクラスへ(無害化に取り込み、エディタにパレットの CSS、色の読み取りを計算値へ)。
3. 参照を `a`・日付を `time` に(読む所・リンクの判定を1つの関数へ)。
4. CSS を絞る(機械的な書き換え + 計算値の比べ + 静的な見張り)。
5. 黄金ハッシュ・文書(HANDOVER §4.57 の表・新しい節、CHANGELOG、FEATURE_TEST_CHECKLIST)。

---

## 6. ② 木にする(詳細設計。いちばん大事)

ブランチ `render-unify-2`。**挙動は変えない**(操作の結果・キャレットの位置・Undo の手数・保存HTML・manifest は今と同じ)。変わるのは中の形だけ。

> 実装(v315〜v316。HANDOVER §4.70): 済んだもの — ②-0(網羅のテスト treeOpsSuite と速さ・行の位置の基準)、②-1〜②-3(木の核・中の文書を木に・Undo の控え)、
> ②-4(画面を木に)、②-5(読む所を木の索引から。v316)、②-6 の一部(保存HTMLは木から作る記録を読む。v316)、②-7(文書)、②-8(木の上で直に書く核。v316)。
> **どこまで済んだか(v316 の時点)**: 構造を書く入口はすべて核(`fmt.editTree`)を通る。ページを丸ごと平らにする橋(`editableBlocks`・`commitStructure`)と、
> ブロックの読むだけの写し(`indent` など。`flatViewOf`)は消した。残りは ②-6 の木を直にたどる書き方(下の最後の項)と ③。設計から変えた所:
> - **核は「窓」で書く**(§6.2 の「平らに見て今と同じ計算をし、木へ戻す」を、手の届く所だけに絞ったもの)。`editTree(index, anchor, edit)` は、操作するブロック
>   (複数でもよい)を含むいちばん深い兄弟の並びの一続き(前の兄弟から)だけを前から順の記録にし、edit が平らな並びと同じ計算で記録を書き換え、
>   決まりを通して木へ戻す。列の並びの中なら段組みの段へ、書いた結果が親の外へ出るなら親の段へ上がって計算し直し、後ろの兄弟は窓の一番浅い
>   ブロックより深いものだけ足す。これで結果はページ全体を平らにして書いたときと必ず同じ(乱数の比べ合わせ `treeCoreEditSameAsFlat`)で、手間は窓の
>   大きさに比例する。§6.2 の `insertAt`・`removeSubtree`・`moveSubtree`・`shiftDepth` は、この核の上の `insertRecordsAt`(place の形)・
>   `removeSubtrees`・`spliceFlat`・`shiftBlockDepths` などとして app.js・fmt にある。
> - 索引(§6.2)は `treeIndexOf`(`flat`・`entries`・`groups`)。`visible` は `visibleBlocksOf`。
> - 画面の字下げは入れ子の余白ではなく、今までどおり行の `--indent`(入れ物の余白で表すと、トグルの中の段組みの幅が縮んで列の位置が変わる)。
>   入れ物の印は `data-node`(`data-id` は行・本文だけ。種類なしの `[data-id]` の探し方が入れ物に当たらないように)。Tab で行は作り直す(今と同じ)。
> - Undo の控えは「前から順の平らな形の文字列(印つき)」のまま(§6.5 の「形の文字列」にはしていない。中身は同じことを表し、戻すのは `treeOfRecords`)。
> - **②-6 は一部だけ**: `renderPortableBlockSequence` は木から作る前から順の記録を読む(出力は同じ)。木を直にたどる書き方には替えていない
>   (字下げの入れ物の出し方と、トグルの外の段組みを一番上の段へ出す決まりが字下げの数で書かれていて、1バイトも変えずに移すのは危険が大きい。③ で一緒に)。
> - 移す間にテストを直す所は `tests/lib.mjs` の1つの変換ではなく、テストの読み込み(`parsePortableHtml`・`documentOf`)を `fmt.flatDocumentOf` で包んだ
>   (118 か所。機械的)。平らな字下げで書いたテストの文書は、境目(`buildPortableHtml` など)がそのまま受ける(平らな並びは欄から読む)。

### 6.1 アプリの中のデータの形

**manifest の木 = アプリの中の木**。構造の欄は 2.0 と同じ:

```jsonc
// page.blocks は一番上の段の並び(2.0 の pages[].blocks と同じ)
{ "id": "l1", "type": "bullet", "text": "…", "html": "…", "children": [
    { "id": "l2", "type": "bullet", "text": "…" },
    { "id": "l4", "type": "bullet", "text": "…", "extraIndent": 2 }
] }
{ "id": "cols1", "type": "columns", "columns": [
    { "width": 1, "blocks": [ { "id": "colL", "type": "paragraph", "text": "左" } ] },
    { "width": 2, "blocks": [ … ] }
] }
```

- **無くなる欄**: `indent`・`columnGroup`・`columnIndex`・`columnWidth`(と、それをそろえる `normalizeColumnLayouts` の幅の写し)。段組みの組の id は
  `columns` のブロックの id(今の `columnGroup` の値)。列の幅は列に1つ。
- **`columns` のブロック**は構造だけの節(文字・色を持たない。選択・つまみの対象にしない。今の段組みと同じ扱い)。子(`children`)は持たない。
- 残る違い(②では直さない):

  | 欄 | アプリの中 | manifest | 扱い |
  |---|---|---|---|
  | 文字の書式 | `text` + `html`(① の1つの形) | `text`(区切りの並び) | 境目で変換(今と同じ)。中も区切りにするかは 2.0 の §10 の 10 のとおり別の計画 |
  | 表・添付の欄の名前 | `tableHeader`・`imageWidth`… | `headerRow`・`width`… | 境目で変換(今と同じ)。そろえるかは §9 の 2 |
  | 計算した値・描いた絵 | ブロックに `chartSvg`・`mermaidSvg` など | `derived`・本文 | 今と同じ |
  | 色 | `color`・`bgColor` | `color`・`background` | 今と同じ |
- 境目(`manifestOf`・`documentOf`)では、**木 ⇄ 平らの変換が無くなる**(`innerOfFormat2` の `flatBlocksOfTree`、`format2BlocksOf` の `blockTreeOf`)。欄の名前と
  書式の変換だけが残る。1.0 のファイル(`innerOfLegacyFormat`)・Markdown・HTML の貼り付けなど、**平らな字下げで来る入力**は、入口の1つの関数
  `fmt.treeOfFlatBlocks(blocks)`(今の `blockTreeOf` + 兄弟の深さの決まり)で木にしてから入れる。

### 6.2 索引(平らな見え方)と木の核

**構造を変えるのは木の核(document-format.js の1か所。`fmt.blockTree…`)だけ**。app.js・提案・外の書き換え・ゴミ箱・貼り付けは、みな核を呼ぶ。

- **索引**(`fmt.blockIndexOf(page)`。核が作り、構造が変わるたびに作り直す。構造の版の数 `structureSerial` で控える):
  - `flat`: 木を前から順に読んだ並び(段組みは列の順に中へ入る)。**今の平らな並びと同じ順**(前順は §4.3 の1対1の「木 → 平ら」と同じ)。
  - `entry(id)`: `{ block, parent, siblings(入っている配列), index, depth(見た目の段 = 今の indent), columns, column }`。
  - `visible`: 閉じたトグルの中を除いた `flat`(今の `visibleBlocks()`)。
- **`currentBlocks()` は `flat` を返す(読むだけ)**。今 176 か所で使っており、読むだけの所(番号・検索・目次・グラフが読む表・↑↓の隣)は**そのまま動く**。
  テストの間は `flat` を `Object.freeze` し、`currentBlocks().splice(…)` などの書き換えが残っていたら例外で止める(書き換えの洗い残しを大きな音で見つける)。
- **木の核の操作**(どれも部分木の単位。P16):
  | 操作 | 中身 |
  |---|---|
  | `place` の形 | `{ parent?, after?, columns?, column? }`(2.0 の提案・ゴミ箱の場所と同じ形)。`after` はその部分木の後ろ、`parent` は最初の子、どちらも無ければ入れ物の頭 |
  | `insertAt(page, place, nodes)` | 部分木を入れる |
  | `removeSubtree(page, id)` | 部分木ごと外す(外した場所の `place` を返す。Undo・ゴミ箱・ドラッグに使う) |
  | `removeKeepingChildren(page, id)` | 1つだけ外し、子は1段浅くして同じ場所へ(今の `removeBlockKeepingChildren`) |
  | `moveSubtree(page, id, place)` | 外して入れる(id で同じオブジェクトのまま) |
  | `shiftDepth(page, ids, delta)` | 字下げ・戻す(§6.5) |
  | `normalize(page)` | 不変条件(§6.3) |
- **字下げの数で決まっている操作は、核の中で「平らに見て今と同じ計算をし、木へ戻す」**: Tab・Shift+Tab・子を残して消す・ドラッグの深さは、今の決まりが
  字下げの数で書かれている(v211 の「そのブロックだけ」など)。核はその操作の入れ物(ページの一番上か、段組みの列)の中を `flat` + 深さで読み、今と同じ
  計算をして、`treeOfFlatBlocks` で木へ戻す。**オブジェクトは同じものを使う**(`children` の配列だけを付け替える)。§4.3 の1対1があるので、結果は今の
  平らな並びの結果と必ず同じになる(往復のテストで確かめた決まり)。1回の手間は入れ物のブロックの数に比例(3,000 で数 ms。§6.9 で測る)。
  後で木の言葉の書き方に替えてもよいが、② では挙動を変えないことを優先する。

### 6.3 不変条件(核の `normalize` が守る。今の `normalizeBlockTree` を木の上で)

1. 見た目の深さ(`depth`)は 0〜20(`MAX_INDENT`)。超えた分は切り詰める。
2. **兄弟の深さ**: 同じ親の兄弟の見た目の深さは、前の兄弟より深くしない(2.0 §4.3・HANDOVER §4.65)。木そのものはこの形も表せるが、`flat` との1対1と、
   字下げで決まっている操作(§6.2)のために守る。
3. `columns` は2〜8列、列は空でない、段組みの中に段組みは無い、`columns` は `children` を持たない。列が1つになったら外す(中身はその場へ)。
4. id は文書の中で一意(今と同じ `sanitizeStructureIds`)。
- 通すのは: 構造を変える操作の後(核の中)と、開く・貼るの入口。描くたび(今の `render()` の頭)には通さない(構造を変えるのは核だけになるので要らない)。

### 6.4 DOM の形

```html
<div id="blocks">
  <div class="block-node" data-id="l1">                 <!-- 木の節(部分木)。見た目を持たない -->
    <section class="block type-bullet" data-id="l1">…</section>   <!-- 行(今の .block。つまみ・印・本文・道具) -->
    <div class="block-children">                        <!-- 子があり、閉じたトグルでないときだけ -->
      <div class="block-node" data-id="l2"><section class="block …">…</section></div>
      <div class="block-node" data-id="l4" style="--extra-indent:2"><section class="block …">…</section></div>
    </div>
  </div>
  <div class="block-node is-columns" data-id="cols1">
    <section class="column-layout">
      <div class="layout-column"><div class="block-node" data-id="colL">…</div></div>
      …
    </section>
  </div>
</div>
```

- **行(`.block`)の中に子を入れない**(子は兄弟の `.block-children` に入れる)。理由: 行の `:hover` でつまみを出す・行への dragover・行の色の地(`block-bg`)・
  選択の印(`.selected`)・MutationObserver の「どの行が変わったか」が、今のまま行1つに効く。親の行の中に子を入れると、子にカーソルを置いただけで親の
  つまみも出る・親の地の色が子まで塗る、などを全部直すことになる。
- 字下げは入れ子で表す: `.block-children{margin-left:var(--doc-indent)}`、飛ばした段は `.block-node{margin-left:calc(var(--extra-indent,0) * var(--doc-indent))}`。
  今の `--indent`(style.css の1規則)と `data-indent` は消す。**行の左の位置は今と1px も変えない**(見張り: 機能見本の全行の左端の位置を前後で比べる)。
- 閉じたトグルの子は描かない(今と同じ。`.block-children` を作らない)。開くと描く。
- 段組みは `columns` の節が1つの `.block-node`。中の列 `.layout-column` に子の `.block-node` が入る(今の `.column-layout` の中の組みと同じクラスを使う)。
- `#blocks` の静的選択モード(入れ物を contenteditable にする)は今のまま。`.block-node`・`.block-children` は編集の要素を持たないので、選択の範囲は文書の順
  (= 前順 = 今の並び)で両端の行を読める。

### 6.5 各操作を木でどう作るか

| 操作 | 今(平ら) | 木で |
|---|---|---|
| **字下げ・戻す**(Tab・Shift+Tab。`changeBlockIndent`・`tabIndentShift`・`indentRange`) | そのブロックの `indent` を ±1(閉じたトグルは部分木ごと)。下の子は動かない | 核の `shiftDepth`(§6.2 の平らに見る計算)。たとえば子を持つ X を Tab すると、X は前の兄弟の最後の子になり、X の子は X の後ろの兄弟になる(今の字下げの結果と同じ)。前の兄弟が無ければ `extraIndent` が増える |
| ↳ 要素の動かし方 | 行を作り直す(鍵の JSON の `indent` が変わる) | 行を作り直さず、`.block-node` を新しい親の `.block-children` へ**動かす**(id で全体から引く。`moveNode` = `moveBefore` があれば使う) |
| ↳ フォーカス・キャレット | 描き直しで外れ、`focusBlockAtTextOffset(id, 字数)` で戻す | **同じ**(戻しを必ず行う)。`moveBefore`(Chrome 133〜・WebView2)ならフォーカスが外れないが、WebKit(Linux のデスクトップ版)には無く外れるので、どちらでも同じ結果になるよう、描き直しの前に外して後で戻す今の道を通す |
| ↳ 日本語入力 | 変換中のキー(`isComposing`・`keyCode 229`)は受けない(`onBlockKeydown` の頭) | 同じ。変換中に外から描き直しが来たとき(ファイルの見張り・提案)の守りは今見当たらない(**未確認**)。② で「変換中は描き直しを変換の後へ送る」守りが要るかを確かめ、要るなら核ではなく `render` の入口に足す |
| **字下げの飛ばし**(`extraIndent`) | 0 段の次に 3 段を書ける | 節の `extraIndent`。DOM は `--extra-indent`。兄弟の深さの決まり(§6.3 の 2)は核が守る |
| **Enter で分割**(`placeBlockAfter`) | 子を持つ開いた親の後ろは最初の子、閉じたトグルは部分木の後ろ、トグル見出しは +1 段 | `place` で書く: 開いた親で子あり → `{ parent: 親 }`、閉じたトグル → `{ after: 親 }`、トグル見出しで子なし → `{ parent: 親 }`、ほか → `{ after: 自分 }`(部分木の後ろ)。結果は今と同じ |
| **Backspace で結合**(`mergeBlockPair`・`mergeIntoPreviousBlock`) | 見えている前のブロックへ繋ぐ。消える側に子があれば繋がない。段組みの別の列へは繋がない | 前のブロックは `visible` の1つ前(前順なので、最初の子の頭なら親、ほかは前の兄弟の部分木の最後の見えているブロック)。消える側に子があれば繋がない(今と同じ)。列の判定は `entry.columns`・`column` を比べる |
| 空のブロックで Backspace(`removeBlockKeepingChildren`) | 1つ消し、子は 1 段浅く | 核の `removeKeepingChildren` |
| Delete で次を結合(`mergeNextBlock`) | 次の見えているブロック | `visible` の次。上の鏡(P25。同じ核 `mergeBlockPair`) |
| **↑↓・←→**(`focusNeighborBlock`・`moveAcrossBlocks`) | `visibleBlocks()` の隣 | `visible` の隣(同じ順)。変えない |
| **またぐ選択**(静的選択モード。`crossSelectionBlockIds`) | 両端の行の間の `visibleBlocks()` | 同じ(文書の順 = 前順)。DOM の範囲は入れ子をまたいでも1つの Range |
| またぐ選択の削除・切り取り(`deleteAcrossBlocks`・`handleCrossBlockEditing`) | 平らな範囲 | 選んだ行の集合から**根**(先祖が選ばれていないもの)を取り、部分木ごと(今の `selectedBlockRanges` と同じ決まり)。端のブロックの文字の扱いは今と同じ |
| コピー(`onBlockClipboardCopy`・`selectedBlockRanges`) | 平らな範囲 + 字下げ | 根の部分木をそのまま写す(クリップボードは今も 2.0 の木。`clipboardJsonOf` の木 ⇄ 平らが消える) |
| 貼り付け(`pasteBlocks`・`insertBlockCopies`) | 平らな並びを差し込み、字下げを足す | 部分木の並びを `place` へ入れる。外の HTML・Markdown は `treeOfFlatBlocks` を通してから |
| **ドラッグで移動**(`moveBlockTo`・`moveBlockGroupTo`・`dropAfterRow`・`showDropIndicator`) | 落とす行と指の横位置から、添字と字下げを決める | 落とす行と横位置から**深さ**を決め(今と同じ計算)、核が `place` へ直す。自分の子孫の中へは落とせない(今の `nestedColumnIds` などの守りは、木では「先祖か」を見るだけ) |
| 複数選択の移動・字下げ(`changeSelectedBlocksIndent`・`groupBlockIds`) | 添字の範囲 | 根の集合に対して核の操作を1回 |
| **トグルの開閉** | `open` を変え、`visibleBlocks` が中を隠す | `open` を変え、子の `.block-children` を描く・外す。行の鍵に `open` が入る(今と同じ) |
| **段組み**(`moveBlockToColumn`・`canCreateColumn`・列の幅) | ブロックごとに組・列・幅 | `columns` の節。列へ落とす = `place` の `columns`・`column`。列の幅は列に1つ(`setColumnWidth` は列の値を書く)。列が1つになったら核が外す |
| **番号の続き方**(`fmt.numberedListInfo`) | 平らな並びから `blockTreeOf` で木を作って数える | 木をそのまま数える(同じ親の兄弟・同じ深さ)。エディタも保存HTMLもこの関数(今と同じ) |
| **部分の描き直し**(§4.45 の `renderChangedRows`) | `#blocks` の直下の行を id で突き合わせ、最長の動かさない列を残す | 入れ物ごと(`#blocks`・`.block-children`・`.layout-column`)に同じことをする。残す行は**全体から id で引く**(親が変わった節も作り直さず動かす)。行の鍵(`blockRenderKey`)は**自分の欄だけ**(`children`・`columns` を除いた JSON。1つの関数 `ownJson`) |
| MutationObserver(`markMutatedRows`・`rowOfNode`) | 変化した節から `#blocks` の直下まで上る | 一番近い `.block`(行)まで上る。`.block-node`・`.block-children` の変化は描き直しの後処理だけなので数えない(`takeRecords` で捨てる。今と同じ) |
| **Undo の控え**(`snapshotDocument`) | ページごとに、ブロックごとの JSON の並び(同じ文字列は使い回す) | ページごとに、**前順のブロックの自分の JSON の並び** + **形の文字列**(前順の各節の子の数。段組みは列ごとの数)。ブロックの使い回し(`reusableObjects`)は前順の位置で今と同じく対応させる。子の配列は戻すたびに組み直す |
| 外の書き換えの取り込み(`externalContentChanges`) | 前と後を 2.0 の木に直して比べる | 中がもう木なので直さずに比べる |
| 提案(`applySuggestionChange`・`withSuggestionGhosts`) | `insertBlock` の場所を `flatPlaceOf` で平らな位置へ | `place` のまま核へ。足す前の見せ方(ghost)も `place` に描く |
| ゴミ箱のリンク(`restoreFromTrash`・`removePageLinksIn`) | 中は `afterId`(平らな前のブロック) | `place`(2.0 の `parent`・`after` と同じ)。`format2PlaceOf`・`flatPlaceOf` は消える |
| ブロックへのリンク・検索で見つけた所へ行く(`revealBlock`) | 字下げをたどって閉じたトグルを探し、開く | `entry.parent` を上へたどって閉じたトグルを開く |
| 検索・目次・見出しの番号・図表の番号(`collectPageSearchMatches`・`fmt.headingNumbers`・`figureNumbers`) | `page.blocks` を平らに回す | `flat` を回す(順は同じ)。fmt の中の `page.blocks` の平らな回し方は、すべて索引の `flat` に替える |
| ページへの移動(`moveBlocksToPage`)・複製(`duplicateBlock`) | 平らな範囲を切り出す | 部分木を外して入れる・写す |

### 6.6 今の app.js で「平ら」を前提にしている所

数え方: app.js の関数(1,082 個)のうち、本体に `.indent`・`columnGroup`/`columnIndex`/`columnWidth`・`subtreeRange`・平らな配列の添字(`blocks[i ± 1]`・`splice`・
`findIndex`)・`visibleBlocks` を含むものを機械で拾い、表・グラフ・書体・検索の行・列の添字(別の意味)を外して、目で確かめた(付録)。**66 か所**(65 関数 + 関数の外の処理 1。機械では関数の中しか拾っていないので、関数の外(イベントの登録の中など)にはほかにもありうる)。

| 種類 | 数 | 関数(行) |
|---|---|---|
| **構造を書き換える**(核へ置き換え) | 29 | `applySuggestionChange`(927)・`removePageLinksIn`(2189)・`restoreFromTrash`(2283)・`setColumnWidth`(5399)・`removePreviousDivider`(9314)・`mergeBlockPair`(9352)・`removeNextDivider`(9434)・`moveBlocksToPage`(10361)・`duplicateBlock`(10844)・`placeBlockAfter`(16925)・`removeBlock`(16964)・`removeBlockKeepingChildren`(16993)・`insertBlockCopies`(17318)・`blocksFromNotionClipboard`(17496)・`pasteBlocks`(17659)・`deleteSelectedBlock`(17734)・`moveBlock`(17756)・`changeBlockIndent`(17793)・`nestSelectedPageBlock`(17831)・`changeSelectedBlocksIndent`(17882)・`moveBlockTo`(17914)・`moveIntoColumnOf`(17951)・`moveBlockGroupTo`(17978)・`moveBlockToColumn`(18039)・`clearColumnLayout`(18104)・`copyColumnLayout`(18111)・`attachFiles`(18767)・`blocksFromPastedHtml`(19240)・`deleteAcrossBlocks`(21420) |
| **字下げ・段組み・部分木を読む**(木の言葉へ) | 29 | `suggestInsertAnchor`(530)・`buildPendingChangeIndex`(609)・`withSuggestionGhosts`(628)・`externalContentChanges`(1861)・`externalBlockPlaces`(1958)・`externalBlockChanges`(1979)・`blockLayoutUnits`(4924)・`renderBlockRows`(5029)・`visibleBlocks`(5228)・`renderColumnLayout`(5264)・`startColumnResize`(5315)・`updateColumnResize`(5350)・`resizeColumnsWithKeyboard`(5376)・`columnWidthFor`(5394)・`renderBlockCore`(5412)・`revealBlock`(7107)・`onBlockKeydown`(9176)・`sameColumnCell`(9343)・`subtreeRange`(17005)・`subtreeRangeIn`(17013)・`nestedColumnIds`(17020)・`selectedBlockRanges`(17100)・`tabIndentShift`(17781)・`indentRange`(17815)・`groupBlockIds`(17964)・`canCreateColumn`(18088)・`showDropIndicator`(18249)・`dropAfterRow`(18260)・題名の Enter(関数の外の処理。22264) |
| **平らな並びの隣を読むだけ**(`flat`・`visible` のままで動く) | 8 | `findBlockAnywhere`(300)・`crossSelectionBlockIds`(8060)・`mergeIntoPreviousBlock`(9403)・`mergeNextBlock`(9416)・`moveBlockSelection`(17034)・`focusNeighborBlock`(18373)・`withSelectedBlocksAsText`(21502)・`resetSelectedBlocksFormatting`(21696) |

ほか:
- `page.blocks` を直に回す行: app.js 118・document-format.js 43・document-check.js 6(全ページを回す所。一番上の段しか回らなくなるので、すべて `flat` へ。**静かに子を見落とす**ので、いちばん危ない。§6.8 の 1)。
- `currentBlocks()` の呼び出し 176(読むだけなら変えない。書き換えは上の 29 関数の中)。
- document-format.js の関数 約 30(`blockTreeOf`・`columnRun`・`subtreeCountOf`・`flatBlocksOfTree`・`flatPlaceOf`・`format2PlaceOf`・`normalizeBlockTree`・
  `normalizeColumnLayouts`・`renderPortableBlockSequence`・`numberedListInfo`・`format2BlocksOf`・`blockOfFormat2`・提案とゴミ箱の 2.0 の読み書き・
  `sanitizeImportedContent`・`sanitizeStructureIds`・`mdTree`・`markdownToPages`・`mdBlocksHtml` など)。多くは木 ⇄ 平らの変換で、**消える**。
- DOM: `#blocks` の直下を前提にする所 6(`blocksEl.children` など)+ `rowOfNode`。行の兄弟をたどる所は 0。style.css の `--indent` 1 規則・段組み 12 規則。
- テスト: 中の形を平らな字下げ(`indent:`・`columnGroup`)で書く所 32 ファイル・約 250 行。

### 6.7 進め方(コミットの単位。各コミットで全テスト緑)

1. **②-0 基準を作る**(挙動は変えない): 木の操作の網羅のテスト(§6.8 の表)を、今の平らな実装に対して書いて緑にする。速さの基準を測る(§6.9)。
   ここで書いたテストが、以後のすべてのコミットの安全網。
2. **②-1 木の核**(使わない関数として足す): 索引・`place`・各操作・`normalize`・`treeOfFlatBlocks`。ページの中で動かす単体のテスト
   (平らな並びの今の操作と、核の操作の結果が、前順 + 深さで同じ)。
3. **②-2 データを木に**(DOM はまだ平ら): `doc.pages[].blocks` を木にする。`documentOf`・`manifestOf` の木 ⇄ 平らを外す。`currentBlocks()` は `flat`。
   書き換える 29 関数を核へ。**移る間だけ**、索引が `flat` の各ブロックへ `indent`・`columnGroup`・`columnIndex`・`columnWidth` を**読むだけの写し**として
   書く(読む 29 か所を、このコミットでは変えずに済ませる)。写しは控え・鍵・保存に入れない(`ownJson` が外す)。テストの文書の書き方は、平らな字下げの
   ものを `tests/lib.mjs` の1つの変換(`treeOfFlatBlocks` を呼ぶ)に通す。
4. **②-3 Undo の控え**を木の形に(§6.5)。
5. **②-4 DOM を木に**: `renderBlockRows` の入れ子・入れ物ごとの突き合わせ・`.block-node`・`.block-children`・字下げの CSS・段組みの節・
   MutationObserver の行の見つけ方・落とす所の印。
6. **②-5 読む所を木の言葉へ**: 読む 29 か所を `entry`・`depth`・`visible` へ。終わったら移るための写し(`indent` など)を消す(静的な見張りで、
   アプリのコードに `.indent`・`columnGroup` が残っていないことを見る)。
7. **②-6 保存HTMLの描き方を木から**: `renderPortableBlockSequence` を木を歩く形に(`columnRun`・平らの読み解きが消える)。**出力は1バイトも変えない**
   (黄金ハッシュが変わらないこと)。
8. **②-7 片付けと文書**: 使わなくなった変換(`blockTreeOf`・`flatBlocksOfTree`・`flatPlaceOf`・`format2PlaceOf`・`columnRun`・`normalizeColumnLayouts`)を消す
   (1.0 の読み込みと貼り付けの入口の `treeOfFlatBlocks` は残す)。HANDOVER(§4.59 を書き直し、新しい節)・CHANGELOG・FEATURE_TEST_CHECKLIST。

### 6.8 危険と見張り

| # | 危険 | 見張り(テスト) |
|---|---|---|
| 1 | **一番上の段しか回らず、子を静かに見落とす**(番号・検索・参照の行き先・目次・図表の番号・文書チェック・添付の使われ方) | 静的: `page.blocks`・`.blocks` を回すのは核と境目の関数だけ(ほかで回したら落ちる)。動き: 機能見本(入れ子・段組み・閉じたトグルの中に見出し・表・参照・添付がある)で、見出しの番号・図表の番号・参照の文字・目次・検索の数・文書チェックの結果が②の前と同じ(②-0 で控えを取る) |
| 2 | 書き換えの洗い残し(`currentBlocks()` の配列を直に書く) | テストの間 `flat` を凍らせる(書いたら例外)。全テストで1回も出ないこと |
| 3 | 操作の結果が変わる | ②-0 の網羅のテスト: 下の操作 × 形(一番上・子・孫・閉じたトグル・段組みの列の中・トグルの中の段組み・字下げの飛ばし・20 段)の結果を、保存した manifest の木と画面の並びで見る。Tab・Shift+Tab・Enter(頭・途中・末尾)・Backspace(頭・空)・Delete(末尾)・↑↓←→・またぐ選択の削除・切り取り・コピー → 貼り付け・ドラッグ(上・下・深さ・列へ)・複数選択の字下げ・トグルの開閉・提案の採用・Undo / Redo |
| 4 | キャレット・フォーカス・日本語入力が、行を動かすと外れる | Tab・Shift+Tab の後のキャレットの文字数(今の `blockSelectSuite` の項目を、子・段組みの中でも)、Tab の直後に打った文字が同じブロックに入る、変換中に Tab・Enter を押しても構造が変わらない、変換を確定した直後の Tab。`moveBefore` を消したページ(WebKit のまね)でも同じ結果 |
| 5 | 部分の描き直しが丸ごとの描き直しと違う DOM を作る | partialRenderSuite に入れ子の操作を足す(各操作の後、部分の描き直しの DOM = 丸ごと描き直した DOM)。作り直した行の数(字下げ1回で動かした行は作り直さない) |
| 6 | Undo で形が戻らない・オブジェクトの使い回しが崩れる | 各操作の Undo・Redo で、木(前順の JSON + 形)が前と同じ。戻したあと、変わっていない行が作り直されない |
| 7 | 動画・PDF が字下げで止まる・読み直す | #216 のテストを、字下げ・トグルの中への移動でも(`moveBefore` があるときは続く) |
| 8 | 行の見た目のずれ(入れ子の余白) | 機能見本の全行の左端・上端の位置が②の前と同じ(1280px・800px。差 0.5px 以内) |
| 9 | 保存HTML・manifest が変わる | ② の全コミットで黄金ハッシュ・format2Suite・format1ImportSuite が変わらない(② は保存の出力を1バイトも変えない) |
| 10 | 子の上で親のつまみが出る・親の地の色が子へ | 行の中に子を入れない形(§6.4)。テスト: 子の行に乗ったとき、親のつまみが出ない |

### 6.9 速さの目標

②-0 で今の値を測り(3,000 ブロック。入れ子・段組みのある文書と、平らな文書の2つ)、② の終わりで比べる:

| 項目 | 今(調べた値) | 目標 |
|---|---|---|
| 丸ごとの描き直し | 0.35〜0.42 秒(2 フレーム 0.46〜0.53 秒) | 今の +10% 以内 |
| Tab・Shift+Tab・Enter・Backspace(真ん中のブロック) | ②-0 で測る | 今以下、かつ 50ms 以内(行を作り直さず動かすので、今より速くなる見込み) |
| 1字打つ | ②-0 で測る | 今と同じ(構造は変わらない) |
| Undo の控え(1手の手間・大きさ) | ②-0 で測る | 今の +10% 以内 |
| 開く(3,000 ブロックの保存HTML) | ②-0 で測る | 今以下(木 ⇄ 平らの変換が消える) |

---

### 6.10 実装の結果(v315〜v316)

- 速さ(3,000 ブロック。`node editor-pwa/tests/tree-perf.mjs --rounds=7` の中央値。② の前(②-0 の版 9218fb8)→ v316。Windows の機械、同じ日に続けて測った。
  sync = キーの処理、2F = 2 フレーム後まで):

  | 項目 | 平らな段落だけ | 入れ子・トグル・段組み・番号 |
  |---|---|---|
  | 丸ごとの描き直し(2F) | 377 → 385 ms | 343 → 351 ms |
  | Tab(sync / 2F) | 17.9 / 33.2 → 16.9 / 31.8 | 19.0 / 40.1 → 19.7 / 40.9 |
  | Shift+Tab | 16.9 / 33.7 → 16.4 / 32.9 | 19.5 / 39.8 → 20.4 / 40.7 |
  | Enter | 16.7 / 50.2 → 17.9 / 49.6 | 19.3 / 63.9 → 20.3 / 64.3 |
  | Backspace | 16.4 / 48.8 → 17.3 / 51.4 | 20.0 / 58.8 → 20.2 / 58.3 |
  | 1字打つ | 4.2 / 18.4 → 4.1 / 18.3 | 2.6 / 18.9 → 2.9 / 19.1 |
  | Undo | 17.2 / 58.5 → 17.7 / 58.0 | 26.2 / 70.7 → 26.3 / 70.1 |
  | 開く | 46 → 46 ms | 53 → 55 ms |

  v315(橋で書いていた版)は、同じ日の別の測り方で ② の前より Tab・Enter が 1〜7ms 遅かった(段組みのそろえ方 `normalizeColumnLayouts` が
  1手ごとに組の数 × ブロックの数かかっていたのが主な原因)。v316 は ② の前と同じ(差は測るたびの揺れ ±1ms 程度)。
  **50ms 以内に届いていないもの**: 入れ子の文書の Enter(64ms)・Backspace(58ms)・Undo(70ms)と、平らな文書の Backspace・Undo(51・58ms)。どれも ② の前と
  同じ値で、JS の処理(sync 17〜26ms)の後の 2 フレームの中身は、ほとんどがブラウザのスタイル・レイアウト(3,000 行の文書全体)と、次のフレームの見出しの
  道筋(`updateHeadingPath`。見出しの行の一覧を作り直す querySelectorAll と位置の読み取り。1手 約 5ms)。木にしたこととは関係が無く、縮めるには
  レイアウトの量を減らす別の手立て(見えない行の描き方など)が要る。
- 保存HTML・manifest: 機能見本(日・英)を作り直して差分 0(Mermaid の id と手描き風の線は作るたびに変わるので除いた。v316 でも同じ)。
- 行の位置: 機能見本の全 24 ページ・1,056 行の行と本文の左端・上端・幅が、1280px・800px で ② の前と同じ(0.5px 以内。`tests/row-positions.mjs`。v316 でも同じ)。

## 7. ③ 種類ごとに中身を1つにする(概要)

ブランチ `render-unify-3`。種類ごとにコミットを分け、種類を移すたびに、ずれている見た目(#268 の A〜J)を画像で並べて選んでもらう(§2 の 5)。

> 実装(v317。HANDOVER §4.71): **どこまで済んだか** — §7.2 の順 1〜4(区切り線・改ページ・ページのブロック・目次ブロック、段落・引用・見出し1〜5、
> 呼び出し・箇条書き・番号・ToDo、トグル・トグル見出し)。残りは 5〜9(グラフ・Mermaid、添付、表・データベース、段組みの外枠、ページの枠)と、
> 数式・コードのブロック(§7.2 の表に無いが、行の種類としては残っている)。見張り (a) の `NOT_YET_UNIFIED` は code・math・mermaid・chart・table・attachment。
> ユーザーが寝ている間に進めたので、見た目の選択はこちらの推す案で決め、画像と理由を `.claude/review-287/README.md`(リポジトリの外)に並べた。
> 設計から変えた所・決めた所:
> - **行の組み**: 行(`section.block`)の中は つまみ + 描いた中身の入れ物 `.block-body.doc-body`(本文の列。保存HTMLの main に当たる枠は
>   document-style.js の `EDITOR_BODY_FRAME_CSS`: 左右 6px・行の高さ・記号の縦の位置。描いた要素の上下の余白は 0 で、行どうしの間は ② の入れ物の 2px)。
>   エディタには保存HTMLの本文の規則(`editorBodyCss`。`:where(.doc-body)` の下)をそのまま入れた。
> - **編集の芯**は描いた要素そのもの(p・h2〜h6・li・`.callout-text`・番号の後ろの span・`span.todo-text`・トグルの summary の中の span/h2〜h6)に
>   `.block-content`・contenteditable・data-id を足す。文字を持たない種類は入れ物が芯を兼ねる(`.block-body.block-content`)。今までの `.block-content` を
>   探すコードはそのまま動く。行の直下(`> .block-content`)を前提にした所だけ直した。
> - **見出しの番号**は §7.1 の「保存HTMLの側で文字を span で包む」ではなく、今までどおり芯の外の印(`data-heading-number` の ::before)にした
>   (保存HTMLの番号の span は描かない。`fmt.renderEditorBlock`)。芯を span に絞ると、空の見出しを押せる場所が無くなるため。
> - **ToDo** は保存HTMLの文字を `span.todo-text`(塊)で包んだ。トグルの題名の入れ物も塊にした(`summary>*{display:block}`)。どちらも見た目は同じ。
> - **押す所**: ToDo の箱・トグルの三角は、描いた中身の印(`.todo-mark`・`summary::before`)の上に透明な `input.todo-box`・`button.toggle-caret`(z-index:1)。
>   呼び出しの絵文字は描いた span に role=button・tabindex。トグルは summary を押したときのブラウザの開閉を止める。
> - **錨の id**(見出しの `id="block-…"`)はエディタでは外す(エディタの部品の id と重なりうるため)。見張り (a) も id を除いて比べる。
> - 改ページの印(点線と「改ページ」)は行に重ねる(`position:absolute`。升目に置くと描いた中身が次の段へ押し出される)。
> - 見張り (a) は機能見本(日・英)に加え、移した全種類を1つずつ持つ文書でも比べる(機能見本に無い種類があるため)。提案を見せている行は比べない。
> - 後半への引き継ぎ: 移すときは `fmt.EDITOR_UNIFIED_TYPES` に足し、`EDITING_CORE_SELECTORS`(app.js)に芯を書き、renderBlockCore の分岐で
>   `body` を行に入れ(押す所は body の外か属性)、style.css のその種類の見た目の規則を消して、`NOT_YET_UNIFIED` から外す。(b)(c) が残った規則・ずれを示す。

> 実装(v318。HANDOVER §4.72): **後半** — §7.2 の順 5〜9 と、数式・コードのブロック。見張り (a) の `NOT_YET_UNIFIED` は空。
> - 5 グラフ・Mermaid: 描いた中身は `div.doc-chart`。コードの芯は `details` の中の `pre`、開閉は保存HTMLと同じ summary(UI 状態を正に)。帯・誤り・案内は編集の層。
>   図表の題名は「状態で分ける」(触っていない題名は段落、押すと入力欄)。コード: 芯は `pre`。数式: 描いた中身は `div.doc-math`、ソースは外の欄。
> - 6 添付: 描いた中身は保存HTMLと同じ。中身はランタイムと同じ形で入れ、幅・寄せ・高さの道具は外に重ねる(ResizeObserver で置く)。#268 の A は保存HTMLの青。
> - 7 表・データベース: **入れ替えではなく、編集の表を保存HTMLと同じ要素にした**(`fmt.renderPortableTable` に属性を足す口)。大きい表でも描き直しは1回の文字列から
>   組むので、入れ替えの手間を測る必要が無かった。保存HTMLの見出しのセルを `th` に(エディタと同じ)。
> - 8 段組みの外枠・9 ページの枠: **値だけ1か所に**(列の幅・列の間・縦に積む幅、狭い画面の境目、カバーの高さ)。エディタの段組みの要素と、ページの切り替え・
>   目次・見出しの位置の読む動きは別々のまま(HANDOVER §4.72 の「残したもの」)。
> - ②-6 の残り: 保存HTMLの本文は `treeWalker` で木をそのまま前から順にたどる。出力は以前と1バイトも同じ(乱数の 400 文書で確かめた)。
> - 速さ(3,000 ブロック。`tree-perf.mjs --rounds=7` の中央値。同じ日に ③ の前半の終わり(bea9813)と比べた): 構造の操作・1字打つ・Undo は同じ(差 ±4ms)。② の終わり(§6.10)からは、入れ子の文書の Enter・Backspace・Undo の 2 フレームが約 10ms 増えている(③ の前半からの分。JS の処理(sync)は同じで、スタイル・レイアウトの分)。
>   丸ごとの描き直しは 415・382ms(平ら・入れ子。2 フレーム)で、② の終わり(385・351ms)の +8〜9%(目標 +10% 以内)。

> 実装(v320。HANDOVER §4.73): **8・9 の残り** — 段組みの枠(section.doc-columns・div.doc-column と COLUMNS_CSS。列の中の余白だけ組みごと、
> 列の間のつまみは列の後ろにまとめて列の間に重ねる)、ページ目次(fmt.pageTreeBodyHtml と PAGE_TREE_CSS。エディタは html に doc-pages-ready)、ページの帯の
> ☰ ← → と場所(fmt.pageNavButtonsHtml・renderPortablePagePath と PAGE_NAV_CSS)、見出しの位置の帯(nav.doc-heading-path)、読む動きの核(目次の強調・開閉・
> 戻る/進む・幅のつまみ・切れた名前・見出しの位置。document-format.js の関数を保存HTMLのランタイムが埋め込み、エディタが呼ぶ)を1つにした。
> 分けたまま残したのは、エディタだけの部品と動き(ページのメニュー・ゴミ箱・ロック・Undo・どのページへ移ってよいか)と置く枠(グリッドの列・帯の枠)。

### 7.1 共通の決まり

- **触っていないブロック**は、行(`.block`)の中の描いた中身を `fmt.renderPortableBlock` の出力にし、その入れ物に `doc-body` を付ける(① の CSS が効く)。
  エディタ専用の閲覧の HTML(app.js の組み立て)と style.css の規則は、移した種類から**消す**。
- **編集の芯**: 文字を打つ要素は、文字と文の中の部品だけを持つ要素(段落の `p`、リストの `li`、呼び出しの `.callout-text`、番号付きの文字の `span` など)。
  `contenteditable` はこれに付ける。印(番号・ToDo の箱・見出しの番号・トグルの三角)は芯の外の兄弟にする。今の保存HTMLで芯の中に印があるもの
  (ToDo の `.todo-mark`、見出しの `.heading-number`)は、保存HTMLの側で文字を `span` で包んで芯を分ける(見た目は変えない。見出しの番号は §2 の 6 のとおり
  保存HTMLでは文字のまま)。
- **編集の層**: つまみ・印のボタン・言語のボタン・表の帯・題名の入力欄などは、行の中の、描いた中身の外に置く(P11)。描いた中身には属性(`contenteditable`・
  `data-placeholder`・`title`)を足すだけ。
- **入る・戻る**(入れ替えるもの): コードブロック(v300)と同じ。pointerdown(capture)とフォーカスで入れ替え、キャレットは文字数で移す、入れ替えは編集では
  ない(履歴・未保存の印・行の作り直しに触れない)。
- 行の外の組み(トグルの `<details>`、表のグループの checkbox、段組みの `.doc-columns`)は、保存HTMLが JS なしで動くための組み(P1)。中身(題名の文字・
  表の行・列の中のブロック)は同じ関数で描く。

### 7.2 種類ごとの順と扱い

| 順 | 種類 | 扱い | メモ |
|---|---|---|---|
| 1 | 区切り線・改ページ・ページのブロック・目次ブロック | そのまま(目次・ページは押したときの動きを編集の層で) | 改ページの印は編集の層(保存HTMLは見えない線)。目次の「No headings」(#268 の C) |
| 2 | 段落・引用・見出し1〜5 | そのまま編集 | 見出しの番号は芯の外。字の位置の見張り(layoutParity) |
| 3 | 呼び出し・箇条書き・番号・ToDo | そのまま編集。ToDo の箱・呼び出しの絵文字は編集の層のボタンを重ねる | 番号の幅(`--number-marker-width`)の決め方を1つに |
| 4 | トグル・トグル見出し | 題名はそのまま編集。開閉の三角は編集の層、子は ② の `.block-children`。保存HTMLの `<details>` は保存だけの組み | #268 の J(三角の縦位置の定数) |
| 5 | グラフ・Mermaid | 入れ替え(触っていないときは保存HTMLの `.doc-chart` の枠と絵、ソースを開くと編集の形) | ソースの帯は編集の層。#268 の H |
| 6 | 添付(画像・動画・音声・PDF・ファイル) | 道具を外へ(幅のつまみ・整列・見せ方の切り替え)。カードは同じ HTML | #268 の A(Download の色)・B(大きさと種類の順)・F。Web Components(DSD)を試すならここ(§4.57) |
| 7 | 表・データベース | 入れ替え(触っていない表は `table.doc-table`、セルを触ると編集の表)。大きい表で入れ替えの速さを測ってから決める。速さが足りなければ、編集の表を保存HTMLと同じ要素・クラスにして、帯・つまみを外に重ねる | 表の題名(図表の番号)・グループ・絞り込みの一言(#268 の D)・高さの上限 |
| 8 | 段組みの外枠 | `.doc-columns`・`.doc-column` と `.column-layout` を1つに。列の幅の正規化を1か所 | 画面幅の境目(700px・900px)を1か所 |
| 9 | ページの題名・アイコン・カバー・ページの切り替え・目次・見出しの位置 | 読む動き(`portablePagesRuntime` など)を共通に。§4.57 の表の 8 | カバーの高さの直書き。#268 の G・I |

- 最後に HANDOVER §4.57 の表を全部「済」にし、style.css に本文の見た目の規則が残っていないこと(見張り (b) の強い版)を確かめて、#268 を閉じる。
  (v318: 表の 6・7・9 は済、8 は値だけ。見張り (b) は全種類で通る。#268 の G・I は未確認なので、閉じるかはユーザーが決める)
  (v320: 表の 8 も済。G は保存HTMLの値にそろった。I(ページの上の帯)は、帯の ☰ ← → と場所を1つにしたが、I の中身そのものは確かめていない。#268 を閉じるかはユーザーが決める)

### 7.3 見張り

- **(a) 中身が同じ**: 機能見本(日・英)の**全ブロック**について、触っていない行の描いた中身(編集の層の属性を外したもの)= `renderPortableBlock` の出力。
  まだ移していない種類は一覧(`NOT_YET_UNIFIED`)に書き、③ の終わりで**空**になること(「合わせない種類を作らない」の確かめ)。
- **(c) 見た目が同じ**: `tests/parity.mjs` の `partLook`/`sameLook` で、種類ごとに計算値(枠・余白・字・色・位置)をエディタと保存HTMLで比べる。1280px・800px。
- (b) style.css が SHARED_CSS の部品に見た目を書かない(今の `styleCssLeavesSharedPartsAlone`)を、移した種類の `doc-body` の中のすべての要素に広げる。
- 移した種類の編集の操作(打つ・選ぶ・またぐ選択・コピー・Undo・日本語入力・ドラッグ)が今までどおり(既存のスイート)。

---

## 8. 各段の終わりの条件

| 条件 | ① | ② | ③(種類ごと・段の終わり) |
|---|---|---|---|
| 全テスト(`npm run pwa:test`)緑。新しいテストは赤確認つき | ○ | ○ | ○ |
| 機能見本(日・英)を作り直し、差分が意図どおり | ○(部品の属性だけ) | ○(**差分 0**) | ○ |
| 画面を 1280px・800px で見る(機能見本の全ページ) | ○(見た目が同じ) | ○(行の位置が同じ) | ○(選んでもらった見た目) |
| 保存HTMLをブラウザで開いて見る(JS あり・なし・印刷) | ○ | ○(出力が同じなので確かめだけ) | ○ |
| 速さ(§6.9) | — | ○ | 表・長い文書で ○ |
| デスクトップ版(exe・Windows)で字下げ・Enter・日本語入力 | — | ○(§9 の 4) | 段の終わりに ○ |
| Linux(WSL2 の Ubuntu。WebKitGTK のデスクトップ版と Chromium)で同じ | — | ○(`moveBefore` が無い道) | 段の終わりに ○ |
| HANDOVER・CHANGELOG・FEATURE_TEST_CHECKLIST | ○ | ○ | ○ |
| 確かめの環境を Chrome で開いてユーザーに渡す(CLAUDE.md) | ○ | ○ | ○ |

---

## 9. 決めてほしいこと

| # | 決めること | 推す案 | 理由 |
|---|---|---|---|
| 1 | ② で保存HTMLの入れ子の形(今は子を `<div class="indent">` で親の**後ろ**に置く)をエディタと同じ入れ子に変えるか | **② では変えない**。③ でリスト・トグルを移すときに、画像と一緒に決める | ② は保存の出力を1バイトも変えないことを安全網にしたい(§6.8 の 9) |
| 2 | アプリの中の欄の名前も 2.0 にそろえるか(`tableHeader` → `headerRow`、`imageWidth` → `width` など) | **② ではしない**。② の後に、別の小さな PR で(機械的な置き換え) | ② は構造だけにして、危険を分ける。そろえれば境目の変換がさらに減る |
| 3 | Tab の意味を今のまま(そのブロックだけ。子は動かさず、閉じたトグルは子ごと)にするか | **今のまま**(v211 のユーザー決定) | ② は挙動を変えない段。木になっても、Notion のような「子ごと動く」に変えるなら別に決める |
| 4 | ② の終わりの確かめで、デスクトップ版(exe)と Linux 版を作ってよいか | **作る**(PR のフォルダで `CARGO_TARGET_DIR` を分ける) | Linux のデスクトップ版(WebKitGTK)には `moveBefore` が無く、行を動かしたときの動きが Chrome と違う道を通る |
| 5 | #268 の A(Download のボタンの色)を ① で先にそろえるか | **③ の添付で、画像を見て決める**(① は見た目を変えない段にする) | ① で CSS を絞っても値は変えないので、A は今のまま残る |
| 6 | トグルの `<details>`・表のグループの checkbox を「保存HTMLだけの組み」として残し、中身が同じなら「合わせた」と数えるか | **数える** | JS なしで開閉するため(P1)。違うのは外の組みだけで、中身は同じ関数 |
| 7 | ③ の順(§7.2) | **表のとおり**(見るだけに近いもの → 文字 → トグル → グラフ → 添付 → 表 → 段組み → ページの枠) | 危険の小さい順。表は入れ替えの速さを測ってから扱いを決める |
| 8 | 速さの目標(§6.9) | **表のとおり** | 今より遅くしない |

---

## 10. 規模の見積もり

| 段 | 変える行の目安 | テスト | 作業者 |
|---|---|---|---|
| ① 共通の準備 | コード 400〜700(app.js 150〜300・document-format.js 150〜250・document-style.js の書き換え 100〜150) | 新しい項目 6〜8、黄金ハッシュ | Opus(無害化・色の読み取りの設計)。CSS の書き換えは Sonnet |
| ② 木にする | コード 2,000〜3,500(核 400〜600、app.js の 66 か所・描き直し・Undo で 1,500〜2,500、document-format.js は変換が消えて減る) + テスト 1,000〜1,500(網羅のテスト 600〜1,000、32 ファイル約 250 行の書き方の直し) | ②-0 の網羅・速さ | **Opus**(根の設計。テストの書き方の直しは Sonnet) |
| ③ 中身を1つに | 種類ごとに 200〜600、合計 2,500〜4,000(app.js・style.css は差し引きで減る見込み) | 種類ごとに (a)(c) | 文字・見るだけは Sonnet、表・トグル・添付は Opus |

- ② がいちばん大きい。②-0(網羅のテスト)を先に作るのは、② の全コミットで「挙動が変わっていない」を確かめるため。
- 全テストは 1 回約 2 分半なので、コミットごとに流してよい。

---

## 付録: 調べ方

- 種類ごとの比べ: 機能見本(`docs/sample/monolio-features.html`)と補いの文書をアプリで開き、行(つまみを除く)と、同じブロック1つを
  `renderPortableBlocks` に通した出力を並べた。文の中の部品だけの違いは「部品を除いて一致」として数えた。
- 速さ: 3,000 ブロックの文書で、エディタの丸ごとの描き直し(同期の時間と 2 フレーム後)と、保存HTMLの関数・DOM に入れて組むまでを 3 回ずつ測った。
- 平らを前提にしている所: app.js の関数(`^  function 名前(`)ごとに、本体の正規表現(`.indent`・`data-indent`・`--indent`、`columnGroup`/`columnIndex`/`columnWidth`/
  `copyColumnLayout`/`clearColumnLayout`、`subtreeRange`、`blocks[i ± 1]`・`.splice(`・`findIndex(`、`visibleBlocks`・`block.open`)で拾い、表の行・列・グラフ・
  書体・検索の添字(別の意味)と、表の参照の列(`cutMoveRefsInText` など)を外して、残りを読んで分けた。数は main e02dfb7 のもの。

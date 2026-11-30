# 変更履歴（Monolio。旧称 Pagelith）

Service Worker の版（`editor-pwa/service-worker.js` の `CACHE`）ごとに、何を・なぜ変えたかの記録です。**新しい順**に並べています。
2026-11-29 時点の最新は v349（アプリの版 1.0.0・保存形式 2.0）。v293 から、番号は3つ（アプリの版・通し番号・保存形式の版）に分かれた（HANDOVER §4.54）。この見出しの `vNNN` は通し番号（build）。
作業のやり方・罠・判断の理由・未決事項など、コードから読み取れない作業上の知識は [HANDOVER.md](./HANDOVER.md) にあります
（本文中の「§4.22」などは HANDOVER.md の節を指します。§4 の中身は docs/handover/ にあり、HANDOVER.md の §4 の索引で引けます）。機能とテストの対応は [FEATURE_TEST_CHECKLIST.md](./FEATURE_TEST_CHECKLIST.md)。

v292 より前(番号を3つに分けた v293 より前。v116〜v292 と、それより前の機能の表・作業中メモ・テスト項目数の付録)は [docs/changelog/v292-and-earlier.md](./docs/changelog/v292-and-earlier.md) へ移した(2026-11-02。文は変えていない)。

---

## v349

**要点**: `document-format.js` の小さなコードの誤り2つを直した。

- **3D の見分けの拡張子**: `isMeshAttachment` の正規表現の「.」がエスケープされておらず、任意の1字に当たっていた。`xstl`・`a3mf` のように「.」の無い名前が 3D になり、
  逆に拡張子の無い名前(`cube`)は「ube」を拡張子と読んで、種類(`model/stl` など)で見る道に入らなかった
  - 根の原因: 拡張子を取り出す同じ正規表現が3か所(音声の見分け・音声の URL・3D の見分け)に書き写してあり、3D の所だけ書き違えていた → `fileExtensionOf` の1か所にまとめ、3か所と保存HTMLのランタイム(音声の URL)で使う
- **`columnWidthOf` の二重定義**: 段組みの列の幅の関数が同じ中身で2回定義されていた(後ろが効いていた)。後ろを消し、エディタと保存HTMLで使う1つ(段組みの描画の隣)に残した
  - 同じ形の誤りを見張る検査を足した: scriptNamesSuite の `scriptNoDuplicateFunctions`(アプリの全スクリプトで、同じ入れ物の中に同じ名前の関数宣言が2回ある所を数える。TypeScript の検査は JS ではこれを指摘しない)。今あるのはこの1件だけだった
- 構成図を作り直した(保存HTMLに埋め込む関数に `fileExtensionOf` が増えた)
- テスト: meshViewerSuite に `meshKindNeedsDotExtension`。ついでに、core のフォントの埋め込みを見る検査の正規表現が崩れていた(`\.` が「.」、`\b` が制御文字になり、何にも当たらなかった)のを直した

## v348

**要点**: コードのコメントを「なぜそうしたか」だけにした。決まりを CLAUDE.md「必ず守ること」11 に足し、今のコメントを全部それに合わせて直した。コードは1文字も変えていない(2026-11-29 ユーザー指示「コメントとプログラムの食い違いを防ぎたい。決まりを入れたうえで、今のコメントもその決まりに合わせて直してほしい」。HarnessRoutingDesigner と同じ決まり)。

- **根の原因**: コメントが「何をしているか」・対応する項目の一覧・ファイルの大きさなどの数・ほかの関数の名前を書いていて、作りを変えたときにコメントだけが古いまま残った。
  直す前に全部のソースを調べると、コードと食い違うコメントが確実なものだけで 23 件(疑い 20 件)あった。例: 「+ でブロックの種類のメニューを開く」(v206 から段落を足すだけ)、「字下げは 6 段まで」(上限は 20)、「絵文字の表は約 17KB」(約 188KB)、表の式の一覧が SUM などの4つだけ、無い関数 `openZoomViewer`・`manifestBlockOf` の名前、あとから関数を挟んで別の関数の上に取り残された説明(7 件)
- **直したこと**: ソース(app.js・document-format.js・ほかの JS・style.css・index.html・Rust・道具・見本の作り方)とテストのコメントを全部見直した。残したのは、外の仕様に合わせた点・踏んだ罠・ユーザーの指示・値の理由・HANDOVER と Issue への道しるべ。
  消したのは、説明・一覧・育つ数・画面の位置やキー・版ごとに積んだ経緯・テストの手順の実況。上の食い違いは、全部直すか消した。コメントの行は約 12100 行から約 5400 行になった
- 決まりの外(残した): ファイル先頭の SPDX と著作権の行、区切りの見出し `// ---- 名前 ----`(構成図が読む)。構成図は区切りの行番号が変わったので作り直した
- **確かめ**: 変えた全ファイル(251 個)を、直す前(origin/master)と、コメントと空白を除いて比べ、コードが同じことを見た(JS は TypeScript の構文木から、コメントを除いて書き出して比べる。Rust は差分の行がコメントだけであることと `cargo check`)

## v347

**要点**: リポジトリを、使う人(いちばん上)と開発する人(`dev/`)に分けた。アプリの動きは変えていない(2026-11-29 ユーザー指示「このリポジトリを使う人・見る人には、開発者の目線で使いたい人と、ただ使うだけの人がいる。それぞれに向けてフォルダの構成を作りたい」。HarnessRoutingDesigner と同じ決まり。HANDOVER §4.83)。

- **いちばん上(使う人)**: `README.md`・`README.en.md`(使い方だけ。冒頭の1行で `dev/` を案内)、`LICENSE`・`THIRD_PARTY_NOTICES.md`、`docs/`(操作ガイド `docs/usage.md`・機能見本 `docs/sample/`。GitHub Pages の置き場)。場所が決まっている `CLAUDE.md`・`.claude/`
- **`dev/`(開発する人)**: `editor-pwa/`・`src-tauri/`・`scripts/`・`sample/`・`node_modules`・`package.json`・`package-lock.json`、HANDOVER・CHANGELOG・DESIGN_PRINCIPLES・FEATURE_TEST_CHECKLIST・APP_PURPOSE・NAME_ORIGIN、`dev/docs/`(handover・checklist・changelog・format・architecture・設計メモ)。
  README の「起動・ビルド方法」「テスト」は `dev/README.md`・`dev/README.en.md` へ移し、フォルダの一覧を足した
- `dev/` の中の互いの位置は前のいちばん上と同じにしたので、`dev/` の中の道筋・コマンドは前のまま通る。直したのは、いちばん上に残したもの(機能見本・操作ガイド・LICENSE・README)を読む所(テスト・見本の作り方)と、
  リポジトリのいちばん上を基準にする所: 確認用のサーバー(配る場所を自分のファイルの場所から決める。プレビューはいちばん上で動くため)、公開のスクリプト(git と公開する木はいちばん上、npm・exe は `dev/`。入れない一覧は `dev/node_modules/`)、`.gitignore`・`.gitattributes`・`.claude/launch.json`・権限の一覧・スキル・CLAUDE.md
- 文書の中のリンク(README・THIRD_PARTY_NOTICES・HANDOVER・操作ガイド)を新しい場所に合わせた。操作ガイドはアプリにも同梱しているので通し番号を上げた

## v346
- 要点: アプリ全体を調べて見つかった不具合をまとめて直した(ユーザー指示「修正すべき点がないかを調査してほしい」「一通り直してほしい。軽いものも、重要なものの後に直すように」)。
  重いもの(グラフのコードが消える・固まる入力・デスクトップ版の閉じる確認と共有フォルダ)を先に、軽いものを後に
- 根の原因と直したこと(重いもの):
  - グラフの「見本の表を作る」(v343)が、グラフのコードを見本で丸ごと書き換え、手で書いた xlim・grid・色などが確認なしに消えた。案内を出すかの判定も、エラーの文言との一致だった
    → 系列の行だけを見本の系列に差し替え、題名・軸の範囲・目盛線・コメントなどは残す(`chartMergeSampleText`。入れたままの見本なら全体を作り直す)。判定はグラフの組み立てが付ける印(`needsTable`)で行う
  - 上限の無い入力で固まる・落ちる(細工した文書や大きな文書):
    - 表の結合の広さ(rowSpan・colSpan)を表の端で切らずに回し、rowSpan: 1e9 の文書で開くのに約 14 秒かかった → 保存・開くの両方で表の端までにする(`tableSpanWithin`。エディタの表の直しと同じ決まり)
    - Markdown の取り込み: 強調の印が閉じない段落で長さの2乗の時間(「 __a」×4万で約 10 秒)。引用・リスト・`<details>` を2万重ねると、固まったあとスタックが溢れ、画面に何も出なかった
      → 強調の中身は 1000 字まで、入れ子は字下げの上限(MAX_INDENT。20 段)まで(深すぎる所は段落の文字として残す)。想定外の例外は状態の欄に出す
    - 表の式の連鎖(A1=A2+1、A2=A3+1 …)が 1500〜3000 段でスタックが溢れて #ERR。溢れは覚えないので、読むたびに辿り直して数秒〜数十秒
      → 辿る深さを 200 段で区切り、区切りを越えたら道の深い方のセルから順に計算して覚えてから計算し直す(`resolveDeepFormula`)。長い輪は #CYCLE
    - ページのつながりの図: ばねの計算の回数に上限が無く(組の数 × 300 回)、2000 ページで約 33 秒 → 手間に上限(組の数 × 回数 ≤ 1200 万)。少ないページの置き場所は前と同じ
  - デスクトップ版:
    - 窓の × で閉じるとき、未保存でも確認が出なかった(Tauri の窓は beforeunload の確認を出さずに閉じる) → エディタが未保存の状態を Rust へ知らせ(`set_unsaved`)、× を Rust 側で止めて OS の確認を出す(`confirm_close`)。確認の間に控えを書く
    - ネットワーク共有(`\\server\share`)のファイルを「Monolio で開く」などで開くと、保存先が `UNC\server\…` という相対パスになり、保存できず外の変更の見張りも止まった → 表示のパスを作る所を1つにし(`display_path`)、共有は `\\server\share\…` に戻す
- 直したこと(軽いもの):
  - デスクトップ版の保存(一時ファイル → 置き換え)が、シンボリックリンクを普通のファイルに置き換え(リンク先は古いまま)、Unix で権限を既定に戻した → リンクはたどってリンク先へ書き、権限を写す。ハードリンクは切れる(半端なファイルを残さないための代償。コメントに書いた)
  - デスクトップ版で、確かめの画面を出している間に別の文書が渡されると、前の文書への「OK」で後の文書を開いた → 後から渡された文書について聞き直す。開いている途中に来た要求は、終わってから受ける
  - 外で書き換わって Monolio の文書として読めなくなったファイル(別のアプリが書いている途中など)を、保存で確かめずに上書きした → 確かめてから(「やめる」なら保存を止める)
  - Mermaid の図の無害化で、子の要素の `xmlns` 属性が残っていた(説明と食い違い。悪用できる形は無かった) → 捨てる
- 直さなかったもの: デスクトップ版のリンク(データベースのリンク)の相対パスで `..` が今のフォルダの外の `.html` も開けること。隣のフォルダの文書へのリンクは正しい使い方で、開くのは利用者がリンクを押したとき、読むのは HTML の文書だけ(無害化を通る)なので、今の仕様のままにした
- テスト(どれも直しを外すと落ちる。赤確認): chartEditFlowSuite `chartSampleTableKeepsHandWrittenLines`・tablePerfSuite `tablePerfHugeSpanOpensFast`・markdownSuite `markdownHostileInputIsFast` `markdownDeepNestingKeepsText`・
  tableCalcEdgeSuite `tableCalcDeepChainValues`・pageGraphSuite `pageGraphManyPagesFast`・saveFlowSuite `desktopReportsUnsavedForClose`・openInDesktopSuite `openRequestOverlapAsksAgain`・fileWatchSuite `watchAsksBeforeOverwritingUnreadableFile`・importSanitizeSuite `mermaidSvgDropsChildXmlns`。
  Rust: `keeps_network_shares_absolute`・`follows_a_symbolic_link_and_keeps_the_permissions`(std だけの部分を切り出して rustc で流した。古い保存の書き方では後者が落ちる)。**Tauri を含む Rust のコンパイルと exe での確かめは未確認**(この環境から crates.io に届かなかった)

## v345
- 要点: 3D のメッシュ(STL・3MF・GLB)を添付すると、文書の中で回す・断面を見る窓になる。保存HTMLでも同じ(Issue #336。ユーザー指示「STL などの 3D のメッシュを表示して、いろいろな角度から見たり、断面を見たりしたい」「HTML でも切ったり回したりできるようにする。そうでないと意味がない」「3MF・STL・GLB の3つ」)
- 作り: 新しいファイル `editor-pwa/mesh-viewer.js`(`window.MeshViewer`)。読む・描く・道具の帯までを1つにし、エディタと保存HTMLで同じ物を使う(保存HTMLには `moduleSource()` で中身をそのまま入れる。3D のある文書にだけ)。
  ブロックの種類は増やさず、添付の見せ方の1つ(`attachmentView` が "mesh"。名前の拡張子 .stl・.3mf・.glb で見る)。保存形式は変えていない
  - 読む: STL(バイナリ・文字)、3MF(ZIP を `DecompressionStream` で開く。部品・配置の変換・単位・basematerials / colorgroup の色・別ファイルの形(p:path)・スライサーの塗り(paint_color・mmu_segmentation)とフィラメントの色)、GLB(ノードの変換・帯と扇・基本の色・頂点の色・疎なアクセサ。Y が上を Z が上に、m を mm に)。圧縮した GLB(Draco・meshopt)は、まだ一言を出して読まない
  - 描く: WebGL2(無ければ WebGL1)。法線は持たず、画面の上の微分で面の向きを出す(1つの三角形 36 バイト)。断面は切る面の外を捨て、切り口はステンシルで塗る(閉じた形のとき)
  - 重さ(ユーザーの心配「重いファイルを開く間に、ほかの表示が遅れたり、操作が重くなったりしないか」への答え): 読み取り(base64 を戻すのも)は Worker。描き直しは動かしたときだけ。8 MB を超えるファイルは「3D で見る」を押すまで読まない。同時に動かす窓は4つまで
- 見せる向き(エディタで決める。ユーザー指示「CAD によって座標系が違うので、読み込んだときの向きを、エディタで整えて設定できるようにしたい。ファイルの座標系はそのままでよい。ビューアには要らない」):
  帯の「上: +Z ▾」(ファイルのどの軸を上にするか。+Z・−Z・+Y・−Y・+X・−X)と「水平に 90°」で、24 通りの向きを選ぶ(鏡に映した向きは作らない)。「元の向き」で戻す。Undo 1手。
  ブロックに `meshOrientation`(保存形式 2.0 の添付のブロックの `orientation`。"+Y 90" の形。そのままなら書かない)を書き、保存HTMLもその向きで見せる(向きの道具は出さない)。
  形式は足しただけ。保存形式の版は 2.0 のまま(今は公開し直すまで互換を置いている。CLAUDE.md「必ず守ること」4)。古い版の Monolio では、ファイルのままの向きで見える
- 作るときに見つけた不具合(直した): 断面のつまみ・選択欄の入力の知らせを、エディタがブロックの文字の入力と受け取り、添付のブロックの文字に枠の中の文字(大きさ・ボタンの名前)を書き込んでいた。
  枠の中の input・change をブロックへ渡さず、枠の中の DOM の変化・入力で行を作り直さない(行の作り直しで WebGL の窓を作り直すと重いので、動画・PDF と同じく枠を新しい行へ移す)
- テスト: meshViewerSuite(新規)。STL が描ける・回す・寄せる・決まった向き・断面と切り口・3つの形式の色・窓は4つまで・行を作り直しても窓が残り添付の文字が変わらない・大きいファイルは押すまで読まず Worker で読む・読めないファイルの一言・見せる向き(エディタで変える・Undo とやり直しで窓も戻る・保存HTMLもその向きで道具は無い・開き直すと戻り、読めない値は外す)・保存HTMLで回せて切れる(3D の無い文書には入れない)・800px で帯が収まる。
  赤確認: Worker を外す・枠を移すのを外す・入力の知らせを渡す・中の変化を数える・行を作り直すときに向きを合わせるのを外す、のそれぞれで落ちる
- 見本(docs/sample・editor-pwa/sample)に L 字の金具(3MF。部品ごとの色。`sample/make-sample-model.mjs` が作る)、操作ガイドに節、構成図を作り直した

## v343
- 要点: グラフの操作を見直した(ユーザー指示「グラフの操作全般を見直して、UI を良くしてほしい」)。設定のペインの中の UI と、グラフを入れたときの流れ
- 根の原因と直したこと:
  - 系列の色: 系列の行に10色の見本と自由に書く欄を常に並べていて、ペインの大半が色の四角で埋まり、右端の欄が切れていた(ユーザーの指摘「色を常時全部表示させておくのはセンスがない」)。
    → ラベルの右に今の色の四角を1つだけ置き、押すと一覧(10色・ほかの色・自動に戻す)が開く。見た目は書式の道具の色の一覧と同じ部品(P20)。自動のときは四角に斜めの線
  - データの表の選択欄が「表へ移動」と並んで狭く、表の名前が切れていた → 欄をペインの幅いっぱいにし、「表へ移動」は見出しの行の右に。長い名前は乗せると全部読める
  - 表の無い所にグラフを入れると、入れた直後から「読み取る表が見つかりません」(エラー1件)だった → エラーではなく案内と「見本の表を作る」(グラフの上に表を作り、グラフがその表を読む。Undo 1手)
  - ペインに × が無かった(提案・文書チェック・操作ガイドのパネルにはある) → × で閉じる
  - 分類の軸(月など文字の軸)のとき、指定できない軸の範囲の欄が灰色のまま注意書きと一緒に場所を取っていた → 欄ごと隠す
  - 値の範囲を表から選び直しても、ラベルが前の列の見出しのままだった(製品B の列なのにラベルが製品A) → ラベルがアプリの入れた見出しのままなら新しい列の見出しにする。自分で打ったラベルは変えない(P19)
  - つまみのメニューにグラフの項目が無かった → 「グラフの設定を開く」「コードを表示/隠す」
  - 色の一覧の Esc でペインごと閉じていた(作る途中で見つけた) → 一覧だけを閉じる
- 入れなかったもの(ユーザーの判断): 種類の並びは散布図から(散布図をいちばん使う)のまま。グラフを入れたときに値の列を全部系列にする案は採らない(系列ごとに種類を選んで、縦棒と散布図などを組み合わせて使うため)
- テスト: chartEditFlowSuite(案内と見本の表・軸の範囲を隠す・色の一覧・ラベルが列に付いていく・× とつまみのメニュー。直しを外すと5項目が落ちる。赤確認)。
  chartStyleSuite の色の確かめを一覧の形に、chartAxisSuite の分類の軸の確かめを「隠す」に、chartPieSuite の切り替えの確かめを Y の範囲の欄にした。HANDOVER §4.80

## v342
- 要点: ヘルプ → 「操作ガイド」で、使い方(docs/usage.md)をアプリの中で読めるようにした(ユーザー指示。全体の見直しで残っていた「操作ガイドをアプリの中で開く項目」)
- 根の原因: 操作ガイドは docs/usage.md にあるだけで、アプリの中からたどれなかった(ヘルプにあるのはショートカットの一覧と機能見本だけ)
- 直したこと:
  - 文書を置き換えずに、提案・文書チェックと同じ置き場のパネルに出す(広い画面は右、狭い画面は下。右のパネルは同時に1つ)。読みながら試せる
  - 中身は同梱した `editor-pwa/guide/usage.md`(docs/usage.md と同じもの)を、Markdown の読み込みと同じ部品(`markdownToPages`)で HTML にする。パネルの頭に章の目次
  - リンク: http・https は開く(デスクトップ版は既定のブラウザ)、ガイドの中の見出しへはパネルの中で移る、相対リンクは文字だけ(リンクだけの「READMEに戻る」の段落は消す)
  - コマンドパレットの「操作ガイド」からも開ける。ガイドのヘルプの節を、今のメニューに合わせて書き直した。HANDOVER §4.79
- テスト: usageGuideSuite(右・下の置き方を外すと `guideOpensBesideDocument`・`guideBelowWhenNarrow`、リンクの直しを外すと `guideLinksCleaned` が落ちる。赤確認)。同梱したガイドが docs/usage.md と同じ中身かも見る

## v341
- 要点: Obsidian のようなページどうしのつながり。①「[[」でもページへのリンク(ユーザー指示「両対応しよう」)、②「[[」で無いページを作ってリンク、③保存HTMLにも被リンク、④ページのつながりの図(②〜④はユーザー指示「1・2・3 全部欲しい」。③の見せ方は 2-B「題名の横」、④はエディタだけ、をユーザーが選んだ)
- ②「[[」で、まだ無い題名を打つと、一覧の最後に「「…」を作ってリンク」。選ぶとその題名のページができ、印がそこを指す(今のページのまま。ページのブロックは置かないので、目次では未分類)。
  Ctrl+Z 1回でページも印も消える。同じ題名のページがあれば出さない。「@」では出さない(メールアドレスなどを打ち続けたときに Enter を取らないため)
  - 根の原因(見つけた不具合): 「[[」は空白も語に含めるので、Esc で閉じても続けて打つと一覧が開き直し、Enter で思わずページを作った。Esc で閉じた「[[」の位置を覚えて、その続きでは開かない(「@」は空白で語が切れるので今までどおり。Esc の後に打ち続けると開き直す)
  - テスト: pageMentionSuite の `mentionWikiCreatesPage`(作る候補を外す・Esc の覚えを外すと、どちらも落ちる。赤確認)
- ③ 保存HTMLの被リンク: 題名の右に、エディタと同じリンクの印と数(details)。押すと「このページへのリンク」の一覧、行を押すとリンクのある所へ移って閉じる。Esc・ほかを押しても閉じる。紙には刷らない
  - 根の原因に近い整理: つながりの数え方を `fmt.pageLinkEdges` の1か所にまとめた(エディタの被リンクは app.js で自分で数えていた)。エディタの被リンク・保存HTMLの被リンク・④の図が同じ結果を使う。行の説明も `fmt.backlinkDescription` の1か所。HANDOVER §4.78
  - 被リンクのある文書は、リンクのある所のブロックを錨の包み(div.block-target)で包むので、保存HTMLの出力が変わる
  - テスト: pageBacklinksSuite(新規。被リンクを書き出さないと落ちる。赤確認)
- ④ ページのつながりの図: 表示 → ページのつながり(コマンドパレットにも)。ページを点、ページどうしのリンクを線に(2ページの間は1本。ページのブロックは実線、ほかは点線)。
  今のページは色つき。リンクの無いページは下の段に並べる。点を押す(Tab で選んで Enter)とそのページへ。置き場所は毎回同じ(乱数を使わない)。図の形は新しいファイル page-graph.js(窓と動きは app.js)
  - テスト: pageGraphSuite(新規)
- ① 「[[」でもページへのリンク
  - 「[[」(全角の「［［」も)に続けて打つと、「@」と同じページ・日付の一覧が出る。選ぶと「[[…」が消えてページの印が入る(Ctrl+Z 1回で「[[…」へ戻る)。
    題名に空白があるので、「[[」の後ろは空白も語に含める(括弧と改行は含めない)。「]」を打つと閉じる。前の文字は問わない(「@」はメールアドレスと分けるため、英数字の後ろでは出さない)
  - 印・保存形式は「@」と同じ(形式は変えていない)。機能見本の説明の文に「[[」を足した
  - テスト: pageMentionSuite に `mentionWikiBrackets`(「[[」の判定を外すと落ちる。赤確認)

## v340
- 要点: 保存HTMLの「Monolio で開く」で、デスクトップ版の Monolio で開き直して編集できるようにした(Issue #329。ユーザー指示「ボタンを押したら自動で Monolio で開き直されるようにできないか」→「デスクトップ版でよい」)。
  保存HTMLをブラウザで開いても、Monolio で開けば編集できることがどこにも書かれていなかった(全体の見直しの提案 5)。このボタンが、その案内も兼ねる
- 保存HTMLのボタン(document-format.js の portableOpenAppRuntimePart・document-style.js)
  - file: で開いたときだけ、右上の角に「Monolio で開く」を出す(画面を動かしても同じ所。紙には刷らない。Web 上・エディタの中では出さない)。置き場はユーザーが選んだ(右上・右下の案から右上)
  - 押すと `monolio://open?file=<この文書の file: の場所>`(# から後は渡さない)。ブラウザが最初に「開きますか」と聞くのは、ブラウザの決まり
  - 押してもしばらく画面から離れないときは「Monolio が開かないときは、デスクトップ版が入っているか確かめてください(入れてから、もう一度押してください)」と出す。アプリが開いて画面から離れたら消す。
    入っていないと決めつけない: Chrome は「開きますか」と聞く間も画面から離れないので、答えている途中と見分けられない(exe で確かめたとき、入っているのに出た)。配布の場所は公開し直すまで無いので、リンクは付けない
  - アイコン `edit`(鉛筆)を UI_ICONS に足した(Monolio のために描いたもの)
- デスクトップ版の受け口(src-tauri/src/main.rs)
  - `tauri-plugin-deep-link` で monolio:// を OS に登録する(起動のたびに今の exe へ向け直す。入れていない exe でも効く)。`tauri-plugin-single-instance` で、起動中なら2つ目を立てずに今の窓へ渡し、窓を前に出す
  - 受けるのは、引数1つで、実在する .html / .htm を指すものだけ(`monolio://open?file=<file: の場所>` か、エクスプローラーの「プログラムから開く」の場所)。それ以外(http: の場所・ほかの種類・フォルダ・無いファイル)は捨てる(`requested_path_from_args`)。
    中身はふつうの「開く」と同じ無害化を通る。受けた場所は、画面が受け取る(`take_requested_document`)まで持つ
  - 画面(app.js の openRequestedDocument): 起動の終わりと、起動中の知らせ(`monolio-open-request`)で受け取る。保存していない変更があれば先に確かめる。開いたファイルは次の Ctrl+S の保存先
  - 部品は、今の tauri(2.11)のまま入る版(deep-link 2.4・single-instance 2.4)。実行時の依存が 305 → 354 個になり、表記(THIRD_PARTY_NOTICES.md・src-tauri/legal/)に足した(すべて MIT・Apache-2.0・CC0 の系統)。HANDOVER §4.77
- テスト: openInDesktopSuite(file: のときだけ出る・行き先・紙に刷らない・案内・Web 上で出ない・起動のときに渡された文書を開いて上書きの保存先にする・起動中は先に確かめる)。
  ボタンのランタイムを外す・受け取りを外す・案内を消す所を外すと落ちる(赤確認)。受け口が .html と file: だけを受けることは `cargo test` の open_request_tests。
  保存HTMLの黄金ハッシュ(portablePagesSuite)を更新した。exe での確かめは PR に書いた
- 見本(docs/sample・editor-pwa/sample)と構成図を作り直した(保存HTMLのランタイムが変わったため)

## v339
- 要点: 保存→開き直しの往復を、ランダムな文書で確かめる性質テスト(roundTripPropertySuite。Issue #330)を足し、見つかった不具合を2つ直した
- ① 段組みの直後の深い兄弟の字下げが、開き直すと消えた
  - 根の原因: 木を平らな並びに戻す1か所(document-format.js の flatBlocksOfTree)の「兄弟の深さの決まり」(前の兄弟より深い兄弟は浅くする)が、段組みの後ろでも、
    段組みより前の兄弟の深さで縛っていた。平らな並びでは段組みが前の兄弟を閉じる(段組みは子を持たない)ので、書き出し(blockTreeOf)は段組みの直後の深い
    ブロックを「字下げを飛ばした兄弟」として書く。読み込みだけがそれを崩れた木と見て、字下げを 0 に戻し「字下げを直したブロックが 1 個」と出していた
  - 直したこと: 段組みの節を読んだ後は、前の兄弟の深さの縛りを外す(注記の「段組みは後ろの兄弟の深さを縛らない」のとおり)。外から貼った木(Notion の入れ子)も同じ関数を通る
  - テスト: blockTreeSuite の `blockTreeIndentAfterColumnsKept`(段組みの直後で Tab → 保存 → 開き直す)。直しを戻すと落ちる(性質テストの往復・アプリも落ちる。赤確認)
- ② 行末の Shift+Enter で作った空の行が、開き直すと消えた
  - 根の原因: 本文の最後の改行1つは画面に見えない(app.js の serializeBlockText はそれを落としてモデルにする。書き出しの format2TextOfInlineHtml も同じ)。
    その逆向き(モデル → 画面で、見せるための改行を1つ足す)が、モデルから描く2か所に無かった。平文の段落(renderInlineContent)は開き直すと空の行が見えなくなり、
    書式つきの段落(保存形式 → html の inlineOfFormat2Text)は末尾の <br> が1つだけになって、次の保存で改行そのものも消えた(保存のたびに1つずつ減る)
  - 直したこと: 2か所とも、モデルの文字が改行で終わるときに見せるための改行(平文は `\n`、html は `<br>`)を1つ足す。保存HTMLの本文も同じ関数で描くので、ブラウザで開いても空の行が見える
  - テスト: 新しい softLineBreakSuite(平文・書式つきで、Shift+Enter → 保存 → 開き直す を2回。保存HTMLの見え方も)。直しをそれぞれ戻すと落ちる(赤確認)
  - テストの書き換え: keyboardEditSuite の `reopenedTrailingNewlineDeleteJoins` は「開き直した文書の末尾の改行1つは画面に出ない」(直す前の動き)を正として、行末で Delete すると「abcnext」と繋ぐのを見ていた。開き直しても打った直後と同じ(空の行で Delete すると改行1つを挟んで繋ぐ。`shiftEnterDeleteJoinsWithOneNewline` と同じ結果)を見るように直した(直しを戻すと落ちる。赤確認)
- ③ 性質テスト
  - 自前の小さな生成器(依存は足していない)。種から決まった文書を作り、落ちた例は小さくして種と一緒に出す。往復・冪等・無害化の決まり・画面(メモリ上)の文書の4つを見る。
    期待する形はテストの側で決まりから作る(コードの normalizeBlockTree を使うと、同じ間違いが期待にも入って隠れる)。docs/checklist/format-files.md

## v338
- 要点: 全体の見直しの 6 のうち3つ(ユーザー指示「想定外のエラーを受ける所・app.js の分割の続き・型の検査は、やってほしい」)。①思いがけない誤りを受けて知らせる、②表の形を table-model.js に分けた(#207 の5回目)、③型の検査で本物の誤りになる種類を見張る。PR ごとに GitHub で自動のテストを流す件は、ユーザーの判断で保留(HANDOVER §6.1)
- ① 思いがけない誤りの知らせ
  - 根の原因: 捕まえていない例外・Promise の失敗は、コンソールに出るだけで利用者には何も出なかった。画面と文書の中身がずれたまま編集が続くことがあった
  - 直したこと: app.js のいちばん先で受ける(起動の途中の誤りも)。押すまで消えない知らせで「保存してから開き直してください」と伝え、変更ありなら未保存の控えをすぐ書く(ふだんは最初の編集から 2 秒後)。編集は止めない。ResizeObserver の知らせ・やめた操作(AbortError)・ほかの所のスクリプトの誤りは出さない。3 秒の間に続けて起きた誤りでは出し直さない。HANDOVER §4.76
  - テスト: unexpectedErrorSuite(受ける所を外すと `unexpectedErrorShowsNotice`・`unexpectedErrorKeepsDraft` が落ちる。赤確認)
- ② 表の形(table-model.js)
  - 表のセルを作る・整える(行ごとの列数・結合の写し・セルの書式の鍵)と、データベースの列の種類を app.js から分けた(約300行・18個の名前。画面には触らない)。`TableModel.create({ forgetTableCalc })`。表の計算の道具より前に作る(計算の道具が tableRows を使う)。中の文は変えていない。HANDOVER §4.51
  - テスト: appSplitSuite に `tableModelWorksWithoutApp`(窓口だけで壊れた表を直し、その tableRows で式を計算できる)と、配る所・読み込みの順・写しが残っていないかを足した(index.html から外すと落ちる。赤確認)
- ③ 型の検査
  - 調べたこと: 全部の型を見ると約700件。うち約670件は「window の窓口・画面の部品の型が分からない」という形の上の指摘、残りの23件も推論の外れで、本物の不具合は無かった。
    使われていない変数・関数・届かない処理・case の書き落としは 0 件だったが、守る見張りが無かった
  - 直したこと: scriptNamesSuite(定義の無い名前の見張り)に `scriptTypeChecksClean` を足し、使われていない変数・関数(呼び出しの形に合わせた使わない引数は除く)・届かない処理・case の書き落とし・window の窓口の名前の書き違いを 0 件に保つ。窓口の名前は tests/browser-globals.d.ts の `interface Window` に並べた
  - テスト: 使われていない変数を1つ足す・`window.DraftStore` を書き違えると `scriptTypeChecksClean` が落ちる(赤確認)

## v337
- 要点: アプリ全体を見直して挙げた 1〜4 を入れた(ユーザー指示「1から4を順にやってください」)。①保存していない内容を失わない仕組み、②初めての人への入口、③画面の言葉を日本語に統一、④狭い画面で右のパネルが本文を隠さない
- ① 保存の状態と未保存の控え
  - 根の原因: 保存していない内容はメモリの中だけにあり、ブラウザ・アプリが落ちると消えた。守りはタブを閉じるときの確認だけ。「変更あり」「保存済み」は読み上げ専用の欄に入るだけで画面に出ず、タブの題名もいつも「Monolio」だった
  - 直したこと: メニューの帯の右に「ファイル名・保存済み / 未保存の変更あり」を出し、保存できたら少しの間「保存しました」。タブの題名は「● 名前 — Monolio」。変更ありの文書を、保存と同じ HTML にしてこの端末の中(IndexedDB。`draft-store.js`)へ控え、次に開いたときに「未保存の控え n」から戻す・捨てる。ほかのタブが編集中の控えは出さない(Web Locks)。保存した・捨てる確認に答えた・一覧で捨てた、のどれかで消える(勝手には消さない。P26)。HANDOVER §4.75
  - テスト: draftRecoverySuite(控えを書く所を外すと落ちる。赤確認)
- ② 初めての人への入口
  - 直したこと: ヘルプのメニュー(ショートカットの一覧・機能見本を開く)。機能見本はアプリに同梱した(`editor-pwa/sample/monolio-features.html`。docs/sample の日本語版と同じもの。`sample/build-sample.mjs` が両方に書く)。新しい文書は空の段落1つで始める(以前は見本の見出し・段落・ToDo が入っていた)。ブロックの一覧は、よく使う順(以前は先頭の 11 個が見出しとトグル見出し)
  - テスト: helpMenuSuite。見本の3ブロックに頼っていたテストは、`tests/lib.mjs` の `seedStarterBlocks`(同じ3ブロックの文書を「開く」で読ませる)から始める
- ③ 画面の言葉
  - 直したこと: メニューの帯(ファイル / 編集 / 表示 / 添付 / ヘルプ)と項目、書式の道具・検索の欄の説明、未保存の確認、空のブロックの案内、読み上げ用の知らせを日本語にした。ブロックの一覧・つまみのメニュー・コマンドパレットは名前も説明も日本語(`menuDisplay` の1か所。英語の名前は `/table` などの絞り込みにだけ使う)
  - 残したもの: 保存HTMLにも出る文字(「Table of contents」「Missing attachment」など。document-format.js)、題名の既定の「Untitled」、読み上げ用の「Edited」、フォントの名前、色の見本の読み上げ用の名前(「Red text color」など。色の名前は保存形式と同じ一覧から取る)。言語の切り替え(#13)は作っていない
- ④ 右のパネル(提案・文書チェック)
  - 根の原因: 画面の幅が 1100px 未満のとき、パネルを本文の右に重ねる決まりだった。800・900・1000px で本文の右 292px が隠れた(1100px・1280px では重ならない)。置き方は開閉のときにしか決めず、開いたまま幅を変えると前の幅のままだった。表の道具の帯は、右に並んだパネルの下に右の端が隠れた
  - 直したこと: 狭い画面ではパネルを下に出し(`html.side-pane-below`)、本文の下をその高さぶん空ける。表の道具の帯・知らせはパネルの上。置き方は `syncSidePaneLayout` の1か所で、画面の幅が変わったときにも決め直す。広い画面では、表の道具の帯をパネルの手前で止める
  - テスト: sidePaneLayoutSuite(800・1000・1280px。下に出す CSS を外すと4件落ちる。赤確認)
- テストの土台: この環境(Claude Code の web 版。2026-11 の chromium)では `--in-process-gpu` の Chrome が最初のページを開く前に落ち、全スイートが止まった。立ててすぐ確かめ、落ちるときだけその引数を外して立て直す(`test.mjs`)

## v336
- 要点: 目次の長い項目が、狭い画面(スマホ)で折り返すと次の項目に重なっていたのを直した。保存HTMLとエディタの両方
- 根の原因: 目次の1項目の高さを 30px に固定していた(`.toc a{height:30px}`。document-style.js。エディタと保存HTMLで同じ CSS)。2行に折り返すと、はみ出した2行目が次の項目にかぶった。数字は2行の真ん中に寄っていた
- 直したこと: 高さを「最低 30px」にし、上下の余白で1行のときを今までと同じ 30px にした。数字は1行目の文字にそろえる。1280px・800px では見た目は変わらない(1行の項目だけのため)
- テスト: headingNumberSuite の `tocLongItemsWrapWithoutOverlap`(390px で保存HTMLとエディタの目次に重なり・はみ出しが無く、数字が1行目にある。1280px では全項目 30px)。直しを戻すと落ちる(赤確認)。保存HTMLの CSS が変わったので portablePagesSuite の黄金ハッシュを差し替えた

## テストだけの変更(v335 のあと。通し番号は変えない。Linux でだけ落ちる2件)

要点: Linux の全テストで単独でも落ちていた2件を、環境の違いでは落ちず、本当の不具合なら落ちる形にした(アプリは変えていない)。

- 根の原因:
  - `unifiedRowsMatchSaved`(renderUnify3Suite): PDF をその場で表示できない環境(`navigator.pdfViewerEnabled` が false。Linux のテストの Chromium)では、エディタは PDF の枠を初めから「表示できません」の知らせで描く。保存HTMLも開いたときにランタイムが同じ置き換えをするが、テストは置き換える前の保存HTMLと比べていた
  - `treeOpsSameAsBaseline`(treeOpsSuite): 上下の矢印でブロックを移ると、キャレットは前の横の位置に近い文字へ着く。着く文字は字の幅で決まり、控え(tree-ops-golden.json)は Windows の書体で取ってある。Linux は字が広く、矢印の歩きで1文字・Shift+↓ で選ぶ終わりが1文字ずれた
- 直したこと:
  - PDF: 表示できない環境では、保存HTMLの側にもランタイムと同じ置き換えを当ててから比べる(表示できる環境では今までどおり)
  - 矢印の歩き: 例の文書の文字の幅を測り、控えを取った環境(Windows。509px)と違うときは「どのブロックに着いたか」だけを比べる。同じときは今までどおり文字の位置まで比べる
  - 切り取り(`crossCut:s1-l3`): Shift+↓ のあとに Shift+End を足し、選ぶ終わりを字の幅によらない行の末尾にした(Windows の答えは控えと同じ)
- テスト(赤確認): Linux では直す前に単独でも2件落ち、直した後は通る。Windows でも PDF を表示できない環境をまねると、直す前は同じ PDF の4行で落ち、直した後は通る

## v335

要点: 文字色を付けた文字にリンクを付けると、リンクが文字色(赤など)で出ていた(保存形式 2.0 から。2.0 の前は青)。リンクはいつもリンクの色(青)で出すことにした
(Issue #281。ユーザー決定「案B: リンクはいつも青」。案A「文字色のまま(Notion と同じ)」と比べて選んだ)。
- 根の原因: 2.0 では文字色が a.doc-link の中の span(自由な色は style の color・パレットの色は .c-…)に付くので、a の青より内側の文字色が見えていた。
- 直し方: 本文の見た目の正(document-style.js。エディタと保存HTMLで共有)の1か所に「a.doc-link の中の文字色は a の色を使う」規則を足した。文書の文字色のデータは消さない
  (見せ方だけ。背景色はそのまま残る)。自由な色は style に書かれるので !important。Markdown の書き出しは色を持たないので変わらない。
- テスト: linkSuite の `coloredLinkStaysLinkColor`(自由な色・パレットの色・背景つき。エディタと保存HTML)・`coloredLinkKeepsBackground`。赤確認: 規則を外すと前者だけ赤。
- 保存HTMLの黄金ハッシュ(portablePagesSuite)を意図して更新した(リンクの CSS は全文書の土台に入る)。

## v334

要点: 文書チェックと提案の右の窓で、下へスクロールすると頭(題名・×)も流れて見えなくなり、閉じるには上まで戻す必要があった(Issue #293)。頭を窓の上に残し、その下だけがスクロールするようにした
(ユーザー指示「文書チェックという文字と × ボタンは固定で、その下だけスクロールする」)。
- 根の原因: 2つの窓はどちらも窓全体が1つのスクロールの箱で、頭もその中にあった(同じ作り)。共通の頭(`.sg-pane-head`)を sticky にし、窓の上の余白ごと覆う(流れる中身は頭の下に隠れる)。
  スクロールしていないときの題名の位置は変わらない。直したのは共通の1か所で、提案の窓も同じく直る(1280px・800px とも)。
- テスト: documentCheckSuite の `checkPaneHeadStaysOnTop`・suggestSuite の `suggestPaneHeadStaysOnTop`(提案 12 件の文書)。赤確認: CSS を戻すと両方赤。

## テストだけの変更(v333 のあと。通し番号は変えない。スイートの登録漏れの見張り)

要点: スイートのファイルを作って test.mjs への登録(import と SUITES)を忘れると、そのテストは黙って流れず、全テストは緑のままだった。
新しい suiteRegistrySuite が、tests/suites/ の全ファイルが import され SUITES に入っていることを見る(`suiteFilesAreRegistered`)。今は抜け 0(191 本)。
- 赤確認: 登録していないファイルを置く → 赤(notImported)。import はあるが SUITES から外す → 赤(notListed)。戻すと緑。HANDOVER §5 に一言足した。

## v333

要点: 200 行を超えていた関数4つを、名前の付いた小さな関数に分けた(動きは変えていない。中の文は変えずに場所を移した)。
- **renderBlockCore**(352 行 → 本体 約 30 行): 行の外枠(`renderBlockRow`)・つまみ(`renderBlockHandle`)・芯の受け口(`attachEditingCoreListeners`)と、
  種類ごとの編集の層(`editLayerOf` が種類から選ぶ `editLayerTodo`・`editLayerToggle`・`editLayerChart` など 15 の関数。どれにも当たらない段落・引用・見出しは `editLayerText`)。
  新しい種類の編集の層は、`editLayerOf` に1行足して関数を書く(HANDOVER §4.72。P28「エディタは閲覧版 + 編集の層」が関数の形で見える)。
- **openTableFilterMenu**(275 行 → 本体 約 75 行): 値の数え上げ(`tableFilterValueCounts`)と、窓の部品(`buildTableFilterCondition`・`buildTableFilterValueList`・
  `buildTableFilterJoin`)。部品はどれも要素と値を読む口(`read`・`hiddenValues`・`value`)を返す。
- **onTableKeydown**(237 行 → 93 行): 長い4つの処理を `cancelTableCellEdit`・`moveTableCellByTab`・`moveTableCellByEnter`・`moveTableCellVertically`・
  `moveTableCellHorizontally` へ。上下・左右は「移ったら true」を返し、移らなかったときは今までどおり最後の「表の外へ出る」へ落ちる。
- **renderTableRangeHandles**(203 行 → 本体 43 行): v261 の「先に全部測ってから、まとめて足す」を、測る(`measureTableRangeMarks`)と足す
  (`buildTableRangeMarks`。中では測らない)の2つの関数に。
- 確かめ: 定義の無い名前・使われていない名前はどちらも 0。関係するスイート(描き方・絞り込み・表のキー・表の印)を絞って流し、全テスト。

## 文書だけの変更(v332 のあと。通し番号は変えない。FEATURE_TEST_CHECKLIST の整理)

要点: FEATURE_TEST_CHECKLIST.md(2,081 行)を 238 行に。不具合とテストの対応表(152 行)と今も効く方針は本体に残し、機能ごとの確かめの説明(44 節)は
文を変えずに `docs/checklist/` の分野ごとの6ファイル(編集・複数ページ・表とグラフ・保存形式と添付・そのほかの機能・開発の土台)へ移した。本体に節の索引を置いた。
- 元の行がすべて新しいファイルのどこかに残っていることを、スクリプトで突き合わせた。移したファイルのリンクは切れていない。
- HANDOVER §3.2 の対応表の突き合わせのスクリプトは、表の終わりを「`## 表` の見出し」で探していた(その節を移すと壊れる)ので、「表の後の最初の見出し」で探すようにした。
- 対応表の1行で、テストの名前ではない場合の名前(`multiTab:l2-t1`)を名前の印で囲んでいて、突き合わせで「問題の行」に数えられていたのを直した(問題の行 0)。
- CLAUDE.md の「最初に読むもの」を直した。

## テストだけの変更(v332 のあと。通し番号は変えない。全テストの組の数を空きメモリでも決める)

要点: 全テストがときどき1件だけ落ちる揺れの根は、メモリ不足だった。組の数をコアの数だけで決めていたのを、始める時点の空きメモリでも上限を決めるようにした。
- 再現: 14 コア・メモリ 15.4 GB(空き約 6.6 GB)の機械で、10 組の全テストを 4 回 → 2 回揺れた(書体のボタンを押す操作が 2 秒で終わらない・「その文書は無い」の知らせが 5 秒で出ない)。
  そのときテスト用の Chrome が 7.5〜8.2 GB を使い、空きは最小 0.2 GB。同じスイートを単独で 30 回流しても揺れない(負荷だけでは起きない)。
- 7 組で 4 回 → 4 回とも揺れず、空きは最小 1.3 GB(全テストは約 205〜215 秒 → 約 260 秒)。
- `tests/parallel-jobs.mjs` の `chooseJobs`: コアの数で決まる上限(10)と空きメモリで決まる上限(1組 0.75 GB・1 GB 残す)の小さい方。最初の行に組の数と理由を出し、report の `parallel.jobsPlan` にも残す。
- テスト: 新しい parallelJobsSuite(この機械の条件で 7 組・メモリが十分なら今までどおり・コアの少ない機械は 2 組・最低 1 組・--jobs の指定が勝つ)。赤確認: コアだけで決める形に戻すと `parallelJobsFollowFreeMemory` が赤。
- HANDOVER §5・CLAUDE.md のテストの節を直した。

## v332

要点: 見直し(2026-11-02)で見つけた小さな片付け。動きは変えていない。
- **使われていないコードを消した**(TypeScript の「宣言したのに使っていない」で探した。アプリの全スクリプトで 0 件になった): app.js の包み関数 `insertRecordsAt`・`derivePageTree`
  (呼ぶ側はどれも `fmt.` を直に使っていた。`fmt.insertRecordsAt` を直に呼ぶ所はほかに無く、構造の版の上げ忘れは無い)、使っていない読み込み `rawTableCellText`・`tableCellNumber`、
  使っていない変数 `moved`(moveBlockGroupTo)。document-format.js の `format2PartLabel`(どこからも呼ばれていなかった)。
- FEATURE_TEST_CHECKLIST: 不具合とテストの対応表に残っていた、v206 で外したテストの名前4つを今のテストに差し替えた。版の説明の `formatVersionIs10` を `formatVersionIs20` に。
- DESIGN_PRINCIPLES.md: 「書くのはテックリードだけ」を、今のやり方(原則を読み取ったセッションが出典付きで書く)に改めた。

## テストだけの変更(v331 のあと。通し番号は変えない。残りの詰め合わせの11本を機能ごとに分けた)

要点: 不具合の詰め合わせだった appFix2・dataLossFix・editFix・editKeysFix2・lockTableFix・lowFixEdit・lowFixUi・miscFix・pasteFix・smallFix3・visualFix の11本を、
機能の名前の31のスイートへ分けた(CLAUDE.md「スイートは機能の名前で付ける」)。確かめの中身(操作と判定)は変えず、ページの開き方と準備だけ新しいスイートの中へ移した。
- appFix2 → richPasteSuite・searchInputShortcutSuite・titleUndoSuite
- dataLossFix → attachmentRecordSuite・pageSelectImeSuite・tableRangeEditSuite
- editFix → replaceInChipSuite・slashConvertSuite
- editKeysFix2 → markdownLineStartSuite・slashMenuTrailingSuite・todoEnterStartSuite
- lockTableFix → pageLockDeleteSuite・chartFollowTableSuite・tableMergeDeleteSuite
- lowFixEdit → enterUndoKeysSuite・figureRefSlashSuite・replaceAllCountSuite
- lowFixUi → tocFollowSuite・pageOpenSuite・searchBarNarrowSuite
- miscFix → findPopoverSuite・pageLinkShiftTabSuite・savedContentSuite
- pasteFix → pasteFormatSuite・replaceNewlineSuite・markdownSameTypeSuite
- smallFix3 → blockMoveDropSuite・slashMenuCloseSuite
- visualFix → viewLayoutSuite・pageBackScrollSuite・chartLongTitleSuite
- 前の確かめが開いた文書に頼っていたのは1か所だけ(appFix2 の検索バーの Ctrl+S/O/P が、貼り付けの確かめで開いた段落を使っていた)。searchInputShortcutSuite の頭で同じ段落の文書を開く。
- 出力ファイルの名前の接頭辞を、新しいスイートの名前に変えた(並べて流しても重ならない)。
- 「ページエラーが無い」の項目(dataLossFixNoPageErrors・miscFixNoPageErrors・pasteFixNoPageErrors・visualFixNoPageErrors)は、項目の名前を変えず、それぞれ新しい1つのスイート
  (tableRangeEditSuite・findPopoverSuite・pasteFormatSuite・viewLayoutSuite)が持つ。見張る範囲は、そのスイートの確かめだけになった。
- 分ける前と後で、判定の件数(103 件)・項目の名前(140)・結果がすべて同じことを確かめた。

## テストだけの変更(v331 のあと。通し番号は変えない。bugFixSuite を機能ごとに分けた)

要点: 2026-08〜09 の不具合の詰め合わせだった bugFixSuite(1,272 行・36 の確かめ・判定 91 件)を、機能の名前の11のスイートへ分けた
(CLAUDE.md「スイートは機能の名前で付ける」)。確かめの中身は文を変えずに移した。
- enterBackspaceSuite・codeChartEditSuite・tableStructureSuite・tableFormulaRefSuite・blockMoveCopySuite・undoGroupingSuite・listMarkSuite・
  boldFormatSuite・saveErrorSuite・tocJumpSuite・multilinePasteSuite。
- 新しいページで確かめる手伝い(`withPage`)と表の操作の手伝いは `tests/fresh-page.mjs` へ移した(`freshPageRunner(context)`)。
- 分ける前と後で、判定の件数(91 件)・項目の名前・結果がすべて同じことを確かめた。1本で約 75 秒かかっていたのが、分けて並べて流せるようになった。
- 残っている詰め合わせのスイート(appFix2・dataLossFix・editFix・editKeysFix2・lockTableFix・lowFixEdit・lowFixUi・miscFix・pasteFix・smallFix3・visualFix)は手を付けていない。

## v331

要点: document-format.js(7,849 行)から、役割の違う2つを分けた(Issue #207 の4回目。動きは変えていない)。document-format.js は 6,677 行。
- **code-highlight.js**(コードの言語と色分け。約 380 行): document-format.js より前に読み、document-format.js が `window.CodeHighlight.create({ escapeHtml })` で作って、
  今までと同じ名前で窓口に載せ直す(app.js・テストの `fmt.codeTokens` などはそのまま)。
- **markdown.js**(Markdown の書き出しと読み込み。約 800 行): document-format.js の後に読み、窓口の関数を使う。app.js は `window.DocumentMarkdown` を呼ぶ。
  窓口から Markdown の3つを外し、Markdown が使う `isHeadingType`・`headingRefTitle` を足した。
- 2つとも index.html・service-worker.js の ASSETS・src-tauri/stage-frontend.mjs の ASSETS に足した。JS の構成図(docs/architecture/)を作り直した。
- テスト: appSplitSuite に `codeHighlightWorksWithoutApp`・`markdownWorksWithoutApp` と、読み込みの順・写しが残っていないかの見張りを足した。HANDOVER §4.51。

## 文書とテストだけの変更(v330 のあと。通し番号は変えない。JS の構成図)

要点: アプリの JS がどのファイルに分かれ、それぞれ何の機能で、どれがどれを使うかの図を、Monolio の保存HTMLで置いた(ユーザー指示)。
- **構成図** `docs/architecture/monolio-architecture.html`: 全体の流れ図(エディタ本体 → 機能ごとのファイル → 土台、使うときに読むもの・デスクトップ版・保存HTML)、ファイルの表(役割・行数・読むとき・出す窓口・使うファイル)、保存HTMLに埋め込む関数、デスクトップ版のコマンド、app.js と document-format.js の中の区切りの表。
- **作り方** `scripts/build-architecture.mjs`(つながりは `scripts/architecture-map.mjs` がソースの `window.名前` から読み取る。役割の説明だけ手で書く)。機能見本と同じく、アプリを開いてアプリの保存と同じ経路で書き出す。
- テスト: 新しい architectureMapSuite(図の指紋がソースと合うか・全ファイルに役割の説明があるか)。決まり: CLAUDE.md に「JS の構成図」を足した。

## v330

要点: app.js の分割の3回目(Issue #207)。提案(§4.37)の文字の差分を `suggest-diff.js` へ移した。挙動は変えていない。

- 移したもの: `suggestHunks`(前の文字と書き換え後の文字から差分の固まりを作る)・`applySuggestHunks`(選んだ固まりだけ当てる)・`applyHunksToInlineHtml`(書式のある段落の html に、印を残して当てる)。約150行。
- 形は1回目・2回目と同じ(`window.SuggestDiff`。本文の書式の無害化と文中の部品の選び方は `create({ sanitizeInlineHtml, MARK_SELECTOR })` で受け取る)。提案の状態・採用・右ペインは app.js のまま。
- 道具は `MARK_SELECTOR`(const)を受け取るので、app.js の中でその宣言より後で作る。
- テスト: appSplitSuite の一覧・読み込みの順に足し、app.js を通さずに差分を作って当てる `suggestDiffWorksWithoutApp` を足した(数と単位を途中で割らない・全部当てると書き換え後の文字・太字の中に入る)。
- SW の版を v330 へ。

## v329

要点: app.js の分割の2回目(Issue #207)。外から貼ったもの(Notion のブロック・ブラウザなどの HTML)をブロックにする部分を `foreign-paste.js` へ移した。挙動は変えていない。

- 移したもの: `blocksFromPastedHtml`(HTML → ブロック。Markdown の読み込みも使う)・`blocksFromNotionClipboard`・文中の書式の写し方(`pastedInlineWalker`・`pastedInlineHtml`)・Notion の文字と色・貼ったコードの言語。約580行。
- 形は1回目と同じ(`window.ForeignPaste`。文書の決まりは `create({ … })` で受け取る。HANDOVER §4.51)。貼る位置・Undo・無害化は app.js のまま。
- 文中の参照のブロックがこの文書にあるかの判定を、app.js の `blockExists` に名前を付けて渡すようにした(中身は同じ)。
- テスト: appSplitSuite の一覧に foreign-paste.js を足した(SW の一覧から外すと `splitFilesAreShipped` が落ちる)。移し忘れの名前は scriptNamesSuite が0件を確かめる。
- SW の版を v329 へ。

## v328

要点: 書式が混ざった範囲へ下線を付けると、取り消し線まで広がる不具合を修正(Issue #296)。

- ブラウザの `execCommand` は下線・取り消し線の操作で別の装飾も変更するため、文字を選択している場合は対象のタグだけを付け外しする。部分的な解除では祖先要素を選択の境界で分割し、他の書式と範囲外の文字を保つ。
- 本文・題名の Ctrl+U も書式バーと同じ処理へ通す。キャレットだけの入力書式は従来どおりブラウザへ任せる。
- `underlineSuite` で報告の操作、部分解除、取り消し線の付け外し、Undo/Redo、保存して開き直した状態を確認する。

## v327

要点: 閉じたトグルまでマウスでドラッグして選ぶと、途中で選択が消え、ブロックをまたいだ選択にならなかったのを直した(Issue #301。Chromium 141 で起きる。Windows の Chrome では起きない)。

- 根の原因: render-unify ③-4(#297)で、トグルの本文を保存HTMLと同じ `<details><summary>` の中に描くようにした。Chromium 141 は、外から `<summary>` の中へマウスでドラッグすると、選択を押した所に畳んでしまう(アプリと関係なく、最小の HTML でも起きる)。そのため、選んだつもりの範囲に Tab などが効かず、キャレットのある1つのブロックにだけ効いていた。クラウド(Linux)の全テストで `treeOpsSameAsBaseline` の `multiTab:l2-t1` が毎回落ちていた。
- 直し方: ドラッグで選んでいる途中に、ブラウザが選択を畳んでしまったら(閉じた範囲になったら)、押した所からポインタの所まで選び直す(`restoreDragSelectionLostByBrowser`。動きの次の描画の前と、離したとき)。選択が残っているときは触らない(ダブル/トリプルクリックの、単語・行の単位で伸ばすドラッグを変えないため)。
- 残したもの: Linux のデスクトップ版(WebKitGTK)では試していない。
- テスト: selectionAcrossSuite に `dragIntoClosedToggleSelectsBlocks` を足した(直しを戻すと Chromium 141 で落ちる。選択を畳まないブラウザでは、直しの有無によらず通る)。
- SW の版を v326 へ。

---

## v326

要点: 画像にマウスを重ねたときのダウンロードカードを、その画像に属する操作として見分けやすくした。

- カードの幅・左右の位置を画像にそろえ、淡い青の背景・青い枠・上向きの吹き出し・薄い影を付けた。画像の枠も同じ色に変わり、通常の添付ファイルのブロックと区別できる。
- 小さな画像でも操作できる最小幅を保ち、長いファイル名は折り返す。動画・PDF にも同じカードを使う。
- 本文の共通 CSS を変更し、エディタと保存HTMLの両方に適用。1280px・800px の画面で画像との位置・幅の一致とはみ出しがないことを確認。

## v325

要点: Mermaid の図・グラフ・画像の添付を、右クリックで取り出せるようにした(Issue #294)。図とグラフは「クリップボードにコピー」「PNG で保存」「SVG で保存」、画像は「クリップボードにコピー」「保存」。エディタ(ブラウザ版・デスクトップ版)と、保存HTMLをブラウザで開いた読み手側の両方に出る。

- ユーザー指示(要旨): Mermaid の図などを右クリックしたとき、図をコピーできる仕組みがほしい。少なくとも「クリップボードにコピー」と「ファイルとして保存」。保存では SVG か PNG かを選べるようにしたい。
- 決めたこと(推す案。ユーザーに伝えてある): コピーは PNG の画像としてクリップボードへ。PNG は図の元の大きさ(拡大表示の 100%)の2倍の細かさで、背景は白。画像は元のファイルのまま(コピーだけは、クリップボードに入れられる形が PNG だけなので、PNG 以外は PNG に描き直す)。数式は対象外。ファイル名は図表の題名(「図1:」の番号は除く)、無ければ figure。
- 開き方: 右クリック(押した所に出る)、図・画像を選んで Shift+F10・メニューのキー(図の左上に出る)。メニューの中は ↑↓ Home End・Enter・Space・Esc(図へ戻る)・Tab(閉じる)。ロック中のページでも使える(読むだけの操作)。Mermaid の図も Tab で選べるようにした(グラフ・画像と同じ)。
- 見た目はページ目次の右クリックメニューと同じ形(.popover.page-menu・.menu-item)。**メニューの規則を1か所にした**: style.css にあった .popover・.menu-item・.menu-icon・.menu-title・.menu-desc の規則を document-style.js の SHARED_CSS.menu へ移し、エディタのメニュー全部と保存HTMLの図のメニューが同じ規則を使う(値は変えていない)。
- 動きの核は document-format.js の1か所(figureTargetOf・figureSvgText・figurePngBlob・imagePngBlob・copyPngToClipboard・runFigureAction・attachFigureMenu。メニューの置き方 placePopoverNear も app.js から移した)。保存HTMLのランタイムはこれを埋め込み(embeddedSource)、エディタは呼ぶ。側ごとに書くのは入出力(保存・添付の中身・知らせ)だけ。
- 取り出した SVG は、それだけで同じ見た目になるよう、描いてある要素ごとに計算された値(色・線・字の大きさと書体など)を書き込む(グラフの字の色・大きさは本文の CSS から来ていたため、そのままでは別の場所で崩れた)。エディタと保存HTMLで、同じ図からは同じ SVG ができる。
- 保存は、デスクトップ版は添付の Download と同じ「名前を付けて保存」の画面(save_attachment。Rust は変えていない)、ブラウザはダウンロード。添付の Download の保存の部分を saveFileBytes にまとめた。
- クリップボードに画像を書けない環境では、黙って失敗せず「コピーできませんでした。代わりに「PNG で保存」(画像は「保存」)を使ってください」と出す(保存HTMLでは一言の欄と alert)。
- 直したもの(見つけた罠): 図の上で右ボタンを押すと、グラフが選ばれて設定のペインが開いていた。狭い画面(800px)ではペインが図に重なり、右クリックがペインに当たってメニューが出なかった。右ボタンは図を選ぶ操作にしない(エディタの pointerdown と、図へフォーカスを移さない mousedown)。
- **拡大表示の中でも同じメニュー**(ユーザー指示「画像や図をダブルクリックして大きく表示している状態でも、右クリックで保存できるようにしてほしい」)。拡大表示の写しの上の右クリック、拡大表示を選んだままの Shift+F10・メニューのキーで出る。中身は元の図から作る(拡大の倍率に左右されない。PNG は元の大きさの2倍、SVG も同じ)。メニューは拡大表示の上(z-index 90)。メニューを閉じる Esc では拡大表示を閉じない(メニューが無いときの Esc は今までどおり)。拡大表示の背景の右クリックはふだんのまま。拡大表示に元の図の印を付ける fmt.markZoomFigure をエディタと保存HTMLの両方の拡大表示が呼ぶ。
- 保存HTML: 画像・Mermaid の図・グラフのある文書にだけ、メニューの CSS とランタイムを足す(無い文書の出力は変わらない)。保存形式・manifest は変えていない。
- テスト: figureExportSuite(新規。28 項目)。拡大表示の分(figureMenuInEditorZoom・figureMenuInSavedZoom)は、元の図の印を見ない形・メニューの重なりの順を戻すと落ちる。赤確認: SVG に計算した値を書き込むのをやめる → figureSvgCarriesPageStyles、保存HTMLのランタイムを外す → スイートが落ちる、右ボタンでグラフを選ぶ形に戻す → figureMenuFitsNarrow、開く前のスクロールの知らせで閉じる形に戻す → figureMenuOpensWithMenuKey が落ちることを確かめた。
- 機能見本(日・英)に使い方の一文を足した。
- SW の版を v325 へ(並行する #296 が v324 を使うため)。exe・Linux 版は作っていない(デスクトップ版のクリップボードへの画像の書き込みは未確認)。

---
## v323

要点: アプリのアイコンを、Monolio 専用のものに作り直した(Issue #284)。青緑(`#0f766e`)の地に、HTML のタグの括弧で囲んだ M(`<M>`)。

- 以前のアイコンは、角を折った紙に青い線3本の仮の絵だった(出どころの記録が無く、開発中に AI が描いた仮のものと思われる。THIRD_PARTY_NOTICES.md)。
- 考え方(2026-10-29 ユーザーと決めた): Monolio の中心は「1つの HTML に全部入る」こと。HTML のタグの括弧と、名前の頭文字 M を組み合わせる。文書アプリによくある紙・本の絵(Google ドキュメントのような形)からは離れる。
  - 色は青緑。Word・Edge(青)、Excel(緑)、PowerPoint(橙)、Google ドキュメント(青)と、タスクバーで見分けがつく。明るい背景でも暗い背景でも沈まない。
  - M は白、括弧は青緑に白を混ぜた色(`#a3cfca`)。16px のタブでも形が残る。
  - アプリの画面のアクセントの色(青 `#0b6bcb`)は変えていない(ロゴと画面の色をそろえるかは、あとで決める)。
- `editor-pwa/icons/icon.svg`(アイコンの元)を差し替えた。切り抜き用の `icon-maskable.svg` を足した(Android などで丸く切り抜かれても欠けないよう、中身を真ん中の8割に収めたもの)。manifest は、ふつうの用途(any)と切り抜き(maskable)を別のファイルにした(以前は1つのファイルを両方に使っていた)。
- ブラウザのタブにアイコンを出すようにした(index.html に `<link rel="icon">`。以前は置いていなかった)。
- デスクトップ版のアイコン(`src-tauri/icons/` の PNG・`icon.ico`・`icon.icns`)を作り直した。作り方は `scripts/build-icons.mjs`(新規。`node scripts/build-icons.mjs`)。tauri の `tauri icon` は Windows でしか動かないため、テストと同じ Chrome で SVG を各サイズに描き、ico・icns は PNG を束ねて書く。名前と大きさは今までと同じ。
- **Service Worker が、消された控え(キャッシュ)を作り直していたのを直した**。デスクトップ版は起動のたびに SW の登録を外して控えを消すが、その画面が閉じるまで SW は動き続け、消したあとの読み込みで控えを作り直していた。タブのアイコンを足したら、その読み込みで `desktopDropsServiceWorker` が落ちて見つかった(以前から、あとで読み込む Mermaid などでも起こりえた。次の起動で消えるので実害は小さかった)。
  - 根の原因: SW の fetch の処理が、控えへ入れるときに `caches.open(CACHE)` を使っていた(無ければ作る)。
  - 直し方: 控えが残っているとき(`caches.has(CACHE)`)だけ入れる。控えは install で作るので、ふだんのブラウザ版の動きは変わらない。
  - テスト: serviceWorkerSuite の偽の控えに `has`・消すを足し、`swDoesNotRecreateDroppedCache` を足した。直しを戻すと、これと `desktopDropsServiceWorker` が落ちることを確かめた。
- SW の版を v323 へ。
- exe(デスクトップ版)は作っていない。exe のアイコン・インストーラのアイコンは、次に exe を作るときに確かめる。

---
## v322

要点: 書式バーの色の選び方を、JIRA の色の選び方の表現に合わせて作り直した(2026-10-30 ユーザー指示「この JIRA の表現が良さそうなので取り込んでほしい」)。文字の色と背景の色のボタンを1つにまとめ、1つの画面で2つを選ぶ。背景の色を消すボタンを足した。色そのものと数は変えていない。

- 要点(ユーザー指示「1つのボタンで2つの設定ができる画面を開きつつ、どちらがどちらか混乱しないデザインである点が優れている」): ボタンは「A」1つ。背景の色は A の後ろ、文字の色は A の下の線で見せる。開く画面に「文字の色」(白地にその色の「A」と下の線。ボタンと同じ形)と「背景の色」(その色の上の「A」)が並ぶ。どちらも仕上がりのとおりに見えるので取り違えない(文字の色を色の四角で見せる案は「分かりにくい」とされ、4 案の中からユーザーが選んだ)。

- 以前の形: 文字の色・背景の色とも、5 列の大きな四角が並ぶだけだった。見出しが無く、今の色の印は枠の色だけで、背景の色を消す手段が無かった(白を塗るか、Tx で書式を全部消すしかなかった)。
- いまの形(エディタの書式バーだけ。保存HTMLには出ない部品):
  - 見出し(「文字の色」「背景の色」)
  - 10 色を横1列。その右に、ほかの色(+)
  - 文字の色は白地にその色の「A」と下の線、背景の色はその色の上の「A」で見せる(どう見えるかがわかる)
  - 今の色にチェックの印(文字の色はその色、背景の色は本文の色。「A」の代わりに出す)
  - 「背景の色を消す」ボタン。白を塗るのではなく、背景の指定そのものを無くす。選んだ範囲の外の背景と、文字の色は残す。表のセル(や選んだ行・列)なら、セルの背景を外す。
- 消し方: 文の中は、ブラウザの背景の命令で「透明」を当てて範囲を切り分けてから、その指定を取り除く(`removeBackgroundColor`・`clearTransparentBackgrounds`)。表のセルは今までの `applyCellStyle({ background: null })`。
- 色が混ざった範囲を選んだときは、その色にはチェックを付けず、ボタンも色なしで見せる(名前は「Mixed」。2026-10-30 ユーザー選択)。以前は1色に決め打ちで出していて(文字の色は範囲の頭、背景の色は選び始めた側の色)、全部がその色に見えた(`selectionColorsMixed`)。混ざっている方の印(A の下の線・A の後ろ)は斜線で見せる。
- 太字・斜体・下線・取り消し線も、範囲に付いている所と無い所が混ざっていれば、ボタンを半分だけ塗った見た目にする(`.format-button.mixed`。2026-10-30 ユーザー選択)。以前は消えたままで、どこにも付いていないときと見分けられなかった。押したときの動きは今までどおり(全体に付く)。
- ボタンの名前(読み上げ・ツールチップ)は、2つの今の値を並べる(「Text color: Red / Background color: None」)。前の背景の色のボタン(`#format-background-trigger`)と画面(`#format-background-menu`)は無くした。
- テスト: colorPickerSuite(新規)。ボタンが1つで1つの画面に2つが並ぶ・ボタンが今の2つの色を見せる・混ざった範囲ではチェックを付けず斜線で見せる・太字などの混ざった範囲の見た目・見出しと横1列・背景の「A」・今の色のチェック・選んだ所だけ背景が消える・表のセルの背景が消える。前の作りでは集まりごと止まる。消す処理の後始末を外すと、`colorPickerClearsSelectedBackgroundOnly` が落ちる。
- 1280px・800px では横1列。320px などの狭い画面では、画面に収まるよう2段に折り返す(`colorPaletteFitsNarrowViewport` が見張る。最初の作りで 320px からはみ出して落ちた)。
- SW の版を v322 へ。

---
## v321

要点: Linux のデスクトップ版で Shift+Tab が効かなかった(字下げが戻らず、焦点が次の欄へ移った)のを直した(Issue #291)。

- 根の原因: WebKitGTK は Shift+Tab を `key: "Unidentified"`・`code: "Tab"` で渡す。Tab の判定が app.js に 13 か所・保存HTMLの読む動きに 2 か所あり、どれも `event.key` だけを見ていた。
- 直した範囲: app.js の判定を1つの関数 `keyOf(event)` にまとめて全部で使う(本文の字下げ・表のセルの移動・スラッシュの一覧・ブロックのメニュー・コードの字下げ・拡大表示など)。保存HTMLの拡大表示の焦点の輪(画像・PDF)は `code` も見る。
- 確かめ: WSL2 の Ubuntu のデスクトップ版で、xdotool の本物のキーで keydown の中身を記録して再現した(render-unify の確かめ中に見つけた)。
- テスト: editKeysSuite の `gtkShiftTabOutdents`(WebKitGTK の形の Shift+Tab で字下げが戻り、焦点が本文に残る。赤確認済み)。

---
## v320

要点: render-unify ③ で「値だけ1か所」にして残していた、ページ目次・段組みの枠・ページの帯(☰ ← → と場所)・見出しの位置の帯と、ページの切り替え・目次・見出しの位置の読む動きの核も、保存HTMLと同じ要素・同じ規則・同じ関数にした(Issue #287。ユーザー指示「二か所で管理したい理由がなければ一か所でできるように、今までの方針に合わせて実装してほしい」。きっかけは #268 の G: 目次の見出しと最初の項目の間がエディタ 4px・保存HTML 7px)。

- 根の原因: v318 で値はそろえたが、これらの部品の要素と規則は、エディタ(app.js の組み立て + style.css)と保存HTML(document-format.js + document-style.js)の2組のままだった。片方だけ規則を直すとずれる(G はその例)。
- ページ目次: 中身は保存HTMLと同じ `fmt.pageTreeBodyHtml`(項目は a.doc-page-tree-item)、見た目は document-style.js の `PAGE_TREE_CSS`(エディタは html に doc-pages-ready を付けて同じ規則を使う)。エディタは今いるページ・鍵の印・ページのメニューの「…」(項目の右端に重ねる)・ゴミ箱だけを足す。G は保存HTMLの 7px、項目の行の間も保存HTMLの値(エディタで各行が約 3px 広い)。親子の線の └ と横線を項目の真ん中にした(保存HTMLでも約 4px 上にずれていた)。
- 段組みの枠: エディタも section.doc-columns・div.doc-column。並べ方・列の間・狭い画面で縦に積む規則は `COLUMNS_CSS` の1か所(保存HTMLの本文とエディタの本文の欄の両方)。列の中の余白(行のつまみの欄の分)だけは組みごと。列の間の幅のつまみは列の後ろにまとめ、左の列の升から列の間へはみ出させる(絶対位置にすると入れ子の大きい文書で約 2ms 遅くなったのでやめた)。行の位置は前と同じ。
- ページの帯: ☰ ← → は `fmt.pageNavButtonsHtml`(button.doc-page-nav)、場所は `fmt.renderPortablePagePath`(a.doc-page-path-item に data-page-id)を両方で使い、見た目は `PAGE_NAV_CSS`。エディタの ☰ ← → は保存HTMLと同じ 32px 四方になった(前は全体のボタンの余白を受けて 36px 幅。File などのメニューが 12px 左へ)。エディタのメニュー・書式バーと保存HTMLの帯の枠は組みごと。
- 読む動きの核: 目次の強調・開閉・戻る/進むの押せる/押せない・幅のつまみ・切れた名前・見出しの位置(載せる見出し・帯の置き方・帯の中身)を document-format.js の関数にし、保存HTMLのランタイムはソースを埋め込み、エディタは呼ぶ(`markCurrentPageTreeItems`・`togglePageTreePanel`・`closePageTreeOverlay`・`syncPageNavButtons`・`attachPageTreeResizer`・`showCutPageTreeTitles`・`headingPathOf`・`placeHeadingPath`・`fillHeadingPath`)。見出しの位置の帯もエディタが nav.doc-heading-path・同じ規則(地は保存HTMLの白。前のエディタは画面の地 #fbfbfa で、差は目ではほぼ分からない)。
- 分けたまま残したもの(HANDOVER §4.73): エディタだけの部品(ページのメニュー・ゴミ箱・鍵・ツールバーのメニューと書式バー)、置く枠(エディタのグリッドの列・保存HTMLの帯)、段組みの列の中の余白、どのページへ移ってよいか・Undo・ロック・ゴミ箱の関わる動き、外を押して目次を閉じるときの除外、見出しの行の一覧の作り方、幅を覚えること。
- 保存HTML: 目次の CSS の並びと線の位置、段組みの CSS の並びと絞り方(`:where(.doc-body,.blocks)`)、☰ ← → に class、場所のリンクに data-page-id、帯の CSS の書き方、ランタイムの書き方(動きは同じ)。manifest・保存形式の版は変えていない。黄金の値と機能見本を作り直した。
- 見張り(renderUnify3Suite): 目次の HTML・見た目(1280px・800px)・style.css が目次に見た目を書かない(`pageTreeMarkupSame`・`pageTreeLookSame`・`styleCssLeavesPageTreeAlone`)、段組みの要素・規則・列の間・つまみの置き場(`columnsSameElementsAndRules`・`columnResizersSitInGaps`)、帯の部品(`pageBarSameElementsAndLook`・`styleCssLeavesPageBarAlone`)、見出しの位置の帯(`headingPathSameElementsAndLook`・`styleCssLeavesHeadingPathAlone`)、核の関数が保存HTMLに埋め込まれ app.js が同じ関数を呼び書き直しを持たない(`pageRuntimeCoreShared`)。どれも赤確認済み。既存のスイートのセレクタを新しいクラスに合わせた。
- 速さ(3,000 ブロック。`tree-perf.mjs --rounds=7` の中央値): 作業の前(6887ec4)と同じ日に比べた。構造の操作(Tab・Shift+Tab・Enter・Backspace)・1字打つ・Undo・丸ごとの描き直しは、平ら・入れ子とも同じ(差 ±2ms 以内。入れ子の Tab の JS の処理が +1ms 前後)。途中(③-16。つまみを絶対位置にした形)で入れ子の文書の構造の操作の描画(2 フレーム)が約 5ms 遅くなり、③-19 で戻した。
- 見た目の選択(ユーザー不在の間に推す案で決めた。後で確かめる): `.claude/review-287/README.md` の 10〜13 の行。画像は `10-{tree,columns,bar,heading}-{editor,saved}-{before,after}-{1280,800}.png`。
- SW の版を v320 へ。


## v319

要点: 図表の題名を編集している間も、触っていない題名(保存HTMLと同じ `p.doc-caption`)と同じ場所・幅・折り返しで見えるようにした(render-unify ③。ユーザー指摘)。

- 症状: 題名を押すと1行の `<input>` に入れ替わり、欄が狭かった(1280px で表・Mermaid は本文の 500px に対し 471px、中央寄せの画像は `input.size` で決めた 153px。グラフは逆に 621px)。100字ほど打つと横にスクロールし、Enter で戻すと折り返して高さが 27〜42px から 48〜105px に変わった(1280px・800px の両方)。
- 根の原因: 編集の形だけが保存HTMLの段落と別の要素(1行の入力欄)で、幅・寄せをエディタの規則(`.block-caption` の flex・`input.size`)で別に決めていた。
- 直した形: 編集している間も同じ `p.doc-caption` のまま、題名の文字の `span.block-caption-input` だけを `contenteditable="plaintext-only"`(無いブラウザは "true" にして、入った書式・改行を素の1行に戻す)にした(`captionField`)。幅・折り返し・寄せは保存HTMLの規則のまま。番号(`.doc-caption-label`)は編集できない。`field-sizing` には頼らない(WebKitGTK に無い)。
- 動きは今までどおり: Enter・Esc で終える(改行は入れない)、空のまま離れたら題名を外す、Undo、ロック中は編集できない、IME。貼り付けた改行は空白にする。contenteditable が空白を見せるために入れる `&nbsp;` は、打った空白として持つ。
- 入力欄でなくなったので、文書全体の受け手が「入力欄の中」とみなす所に題名の欄を足した: キー(ブロックの選択・削除・移動・全選択・ブロックをまたぐ選択にしない。Undo・保存などは通す)、貼り付け・コピー(ブロックの貼り付け・画像の添付にしない)、矩形選択(欄の上のドラッグで編集が終わっていた)。触っていない題名を押したときも、表・添付の芯の動き(ブロックをまたぐ選択の形に入る)へ渡さない。
- style.css: 入力欄の規則(`.block-caption`・`.block-caption-input` の flex・寄せ)を消し、編集の状態(輪郭・空のときの案内)だけにした。使っていなかった `appendCaptionField` を消した。
- テスト: captionEditSuite(表・グラフ・Mermaid・中央寄せの画像で、1280px と 800px の両方。打っている間と戻したあとで段落の位置・幅・高さと各行の右端が同じで、横にスクロールしない `captionEditSameBox*`。Enter・Esc・貼った改行 `captionEditOneLine`。Undo `captionEditUndo`。キー・ドラッグで欄から外れない `captionEditKeysStayInField`)。赤確認済み(前の app.js・style.css で `captionEditSameBox*` 8つと `captionEditOneLine` が赤、受け手の除外を外すと `captionEditKeysStayInField` が赤)。題名を input として読んでいたスイート(captionSuite・imeFixSuite・figureRefSuite・layoutParitySuite・renderShareSuite)を新しい形に合わせた。
- 画像: `.claude/review-287/8-caption-edit-{before,after}-{1280,800}.png`。
- SW の版を v319 へ。

## v318

要点: render-unify ③ の後半(Issue #287。docs/render-unify-design.md §7)。コード・数式・グラフ・Mermaid・添付・表・データベースの行の中身も保存HTMLと同じ関数(`renderPortableBlock`)で描き、エディタは編集の層(属性・外に重ねる道具)だけを足す形にした。これで全種類が1つの描き方になった(見張りの `NOT_YET_UNIFIED` は空)。段組みの外枠・ページの枠の値を1か所にし、保存HTMLの本文を文書の木のままたどって書くようにした(② の 6 の残り)。

- 根の原因: v317 と同じ(エディタと保存HTMLが同じ部品を2回作っていた。#268)。
- コード: 芯は保存HTMLと同じ `pre`(触っている間だけ素の文字 + Highlight。前と同じ)。数式: 描いた中身は `div.doc-math`、TeX のソースは描いた中身の外の欄。
- グラフ・Mermaid: 描いた中身は `div.doc-chart`(畳んだコードの `details`・絵・題名)。コードの芯は `details` の中の `pre`、開閉は保存HTMLと同じ「▸ コード」(`summary`。前の「コードを表示」のボタンは無くした)。行数・エラーの数・案内・誤りの文は編集の層。グラフの絵は行を描く前に作る(`settleChartBlock`)。
- 図表の題名: 触っていない題名は保存HTMLと同じ `p.doc-caption`。押すとその場で入力欄に入れ替え、離れると戻す。
- 添付: 描いた中身は `figure.image-attachment`・`section.attachment`。画像・動画・音声・PDF の中身は保存HTMLのランタイムと同じ形で入れる(再生できない・PDF を出せないときは保存HTMLと同じ一言)。幅のつまみ・寄せのボタン・PDF の高さのつまみは描いた中身の外に重ねる(`placeAttachmentTools`)。Download は保存HTMLの青地・白字(#268 の A)、「種類 / 大きさ」の順(B)、カードの間・注意の一言(F)も保存HTMLの値。
- 表・データベース: 保存HTMLと同じ `fmt.renderPortableTable` で描き、セル・行・組の頭に編集の層の属性を足す(入れ替えではない。大きい表でも描き直しは文字列から1回)。保存HTMLの見出しのセルを `th` にした(エディタと同じ要素。見た目は同じ)。グループ分けの組の頭は保存HTMLと同じ形。広い表・見せる高さの箱は `.doc-table-scroll`・`.doc-table-view`。絞り込みの一言は保存HTMLと同じ段落で、1行の高さに(#268 の D)。
- 段組みの外枠: 列の幅の決め方と並びの CSS を `fmt.columnWidthOf`・`columnGridTemplate` の1か所に、列の間・縦に積む幅(700px)・積んだ列の間を document-style.js の1か所に(エディタの規則も同じ値から作る)。エディタの段組みの要素は別のまま。
- ページの枠: 狭い画面の境目(900px)を `fmt.NARROW_LAYOUT_QUERY` の1か所に(エディタの3か所の matchMedia・目次を重ねる CSS・保存HTMLのランタイムと CSS)。カバーの帯の高さもエディタが `fmt.PAGE_COVER_HEIGHT` を使う。読む動き(ページの切り替え・目次・見出しの位置)は別々のまま。
- 保存HTMLの書き方: 本文は `treeWalker` で文書の木をそのまま前から順にたどって書く(`recordsOfNodes` の記録の並びを読まない)。出力は1バイトも変わらない(乱数の 400 文書で以前の書き方と同じことを確かめ、その値を見張りに)。
- style.css: コード・数式・グラフ・Mermaid・添付・表の見た目の規則を消した(状態・道具・案内だけを残した)。全体の `button`・`.main`・`.title`・`.block` の規則が描いた中身(Download・Mermaid の図の中の同じ名前のクラス)に当たらないよう `:where(:not(…))` で外した。
- 保存HTML: 表の見出しのセルが `th`、表のセルの規則に左寄せを明示、絞り込みの一言の高さ。ほかの出力は前と同じ。manifest・保存形式の版は変えていない。
- 挙動の変化: グラフ・Mermaid の畳んだコードにはフォーカスが入らない(開いてから入る。見えない所で打てない)。題名は押してから打つ。再生できない動画・音声・PDF を出せない環境は、ファイルのカードではなく保存HTMLと同じ一言。画像の名前の帯は図に乗った・触っている間にも出る。ブロック選択中の Enter は、描いた中身の「コード」・題名の上ではそれを押す操作。
- 見張り(renderUnify3Suite): (a)(b)(c) を全種類へ。段組みを積む幅(`columnsStackAtSameWidth`)・ページの枠の値(`pageFrameSameValues`)・木のままたどる書き方(`portableTreeWalkSameAsFlatOrder`)を足した(赤確認済み)。既存のスイートのセレクタを新しい組みに合わせた。黄金の値・機能見本を作り直した(表の見出しの `th` と表の CSS)。
- 見た目の選択(ユーザー不在の間に推す案で決めた。後で確かめる): `.claude/review-287/README.md` の 5〜7 の行(グラフ・図の開閉は「▸ コード」、帯の文は「5 行」、開いたコードの字 12px、絵の上の間、Download の青、題名の段落、表の `th`、絞り込みの一言の高さ)。
- SW の版を v318 へ。

## v317

要点: render-unify ③ の前半(Issue #287。docs/render-unify-design.md §7)。区切り線・改ページ・ページのブロック・目次ブロック・段落・引用・見出し1〜5・呼び出し・箇条書き・番号・ToDo・トグル・トグル見出しの行の中身を、保存HTMLと同じ関数(`renderPortableBlock`)で描き、そのまま編集するようにした。エディタ専用の組み立てと style.css の規則を消した。

- 根の原因: エディタ(app.js の DOM の組み立て + style.css)と保存HTML(document-format.js + document-style.js)が同じ部品を2回作っていた(#268)。値をそろえても、片方だけ直すとずれる。
- 描き方: 行は つまみ + 描いた中身の入れ物 `.block-body.doc-body`。編集の芯は描いた要素(p・h2〜h6・li・`.callout-text`・番号の後ろの span・`span.todo-text`・トグルの題名)。見出しの番号は今までどおり芯の外の印。ToDo の箱・トグルの三角は描いた中身の印の上に透明な押す所、呼び出しの絵文字は描いた span に role=button。エディタには保存HTMLの本文の規則と入れ物の枠(`EDITOR_BODY_FRAME_CSS`)を入れた(document-style.js)。HANDOVER §4.71。
- 消したもの: app.js の目次・ページへのリンク・区切り線・改ページ・点・番号・ToDo の箱・呼び出しの絵文字・トグルの三角の組み立て(と番号の欄の幅の見積もり `numberMarkerWidth`)。style.css の .page-link・.toc-*・.type-divider・見出しと引用とリストとトグルの本文の規則・.bullet-marker・.numbered-marker・.callout-icon の見た目など(style.css は ② の終わりから 230 行消して 55 行足した。足したのは編集の層と説明)。
- 見た目の選択(ユーザー不在の間に推す案で決めた。後で確かめる): 目次の「No headings」はエディタの薄い色を保存HTMLにも(#268 の C)、行き先の無いページへのリンクの文字はエディタの文字を保存HTMLにも(以前は Untitled)、番号の欄の幅・目次の項目の位置・トグルの三角の縦の位置(#268 の J)は保存HTMLの値。
- 保存HTML: ToDo の文字を `span.todo-text` で包み、トグルの題名の入れ物を塊にした(見た目は同じ)。目次の一言・行き先の無いリンクの文字が変わる。manifest・保存形式の版は変えていない。黄金の値・機能見本を作り直した。
- 挙動の変化: Shift+↓ でブロックをまたいで選ぶとき、箇条書きの点の要素で1回止まっていたのが止まらなくなった(木の操作の基準を2件書き直した)。
- 見張り(renderUnify3Suite): (a) 機能見本と全種類の文書で、移した行の描いた中身 = 保存HTMLの書き出し(`NOT_YET_UNIFIED` の一覧つき)、(b) style.css が描いた中身の要素に見た目を書かない、(c) 種類ごとの計算値(1280px・800px)、編集の層の動き(トグルの題名で開閉しない・ToDo の箱・呼び出しの絵文字)。
- SW の版を v317 へ。

## v316

要点: render-unify ② の仕上げ。構造を書く所を、ページを丸ごと平らにして書く橋から、木の上で直に書く核(`fmt.editTree`)へ移し、ブロックの読むだけの写し(`indent`・段組みの印)を外した。操作の結果・キャレット・Undo・行の位置・保存HTMLと manifest は変えていない。

- 根の原因: v315 は構造の操作のたびにページ全体を平らな並びにして書き、木へ戻していた(`editableBlocks`・`commitStructure`。O(ブロック数)。段組みのそろえ方 `normalizeColumnLayouts` は組の数 × ブロックの数)。3,000 ブロックの入れ子の文書で Tab・Enter が ② の前より遅くなっていた。
- 木の核(document-format.js): 索引 `treeIndexOf`(前から順の並び・id → 深さ・親・段組み・列)と `editTree`(操作するブロックのまわりの窓だけを前から順の記録にし、今までと同じ平らな計算をして木へ戻す)。窓は「前の兄弟 + 操作するブロック」(列の中は段組みの段、親の外へ出るなら親の段へ上がる、後ろの兄弟は深いものだけ足す)で、結果はページ全体を平らにしたときと同じ(乱数の比べ合わせ `treeCoreEditSameAsFlat` で見張る。赤確認済み)。
- 構造を書くすべての入口(Tab・Shift+Tab・Enter・Backspace・Delete・またいだ削除・貼り付け・複製・ドラッグ・段組み・提案の採用・ゴミ箱・ページへの移動・題名の Enter・添付・列の幅)を核へ移した(`editStructure`・`spliceFlat`・`removeSubtrees` など)。`editableBlocks`・`commitStructure`・`setCurrentBlocks` は消した。
- 読む側(②-5): ブロックの読むだけの写しを外した。アプリは索引から読む(`depthOf`・`columnOf`・`entryOf`・`subtreeBlocks`・`fmt.visibleBlocksOf`)。番号は木をそのまま数える(`treeNodesOf` が木をたどる)。Undo の控え・描き直しの鍵・クリップボード・ゴミ箱のリンクの平らな形は、索引の印から作る(`flatCopyOf(block, marks)`)。
- 保存HTML(②-6 の一部): 本文の描き方は、木から作る前から順の記録(`recordsOfNodes`)を読む(`flatViewOf` は消した)。木を直にたどる書き方への書き換えは残した(HANDOVER §4.70)。出力は同じ(機能見本の差分 0。Mermaid の id と手描き風の線を除く)。
- 速さ(3,000 ブロック。② の前と同じ日に測った中央値): 構造の操作・1字打つ・Undo は ② の前と同じ(差 ±1ms)。docs/render-unify-design.md §6.10。
- SW の版を v316 へ。

## v315

要点: エディタの中の文書と画面(DOM)を、保存形式 2.0 の manifest と同じ木にした(render-unify ②。Issue #287。docs/render-unify-design.md §6)。操作の結果・キャレット・Undo・行の位置・保存HTMLと manifest は変えていない。

- 根の原因: エディタの中は「平らな並び + 字下げの数・段組みの印」で、保存HTMLと保存形式 2.0 は木だった。親子・段組み・番号の続き方を読み解く処理が、エディタ・保存HTML・2.0 の境目のそれぞれに要り、③(描き方を1つに)で保存HTMLと同じ組みの画面にできなかった。
- 中の文書: `page.blocks` は一番上の段の並びで、ブロックは `children`・`extraIndent`、段組みは `{ type: "columns", columns: [{ width, blocks }] }`(2.0 と同じ形)。開く(`documentOf`)の最後に木へ。保存の出力は1バイトも変えない(機能見本の差分 0。Mermaid の id と手描き風の線を除く)。
- 木の核(document-format.js): `treeOfFlatBlocks`(平ら → 木。同じオブジェクト)・`flatViewOf`(木の平らな見え方。字下げ・段組みの印は読むだけの写しで、書くと例外・JSON に出ない)・`flatFormOfTree`/`materializeFlat`・`blocksInOrder`・`flatCopyOf`/`flatJsonOf`・`flatDocumentOf`。fmt のページの回し方は `blocksInOrder`/`flatViewOf`(子を見落とさない)。
- app.js: 読むのは `flatBlocksOf(page)`・`currentBlocks()`(平らな見え方。テストでは凍らせる)。構造を書く所は `editableBlocks(page)`(平らな並びの形)で書き、`commitStructure()`(描き直しの頭・手の終わり)で決まりを通して木へ戻す。Undo の控えは前順の平らな形(自分の欄 + 字下げ・段組みの印)。
- 画面: `#blocks` の中は木と同じ入れ子(`.block-node` の中に行と `.block-children`。段組みは `.column-layout.block-node`)。行の左の位置は今までどおり行の `--indent`。部分の描き直しは入れ物ごとに突き合わせ、親が変わった入れ物も作り直さずに動かす。行の鍵は自分の欄だけ(子が変わっても親の行は作り直さない)。
- 直した不具合: ゴミ箱から戻すとき、入れ子の中の表のページへのリンクのセルを戻していなかった(`pageLinkCellPlacesIn` が一番上の段だけを見ていた。木にしたことで起きた見落としを、静的な見張りで見つけた)。
- テスト: treeOpsSuite(木の操作の網羅。130 通りを ②-0 の控えと比べる。moveBefore の無いページでも)・treeCoreSuite(往復・派生が同じ・読むだけの写し・`.blocks` を直に回す所の静的な見張り)。テストは読み込みの結果を `flatDocumentOf` で平らな形のまま読む。速さ・行の位置の確かめ `tests/tree-perf.mjs`・`tests/row-positions.mjs`(全テストには入れない)。
- SW の版を v315 へ。

## v314

要点: 文の中の部品(参照・日付・コード・数式・リンク・色)の HTML を、エディタと保存HTMLで1つにした。保存HTMLの本文の CSS を `:where(.doc-body)` の下へ絞った。見た目は変えていない(Issue #287 の ① 共通の準備。docs/render-unify-design.md §5。HANDOVER §4.69)。

- 根の原因: 文の中の部品を、エディタ(app.js の `createFigureRef` など。`span[data-ref]`・`span[data-date]`・`style` の色)と保存HTML(`exportInlineMarks`・`paletteClassesInHtml`。`a[href]`・`time`・`class` の色)が別々に作っていた。保存HTMLの形からは参照の id・コードの中身が読み戻せず、ブロックをまたいだコピー・切り取りでは、参照と日付がただの文字になっていた。
- 1つの形(`fmt.inlineMarks`): 参照は `a.figure-ref[data-ref]`(行き先が無ければ `span.figure-ref.is-missing[data-ref]`)、日付は `time.date-mention[datetime]`、コードは `code.inline-code[data-code]`、リンクは `a.doc-link`、パレットの色は `c-…`・`bg-…`(ほかは `#rrggbb`)。無害化(`sanitizeInlineHtml`)の印を1組にし、色の整えを中に取り込んだ(冪等)。アプリの中の `block.html` もこの形。
- エディタは編集の層(contenteditable=false・spellcheck・title)を `decorateInlineForEditing` で足すだけ。参照の印はリンクとして扱わない(リンクの小窓・Ctrl+クリック・リンクの下線)。日付は `fmt.dateOfMention` で読む(`data-date` も読む)。エディタにパレットの全色のクラスの CSS を入れた。
- 書式バーの色は、クラスの色の上でも以前と同じ結果(黒を選ぶと色が外れる)になるよう、当てる前にクラスを style へ戻す。
- 外から貼った保存HTMLの参照(この文書に行き先があるとき)・日付・コードを、印のまま読む。書式の無い段落の文中のコードにも `data-code` を付けた(エディタと同じ形)。
- 保存HTMLの本文の部品の CSS を `:where(.doc-body)` の下へ(`<main class="doc-body">`)。`button` の規則は添付の Download だけ。本文の外(ページの目次・帯・見出しの位置・拡大表示)が以前この規則から受けていた性質は、その部品の CSS に同じ値で書いた。日英の機能見本の全要素の計算値が、幅 1280px・800px、画面・印刷で前と同じことを `tests/scope-compare.mjs` で確かめた。
- 保存HTMLの変化: 参照に `data-ref`(・`data-ref-kind`)、コードに `data-code`、`main` に class、CSS の書き方。manifest は変わらない。黄金の値を更新。
- テスト: renderUnifySuite(新規)。古い形を前提にした期待(リンク・日付・色の書き方)を1つの形に直した。
- 見本(docs/sample/)を作り直した。差分は上の属性・CSS と、v313 で作り直していなかった数式のブロックの形、Mermaid の id・手描き風の線(毎回変わる)だけ。
- SW の版を v314 へ。

## v313

要点: 数式のブロックの描き方を、エディタと保存HTMLで1つにした(Issue #268 の 5。HANDOVER §4.57 の表の 5)。変換できない数式は、エディタでも改行を保って誤りの枠に出す。保存HTMLの空の数式は、中身の無い誤りの枠を出さない。

- 根の原因: 数式のブロックの中身を、エディタ(app.js の `paintMathCanvas`・style.css の `.math-canvas`)と保存HTML(`renderPortableMath`・document-style.js の `.doc-math`)が別々に作っていた。正しい数式は同じ見た目だったが、次の2つが違っていた。
  - 変換できない数式: エディタは赤い文字を真ん中寄せで1行に詰めて出していた(改行が消え、複数行の TeX が読みにくい)。保存HTMLは、薄い赤の枠に改行を保って左寄せで出していた。
  - 空の数式: エディタは編集の案内(「数式 (TeX) — クリックして編集」)。保存HTMLは、中身の無い誤りの枠を出していた。
- 見た目は保存HTMLの形にそろえた(2026-10-29 ユーザー決定「改行が消えているのは分かりにくいので、保存HTMLのほうがよい」)。空の数式は、保存HTMLでは案内の1行と同じ高さの空きにした(ユーザー決定「赤で出すほどではない。案内の文字はエディタ用なので、保存HTMLでは消えるだけでよい」)。
- 中身の HTML は `fmt.mathBlockHtml`(document-format.js)の1か所。空は ""、変換できれば MathML、できなければ `<pre class="math-error">`(TeX をそのまま)。エディタの `.math-canvas` と保存HTMLの `.doc-math` の両方が中に入れ、どちらにも `.math-block` を付ける。エディタは空のときだけ案内を足す。
- 見た目は `SHARED_CSS.mathBlock`(document-style.js)の1か所。行の高さを 1.5 と書いた(以前はエディタだけ本文の 1.55 を受け継ぎ、1px ずれていた)。枠の外の置き方(余白・本文の列・押すと編集)は組みが違うので、それぞれ style.css と `PORTABLE_MATH_CSS` に残した。
  - 保存HTMLの数式の CSS は、数式のある文書にだけ入れる(以前は全文書の土台の CSS に入っていた)。そのため、数式の無い文書の出力も変わる(黄金の値を更新)。
- 誤りの枠を押すと、押した文字の位置にキャレットが入る(以前からの決まり。枠の形が変わっても保つ)。
- テスト: mathParitySuite(新規)。
  - 触っていない数式の中身が保存HTMLと同じ: `mathStaticMatchesSaved`(見張り (a))
  - 計算された見た目(数式の枠・誤りの枠・空の数式の高さ)が同じ: `mathBlockSameInEditorAndSaved`(見張り (c))
  - 誤りの枠は改行を保つ: `mathErrorKeepsLineBreaks`
  - 誤りの枠を押した所にキャレット: `mathErrorClickPlacesCaret`
  - 前の作りでは、上の3つが落ちることを確かめた。
- 見本(docs/sample/)は作り直していない(クラウドの Linux で作ると、今回と関係ない差分が大きく出るため)。
- SW の版を v313 へ。

---

## テストだけの変更(v312 のあと。通し番号は変えない。Issue #229 の第1段)

要点: テストの決め打ちの待ち(`waitForTimeout`)のうち、1.2 秒以上の長いもの(24か所・書いてある値の合計で約41秒)を、条件待ち・時計を進める形へ置き換えた。アプリのファイルは変えていない。

- **手助けを `tests/lib.mjs` に3つ足した**: `waitUntil(page, 何を待つか, fn, arg, { timeout, soft })`(`waitForFunction` の薄い包み。上限を過ぎたら何を待っていたかを入れたエラー。`soft: true` なら投げずに false を返し、そのあとの判定で赤にする)・`installClock(page)`・`skipTime(page, ms)`(`page.clock.fastForward`)。描画を待つ `nextFrames` は前からある。
- **時間で決まるもの**(Undo のまとまり 1.5 秒を切る・通知の 4 秒): `skipTime` で時計を進める。appFix2・bugFix・chartPane・escCancel・imeFix(4か所)・formatWarn・noticeSuite。`page.clock` は実際には context の時計なので、context ごとに1回だけ install する(ページごとに入れると、同じ context で後に走るスイートが赤くなった)。通知のタイマーは install より前に張ると進まないので、通知を出す前に `installClock` する。
- **出る・できるのを待つだけのもの**: `waitUntil`(soft)へ。countListAudio・video(再生できない一言)、csp(グラフと Mermaid)、pdf(見本・保存HTML・一言)、chartRangePick・tableMove(端での自動スクロール)。
- **残したもの**: tableWide の横の自動スクロール(スクロールし続ける時間そのものが判定に効く)・attachHash/attachView の読み込み待ち(「余計に読み込まない」ことを確かめるので、待つ時間が要る)・pdfSuite の `escapeFocusCheck`・visualFix・短い待ち(150〜300ms)の大半。
- **赤確認**: Undo のまとまりの窓を 3 秒・通知を 8 秒にすると undoCoalescesTypingBurst・undoReturnsCaretToEditedBlock・chartPaneEditsUndoInOneStep・escCancelKeepsUndoClean・noticeAutoHides が赤。`is-unplayable` を壊すと videoUnplayableShowsNote・audioUnplayableShowsNote が赤。

---

## テストだけの変更(v312 のあと。通し番号は変えない。Issue #267)

要点: Linux(headless の chromium。クラウド)の全テストで毎回落ちていた8項目を、緑か理由付きの skipped にした。アプリのファイルは変えていない。

- **日本語のファイル名**(`videoDownloads`・`audioPlaysInEditor`・`markdownExportFileName`): 環境が原因。`LANG`・`LC_ALL` が空(C ロケール)だと Chrome は日本語のファイル名で保存できず、`suggestedFilename()` が `download` になる。`test.mjs` のブラウザの起動(1か所。並列・絞ったラン・serial はどれもここを通る)で、両方が空のときだけ `LANG=LC_ALL=C.UTF-8` を渡す。
- **コードの色付け**(`codeEditorPaintsTokens`・`codeTypingRepaints`・`codeTypingMiddleRepaints`・`codeUndoTypingRepaints`): アプリは正しく、テストの判定が書体しだいだった。`covers` が「見えている範囲の終わりの位置 ≦ 塗った範囲の終わり」と比べていたが、その位置は行の左 +16px で測るので、書体の幅しだいで行の頭にも `}` の後ろ(色の付かない文字)にもなる。見えている行の頭から終わりまでの範囲の中の字句が、全部塗られているか(字句の位置で比べる。1つも無ければ不合格)に変えた。わざと塗る範囲を3分の1に縮めると赤になることを確かめた。
- **PDF ビューア**(`pdfViewerRendersInFrame`): 枠にビューアのフレームが現れないとき、アプリを介さずに同じ PDF を iframe に入れて試す。試しでも現れない(環境の chromium が内蔵ビューアを描けない)なら理由付きの skipped、試しでは現れるのにアプリで現れないなら不合格。Windows の Chrome では通る。

---

## v312

要点: **保存形式 1.0 以前のファイルを開くと、自動で 2.0 に変換して開く**ようにした(2026-10-29 ユーザー指示「1.0 のファイルを開くときは、自動で 2.0 に変換してほしい」)。v309(PR8)では「開けません」と断っていた。

- 変換の入口は1か所(document-format.js の `documentOfLegacyFormat` → `innerOfLegacyFormat`。`documentOf` だけが呼ぶ)。1.0 の manifest を中の形の材料に直し(0.7.0 の `blocks`・0.8.0 の題名・本文の文字の拾い・`derived` を捨てる・色の1つの欄 `"red_background"` → 2つの欄)、保存と同じ書き出しで 2.0 にしてから、2.0 の道で開き直す(開いた文書は、変換した 2.0 のファイルを開いたのと同じ形)。2.0 の読み込みには 1.0 の形の分岐を足していない。
- 対象は `formatVersion` が 2.0 より前のファイルと、版の無いファイル(0.7.0 以前。v309 の前の読み込みが読めていたもの。CLAUDE.md「必ず守ること」4「今の読み込みが読めるものは消さなくてよい」)。2.0 以降(3.0 など)は今までどおり。
- 開くと「保存形式 1.0 のファイルを 2.0 に変換して開きました。保存すると 2.0 の形で書きます(開いただけでは、ファイルは書き換えません)」と知らせる。保存は常に 2.0。開く経路(ファイルを選ぶ欄・PWA のファイルの手がかり・デスクトップ版の開く・リンク先の文書)はどれも同じ。外での書き換えの見張りで外のファイルが 1.0 になったときも、2.0 に変換して比べる(同じ中身なら取り込む書き換えは無い)。
- 見本: 1.0 を書く最後のアプリ(8c5404c)で書いた網羅の文書 `editor-pwa/tests/fixtures/format1-coverage.html` と、1.0 のアプリが開いた文書 `format1-coverage.expected.json`(作り方 `make-format1-fixture.mjs`)。
- テスト: format1ImportSuite(1.0 のアプリと意味が同じ・保存すると 2.0 で開き直しても同じ・同じ文書を 2.0 で書いたものと同じ・色の欄・0.7.0/0.8.0/0.8.8/版なし・2.0 以降は通らない・経路ごと・見張り)。formatWarnSuite の `olderFormatRefusedWithReason` は `olderFormatOpensConverted` に置き換えた。赤確認済み(入口を外すと意味・経路・`olderFormatOpensConverted` が赤、2.0 への変換を省くと見張りの2つが赤、図の絵の写しを外すと `format1ImportOlderVersions` が赤)。
- CLAUDE.md「必ず守ること」4 の例外の箇条・設計の文書・AI 向けの案内(docs/format/index.md)・HANDOVER §4.65・§4.68 を直した。

---

## v311

要点: **保存形式 2.0 の変換で何も落ちないことを見張るテスト**(`format2CoverageSuite`)を足した。エディタの中(平らな並び + 字下げ・text + html)とファイル(木・区切り)は保存・開くたびに変換するので、変換が知らない欄・組み合わせは黙って落ちる(v310 で直した「文字色と背景色の両方」は、テストではなく点検で見つかった)。あわせて、このテストで見つかった取りこぼしを1つ直した。

- テストの文書(エディタの中の形)は、ブロックの全種類・全欄、文字の全書式(印・部品・本文に残す要素の全部・パレットと自由な色・3種の書体・書式の重なり)、表のセルの全欄、ページの全欄、文書の設定の全項目、提案の全 op と全欄、ゴミ箱の全欄を組み合わせて使う。
- **網羅の見張り**: 「全部」の一覧はコードから取る(ブロックの種類 = ＋メニューの `blockTypes` と種類の集合、ブロックの欄 = エディタ・document-format.js が書く `…block.欄 =`・`delete …block.欄` と 2.0 の読み書き・開くときの無害化が触る欄、文字の書式 = `FORMAT2_MARKS`・`FORMAT2_PARTS`・`INLINE_ALLOWED_TAGS`、セル・ページ・設定・提案・ゴミ箱の欄 = それぞれを読む関数)。テストの文書が一覧のどれかを使っていなければ赤(新しい欄・種類・書式を足したのに、変換の見張りに足し忘れたときに捕まえる)。保存しない欄(図の絵)は理由つきで除く。
- 比べるもの: 関数だけの往復(中の形 → 保存HTML → 中の形 を2回。意味が元と同じ・2回目からはそのまま同じ)、クリップボードの往復、アプリで「開く → 保存 → 開き直す」を2回(画面(メモリ上)の文書が元と同じ意味・開き直した文書どうしがそのまま同じ・2回の保存の manifest が同じ)、2.0 の別の書き方(書式の無い文字を並び `["…"]`・`[{ "text": "…" }]` で書いたファイル)を開いて保存し直しても同じ。
- **直した取りこぼし**: 提案の段落の書き換え(`setText`)を 2.0 の並びで書いたファイル(書式の無い並び `["書き換えた文"]`)を開いて保存し直すと、**書き換えの文字が消えていた**(`"text": []` になる)。開くと中の形は「空の html + 文字」になるが、書き出し(`format2SuggestionsOf`)は html だけから文字を読んでいた。空の html のときは text の文字を書く。赤確認済み(直す前は `format2CoverageRunsSpellingResaves` が赤)。v310 の穴(書き出しで背景を落とす)を戻しても `format2CoveragePureMeaningSame`・`format2CoverageAppMeaningSame` が赤になることも確かめた。
- テストの道具: format2Suite の比べ方(`CANON_SOURCE`)と違いの一覧(`differences`)を export にして、このスイートからも使う(「意味が同じ」の決まりは1か所)。

---

## v310

要点: **ブロックの文字の色と背景の色を、エディタの中でも両方持てるようにした**(保存形式 2.0 の `color`・`background` と同じ。設計 §10 の 5)。それまでは、エディタの中のブロックは色の欄が1つ(`color`。背景は `"red_background"` の形)だったため、文字色と背景色を両方書いた 2.0 の文書を開いて保存し直すと背景色が消えていた。

- エディタの中のブロックは、文字の色 `color` と背景の色 `bgColor`(どちらも色の名前。パレットの名前か `#rrggbb`。背景に `_background` は付けない)の2つの欄を持つ。2.0 との読み書き・画面・保存HTMLは、どちらの色も同じ `fmt.blockColorOf` で描く(P7)。以前の形(`color: "red_background"`)も `fmt.blockColorNames` が読む。
- 色のメニューの使い方: 文字の色を選べば文字の色だけ、背景の色を選べば背景の色だけが変わり、**もう片方は残る**(以前は選ぶともう片方が外れた)。「既定の色」「既定の背景」はその側だけを外す(以前から)。メニューの見た目・項目は変えていない。チェックは文字の側・背景の側のそれぞれに付く。
- Notion の貼り付けの色(`block_color`)は、文字なら `color`・背景なら `bgColor` に入る。
- テスト: format2Suite `format2BlockBothColorsKept`(両方の色を持つ文書を 2.0 に書いて開き直しても両方残る・保存HTMLにも両方の class)、calloutColorSuite `colorBothVisibleOnScreen`・`colorChangingOneKeepsOther`・`colorBothSurviveSave`(画面で両方見える・片方を変えてももう片方が残る・保存しても両方残る)。`colorBackgroundReplacesText` は `colorBackgroundKeepsText` に置き換えた。赤確認済み(2.0 を開く側で背景色を落とすと上の3つが赤)。

---

## v309

要点: 保存形式 2.0 の作業の最後の段(PR8)。**保存形式 1.0 以前のファイルの読み込みを外した**(開くと「保存形式 1.0 のファイルは、このアプリでは開けません」と出す)。あわせて、**平らな並びに戻せない木**(前の兄弟より深い兄弟)を、決まった1つの形に直して開くようにした(設計 docs/format-2.0-design.md §4.3・§9)。

- 開く: `documentOf` の 1.0 の道を消した(0.7.0 の `blocks[]`・0.8.0 の題名の拾い・本文の文字の拾い・`derived` を捨てる処理)。2.0 より前と `formatVersion` の無いファイルは
  `assertReadableFormat` が開けない理由を投げ、画面に「開けませんでした: 保存形式 1.0 のファイルは、このアプリでは開けません(開けるのは保存形式 2.0 以降のファイルです)」と出る。今の文書はそのまま(P22)。
  ファイルの見張りで外のファイルが 1.0 になったときは、今までの「読めないファイル」と同じく取り込まない。
- 提案: 段落ごとの書き換えの「html の文字が text と合わない」守り(「中身が合わない」の表示)を外した。2.0 の提案は区切りの並び1つから text と html を作るので食い違わない。
- **兄弟の深さの決まり**(PR7 の作業者が見つけた設計の穴): 同じ親の兄弟の見た目の深さ(親 + 1 + `extraIndent`)は、前の兄弟より深くできない。
  前の兄弟より深い兄弟は、平らな並び(エディタの中の形)では前の兄弟(かその子孫)の子に読まれ、保存し直すと親が変わっていた(閉じたトグルの中に隠れることもあった)。
  開くときに**前の兄弟と同じ深さまで浅くする**(親子は木に書いたとおり。余分な字下げだけ捨てる)。段組みは列の中身ごと浅くする。直したブロックがあれば、開いたときに
  「字下げを直したブロックが N 個あります」と知らせる。直す所は木 → 平らの1か所(`flatBlocksOfTree`)なので、ファイル・ゴミ箱・提案・クリップボードのどれも同じ。
  AI 向けの案内(docs/format/index.md)にこの決まりと、1.0 のファイルは開けないことを書いた。
- テスト: 足したもの `olderFormatRefusedWithReason`(formatWarnSuite)・`format2SiblingDepthRepaired` `format2SiblingDepthValidUntouched` `format2SiblingDepthReportedInApp`(format2Suite)。
  どちらも直しを戻すと赤になるのを確かめた。1.0 以前の形を手で組むテストは 2.0 に直すか消した: 消した `legacyBlocksDocumentOpensAsOnePage` `step1FileKeepsTitle`
  `step1TitleRescueOnlyWhenUntitled`(pagesSuite)・`openingStep1FileShowsRealTitle`(pageNavSuite)・`aiOldFormatWithPicturesInManifestOpens`(aiReadableSuite)・
  `codeOldFormatOpensPlain`(codeHighlightSuite)・`mermaidOldFormatOpens`(mermaidSuite)。名前を変えた `sameOrOlderFormatDoesNotWarn` → `sameFormatDoesNotWarn`、
  `suggestReviewWholeHtmlMustMatchText` → `suggestReviewWholeShowsFormatting`(食い違いの守りの部分を外した)。2.0 に直した `blockTreeOpenNormalizes`・
  `oldFileOpensWithNumbersOff`・`oldFileOpensUnlocked`・`format2V2TreeChecked`(深すぎる字下げの例を最初の子にした)。
- CLAUDE.md「必ず守ること」4 の例外の節を「済み」にした。設計の文書の進み具合を「全段済み」にした。
- SW の版を v309 へ。

---

## v308

要点: 保存形式 2.0 の作業の PR7。**機能見本の文書を、2.0 の JSON で書く形にした**(見本の作り方が形式の見本になる)。アプリの動きは変わらない(設計 docs/format-2.0-design.md §8・§9)。

- 文書は `sample/sample-doc.mjs`(2.0 の JSON。木・区切り(run)・パレットの色と自由な色・部品)。`sample/build-sample.mjs` は、添付の中身を作り、アプリの読み込み(`fmt.documentOf`)に通して文書にする。
  以前は内側の形(字下げ・`html`)で書いていた。見本の書式のある文は `html` ではなく区切りの並びになった。
- 英語版: 英語の表(`sample/sample-strings.mjs`)は、文書の中の**文字列ごと(書式のある文は区切りの文字ごと)**に当てる。句読点だけの区切り(「、」「。」)も数える。
  `html` の文字列ごとの古い訳(15 件)を消した。表にあって文書に無い文は警告が出る(消し忘れの見張り)。
- 見本に足した例(日本語・英語の両方): 字下げを飛ばした項目(`extraIndent: 2`)/番号付きの項目の中に段落を入れても番号が続く(2. → 子の段落 → 3.)/パレットの色(赤・青・黄の背景)と自由な色(#12ab34・#d9c8f5)。
- 見本(docs/sample の2つ)を作り直した。図・グラフ・表の式は ok(グラフ 6 つ、Mermaid 2+35 図、表の式、文書チェック 7 件のまま)。
- テスト: format2Suite の「1.0 → 2.0」の比べを「2.0 → 2.0」に直した(見本が 2.0 なので。1.0 のファイルを開いて保存する意味の比べは PR4 のテストと、1.0 の形を手で組む各スイートが見る)。
  見本が 2.0 であること・足した例が往復で変わらないこと・保存HTMLに c-red クラスと #rrggbb の style が出ることを足した(`format2SampleJaIs20`・`format2SampleJaExamples` ほか)。
- CLAUDE.md の「機能見本」の書き方(文書は `sample/sample-doc.mjs`)を直した。
- SW の版を v308 へ。

---

## v307

要点: 保存形式 2.0 の作業の PR6。**エディタの中のコピー・貼り付け(クリップボード)の `blocks` を 2.0 の木の形にした**。木 ⇄ 平らな並びの変換を境目の1か所に寄せた(設計 §9)。

- クリップボードの JSON(形式名 `doc-editor-blocks` は変えない): `version: 2`、`blocks` は 2.0 の木(`children`・`extraIndent`・`columns`・書式は text の区切り・パレットの色は名前、自由な色は `#rrggbb`)。
  書く側は `clipboardJsonOf(payload, doc)`(書体・参照の見分けに文書を使う)、読む側は `clipboardPayloadOf(json, doc)`(参照・日付の見えている文字は貼る先の文書から作る)。
  `version: 1`(エディタの中の形のまま)も読める(版の違うタブから貼れるように)。
- `blocksOfFormat2` の中の「木 → 平らな並び」を `flatBlocksOfTree(nodes, blockOf)` として取り出した。**Notion の貼り付けは、木(`{ block, children }`)で組み、字下げ・段組みの印はこの関数で付ける**
  (以前は字下げの数を持ち回っていた)。呼び出しの中身をまとめる所も木の言葉に直した。
- Markdown の書き出しの木(`mdTree`)は、保存形式の木の読み方(`blockTreeOf`)と同じ1か所を使う(段組みは列の順に並べたあと、列の印を外して読む)。
- 残したもの: HTML・Markdown の貼り付け(`blocksFromPastedHtml`)は、まだ字下げの数を持ち回って組む(Notion と違い、入れ子の読み方が HTML の構造と絡むため)。書体の id は貼る先の文書にあるものだけ残る。
- テスト: format2Suite に、関数だけの往復(書式・自由な色・部品・字下げの飛ばし・段組み・番号・ブロックの色が変わらない・version 1 も読める)と、アプリへの貼り付け(paste イベントに 2.0 の JSON を載せる)を足した。
  クリップボードを version 1 の書き方に戻すと `format2ClipboardIs20` が赤になることを確かめた。Notion・HTML・Markdown・表のセルの既存の貼り付けテストは変えずに緑。
- SW の版を v307 へ。

---

## v306

要点: 保存形式 2.0 の作業の PR5。**保存HTMLの本文は、パレットの色を値ではなく名前(クラス)で描く**。見た目は変わらない(設計 docs/format-2.0-design.md §7.9)。

- 文中の色: パレットの色(値がパレットとちょうど同じ)は `<span class="c-red">`・`<span class="bg-yellow">`。自由な色は `style="color:#c1512f"`(`rgb()` などは `#rrggbb` にそろえる)。
  外から貼った色はパレットに寄せず、元の色のまま(ユーザー決定)。エディタの中の html・色の選び方・見た目は変えない(書き出しだけ。`paletteClassesInHtml`)。
- ブロックの色: `class="block-fg c-green"`・`class="callout block-bg bg-gray"`(呼び出しの既定の背景も)。自由な色は今までどおり `style="--block-fg:#12ab34"`。
- 表のセルの色: パレットはクラス(`c-red bg-yellow`)、自由な色は style。データベースの列の印(`db-col-number`)と同じ class にまとめる(色のあるセルで落ちていた)。
- CSS(document-style.js の `paletteColorCss`): 値は `fmt.COLOR_PALETTE` の1か所から作る。**文書が使った色の分だけ**書く(`.c-red{color:#c13f2f;--block-fg:#c13f2f}.bg-yellow{…}` と、セル用の `table.doc-table td.c-red{…}`)。
  パレットを変えると、保存し直した文書はすべて追随する。
- テスト: format2Suite に「色を名前で描く」を足した(文中・ブロック・呼び出し・表のセル・自由な色・使った色だけの CSS・開き直した manifest の名前)。保存HTMLを開いた画面の**見える色**
  (computed style)で、パレットの値と同じ色で出ることを見る。パレットの名前への寄せを外すと `format2PaletteInlineByClass`・`format2PaletteBlocks`・`format2PaletteCells`・
  `format2PaletteCssOnlyUsed`(と本文の比べ)が赤になることを確かめた。`style` の文字を見ていた既存の4か所(core・calloutColorSuite・bugFixSuite)をクラスの確かめに直した。
- SW の版を v306 へ。

---

## v305

要点: 保存形式 2.0 の作業の PR4。**保存を 2.0 に切り替えた**(`VERSION = "2.0"`)。開くのは 2.0 と 1.0(1.0 の読み込みを外すのは PR8)。設計は docs/format-2.0-design.md §5〜§7・§9。

- 保存(`manifestOf`): ページは木(`children`・`extraIndent`・`columns`)、文字は `text` 1つ(書式があれば区切りの並び)、表・添付の欄は 2.0 の名前(PR3 の部品)。
  計算した値はブロックから外し、文書の最後の `derived.blocks`(id ごと)。題名の写し・`createdAt`・`integrity`・表の空の `text`・セルの既定値・開いたトグルの
  `open: true`・種類に関係の無い欄を書かない。番号の形は続きの最初の項目だけ。`fonts` は空なら書かない。
- 添付: 記録(名前・種類・大きさ・sha256)は manifest だけ、添付の JSON は中身だけ `{ chunkSize, data }`。保存HTMLのランタイムも合わせた。
- 読み込み(`documentOf`): 2.0 はまず 1.0 と同じ中の形の材料に直し、その後は今までと同じ検査を通す(図の絵は今どおり本文から拾う)。
- 提案の op(設計 §7.7): `setText` の text が並びなら書式ごと置き換え、`insertBlock` は `after` の部分木の後ろに同じ段で・`parent` は最初の子として・`item` は子ごと、
  **`deleteBlock` は部分木ごと消す**(ユーザー決定。子の行にも消す印)。ファイルの見張りの取り込みも木の言葉で作る(子を残して消した所・子のあるブロックの
  種類の変更は、子まで消えるので取り込まずに知らせる)。
- ゴミ箱の外したリンクの場所は木の中の場所(`parent`・`after`)。
- ブロックの自由な色: エディタの中でも `#rrggbb` を持てるようにした(外から来た色を寄せない。ユーザー決定)。文字色と背景色の両方を持つ 2.0 のブロックは、エディタでは文字色だけ。
- 文書チェック: 書式の無い段落(html なし。2.0 で開いた文書はすべて)の文中の数式の誤りも見る(以前は html だけを見ていた)。
- 表: 覆う相手のいない covered のセルは、2.0 では文字だけの普通のセルとして書く(`null` にすると文字が消えた)。中身の無い添付は添付の JSON に書かない。
- 保存の控えの見分け(`writtenManifestMark`)は `createdAt` の代わりに、書いた manifest の JSON そのもので見分ける。
- 保存HTMLの先頭の注釈・AI 向けの案内(docs/format/index.md)を 2.0 の形に書き直した(案内の `<` を `<` と書く所が `<` になっていたのも直した)。
- 設計から外れた所: データベースの `headerBefore` は残した。1.0 のファイルの提案の `insertBlock` も 2.0 の決まり(after の部分木の後ろ)で当てる。
  段組みの列の先頭にあったゴミ箱のリンクは、列を指す書き方が無いので段組みの後ろに戻る。
- テスト: format2Suite を 2.0 の往復に直し(1.0 から開いたものと 2.0 から開いたものの意味が同じ・2.0 の往復で変わらない・画面の文書)、提案の木の op・ゴミ箱の場所・
  自由な色・文書の欄を足した。fileWatchSuite に木の書き換えの取り込みを足した。manifest を読む約 30 スイートを 2.0 の形(または開き直した中の形)に直し、
  黄金ハッシュを更新した。部分木ごと消すのを1つだけ消すに戻すと `format2SuggestAcceptedAsTree`・`watchTreeEditsAsSubtrees` が、ブロックの自由な色を受けないと
  `format2BlockFreeColorKept`・`colorImportDropsUnknown` が赤になることを確かめた。
- デスクトップ版の通しの確かめ(src-tauri/linux-save-e2e.mjs)の本文の読み方を 2.0 の木に合わせた(この版では実機で流していない)。
- SW の版を v305 へ。

---

## v304

要点: 保存形式 2.0 の作業の PR3。2.0 の形との行き来の部品を、**まだ使わない関数として**足した(保存も読み込みも 1.0 のまま。挙動は変わらない。設計は docs/format-2.0-design.md §3・§4・§6・§7)。

- 区切り(run)⇄ html: `format2TextOfInlineHtml`(エディタの中の html → 2.0 の text。読み方は本文の無害化と同じ)・`inlineOfFormat2Text`(2.0 の text → エディタの中の `{ text, html }`。参照・日付の見えている文字は文書から作る)。数式・コードは文字の中の記法のまま。
- 色: パレットの名前か自由な色 `#rrggbb`(ユーザー決定。外から貼った色も寄せない)。パレットの値とちょうど同じ色は名前。`rgb()`・色の名前などは `#rrggbb` にそろえる。
- 木 ⇄ 平ら: `format2BlocksOf`・`blocksOfFormat2`(PR2 の `blockTreeOf` の読み方のまま。字下げを飛ばした所は `extraIndent`、段組みは `columns` のブロック)。
- 欄の名前の対応(設計 §6): 表(`headerRow`・`headerColumn`・`columnWidths`・`rowHeights`・`maxHeight`・`filter`・`groupBy`)、セル(印の無いセルは文字列、結合で隠れたセルは `null`)、添付(`width`・`align`・`display`・`height`)、ブロックの色(`color` / `background`)。種類に関係の無い欄・既定値は書かない。ページは `format2PagesOf`・`pagesOfFormat2`。
- 区切りの検査: `normalizeFormat2Text`(色・大きさ 6〜96・書体・リンク・部品の id と日付を確かめ、決まった形にそろえる)。木の検査は `blocksOfFormat2` の中(extraIndent・段組みの列の数・段組みの中の段組み)。
- 設計から外れた所: データベースの `headerBefore` は残した(外すにはエディタの直しが要る)。2.0 の書体は `serif`・`mono`・埋め込み書体だけなので、見本の `font-family: serif`(総称の書体)は文書の明朝の並びになる。ブロックの自由な色は、エディタの中で持てないので読み込みで外す(PR4 で決める)。
- テスト(format2Suite に足した): 機能見本(日本語・英語)の「中の形 → 2.0 → 中の形」で意味が同じ・2.0 の JSON が決まった形・保存HTMLの本文が同じ・2.0 の形になっている。字下げを飛ばした並び・トグルの中の段組み(列の先頭の飛ばし)・番号付きの子・書式の例の木の形と往復。区切り・木の検査。extraIndent を読まない・パレットの名前にしない、に壊すと赤になることを確かめた。
- SW の版を v304 へ。

---

## v303

要点: 保存形式 2.0 の作業の PR2。エディタの平らな並び(字下げ・段組み)を木として読む所と、その決まりを1か所にし、**番号付きリストの番号の続き方を直した**(保存形式は 1.0 のまま。設計は docs/format-2.0-design.md §4.2〜§4.4)。

- 不具合: 番号付きの項目の子(字下げした段落など)の後ろで、次の項目の番号が 1 に戻った(`1.` → 子の段落 → `1.`)。
- 根の原因: 番号を平らな並びの上で数え、「番号付きでないブロックが来たら、すべての段の数を切る」決まりだったため、子と「同じ段の切れ目」を見分けられなかった。親子の読み方(エディタの部分木 `subtreeRangeIn`・保存HTMLの描き方・Markdown の書き出し)が場所ごとに書かれていて、番号の数え方だけが親子を見ていなかった。
- 直した範囲:
  - `fmt.blockTreeOf(blocks)`(新): 平らな並びを木として読む1か所(エディタの部分木と同じ読み方。字下げを飛ばした所は `extraIndent`、段組みは1つの節)。
  - `fmt.numberedListInfo` をこの木の上で数えるようにした。続き = **同じ親の兄弟で、見た目の深さも同じ、続いて並ぶ番号付きの項目**(ユーザー決定 2026-10-28 の案イ)。子では切れない、同じ段の間にほかのブロック(段組みも)が入ると切れる、深さの違う兄弟は別々に数える。エディタと保存HTMLの両方がこの関数を使うので、両方が同時に直る。
  - `fmt.normalizeBlockTree(blocks)`(新): 平らな並びの決まり(字下げ 0〜20・段組みの組は続いて列の順・列が1つの組は外す・列は 8 まで)。app.js の `normalizeColumnLayouts` をここへ移して名前を `normalizeBlockTree` にした(中身は同じ。字下げの切り詰めを足した)。**字下げの飛ばしは許す**(ユーザー決定。Tab は変えない)。
  - ファイルを開くとき(`documentOf`)にも全ページ・ゴミ箱のページへ通すようにした(以前は開いていないページは、描くまで段組みの並びが直らなかった)。
- 残したもの: Markdown の書き出しの番号(Markdown の木の中で数える。PR6 で木の変換をそろえる)。字下げを飛ばした兄弟(深さ 3 と 1)が同じ番号になる形(設計 §4.4 のとおり)。
- テスト: 新しいスイート `blockTreeSuite`(番号の続き方・木の読み方・決まり・エディタと保存HTMLの番号・開くときの直し)。数え方を元に戻し、開くときの直しを外すと、`blockTreeChildDoesNotBreak`・`blockTreeDepthSeparate`・`blockTreeColumnsAndParents`・`blockTreeStyleCycle`・`blockTreeEditorNumbers`・`blockTreeOpenNormalizes` が赤になることを確かめた。今までの番号のテスト(countListAudioSuite の `listStyle*`)はそのまま緑。
- SW の版を v303 へ。

---

## v302

要点: 保存形式 2.0 の作業の PR1。manifest(保存HTMLの先頭の JSON)を読み書きする所を、境目の関数に集めた。**挙動は変えていない**(保存形式は 1.0 のまま。設計は docs/format-2.0-design.md §8・§9)。

- 根の原因: manifest の形を知っている所が散っていた(書き出しは `buildPortableHtml` の中に直に、読み込みは `documentFromManifest`、クリップボードの JSON の形と形式名は app.js、保存の控えの見分けは app.js が `"createdAt"` の行を直に組み立て、テストは約 30 か所で manifest をそれぞれの書き方で取り出していた)。このままだと 2.0 へ切り替えるときに、散った所を全部直す必要がある。
- 境目(document-format.js。すべて `fmt` から出す):
  - `manifestOf(doc, options)`: エディタの中の形 → manifest(`buildPortableHtml` から外へ出した。中身は前と同じ)。
  - `documentOf(manifest, attachmentStore, parsed)`: manifest → エディタの中の形(`documentFromManifest` の名前を変えた)。開く・ファイルの見張り・保存の控え(`documentFromWrittenManifest`)はここを通る。
  - `readPortableHtml(html)`: 保存HTMLから manifest と添付の JSON を取り出す(`parsePortableHtml` とテストの読み口が使う)。
  - `writtenManifestMark(manifest)`: 保存の控えの見分け(app.js が `"createdAt"` の行を直に作っていたのを移した)。
  - `clipboardJsonOf(payload)` / `clipboardPayloadOf(json)`: クリップボードのブロックの JSON(形式名 `doc-editor-blocks`・形の検査・無害化を app.js から移した。形式名は変えていない)。
  - `manifestTitleOf(manifest)`(部品): 別の HTML へのリンクの題名(`htmlDocumentTitle`)が manifest の先頭ページの題名を直に読んでいたのを移した。
- app.js: 上の関数を呼ぶだけにした。ファイルの中身の控え(`fileContentOf`)から、manifest にだけある欄 `derived` を外す行を消した(控えは必ず `documentOf` を通った文書から作り、そこで外れているため。結果は同じ)。
- テストの読み口: 保存HTMLから manifest を取り出す・書き換えるのは `tests/lib.mjs` の `manifestOfHtml`・`editManifestInHtml` と、ページの中の `SingleHtmlFormat.readPortableHtml(text).manifest` にそろえた(26 スイート)。
- 新しいスイート `format2Suite`(往復): 機能見本(日本語・英語)で、① 関数だけの「読み込み → 中の形 → 書き出し」がファイルの manifest と同じ、「中の形 → manifest → 中の形 → manifest」で manifest も中の形も変わらない、② アプリで「開く → 保存 → 開き直す → 保存」の manifest がファイルと同じで2回とも同じ、開いたあとの画面(メモリ上)の文書も同じ。読み込みで `listStyle` を落とすように一時的に壊すと、① ② のファイルとの比べが赤になることを確かめた。
- 残したもの(境目の外で manifest の形を知っている所): PR の本文と HANDOVER §4.58 の一覧。
- 黄金ハッシュ(portablePagesSuite)は変わらない。SW の版を v302 へ。

---

## v301

要点: PDF を大きく開いた画面で、Esc を押しても閉じないことがあった不具合を直した(ユーザー報告 2026-10-28)。

- 根の原因: Chrome の PDF ビューアは iframe の中で動く別の部品で、そこにフォーカスがあるとキーの出来事が親の文書に届かない。閉じる処理は親の window の keydown で受けているため、PDF の読み込みでビューアがフォーカスを取った場合や、利用者が PDF の中を押した場合に Esc を受け取れなかった。
- 直した範囲(`fmt.attachPdfView` の1か所。エディタと保存HTMLの両方に効く): 開いた直後と iframe の load のあとに、フォーカスが iframe にあれば画面そのものへ戻す。マウスが PDF の外(iframe の外の画面の上)へ動いたときも戻す(PDF の中で矢印キーなどを使っている間は奪わない)。
- 残したもの: × ボタン・外側を押して閉じる動き、開いた直後に画面そのものを選ぶ決まり(#266・#272)。
- テスト(pdfSuite `pdfViewEscapeAfterFrameFocus`): 開いたあとフォーカスが iframe に残らないこと、iframe にフォーカスがあっても PDF の外へマウスが動けば Esc で閉じること(エディタと保存HTML。直す前は落ちる)。
- SW の版を v301 へ。

---

## v300

要点: 描き方を1つにする方針(状態で分ける・見るだけの部品は Web Components を試す・見張りのテスト)を文書にし、試作した(Issue #268 の 2・3。DESIGN_PRINCIPLES P28・HANDOVER §4.57)。ユーザー就寝中のため、判断はこちらでした(PR の「判断の記録」)。

- 根の原因: エディタ(app.js + style.css)と保存HTML(document-format.js の書き出し・ランタイム + document-style.js の PORTABLE_*_CSS)が、同じ部品を2回作っていた。#139・#264・#266・#272 と同じ形のずれが続いていた。
- 試作 A(入れた): コードブロックを「状態で分ける」。触っていないコードは、保存HTMLと同じ `fmt.highlightedCodeHtml` の色の印の span で見せ、触っている(フォーカスのある)間だけ素の文字 + CSS Custom Highlight API で塗る。見た目は変わらない。
  - 入るのは押したとき(pointerdown の capture。ブラウザがキャレットの位置を決める前)とフォーカス。戻すのは離れた後。キャレット・選択は文字数で移す。入れ替えは編集ではない(文書・履歴・行の作り直しに触れない)。
  - 離れた直後に同じコードを押すと、「戻す」が押している最中に回ってきて選択が消えていた(試作中に見つけて直した。コードごとの回数と押している間の印で止める)。
  - 色の印の規則は `SHARED_CSS.codeTokens`(エディタにも入る)。保存HTMLの出力は変わらない。
- 試作 B(入れていない): 拡大表示の右上の道具を Web Components(`<doc-zoom-bar>`)にして測った。大きさは +87〜364 バイト、印刷・ページ内検索は問題なし。ただし道具は JS で開いたときにしか出ないので宣言的 Shadow DOM の利点が無く、shadow の外から部品が見えない(セレクタ・`document.activeElement`)ため、直す所が app.js 7・document-format.js 9・テスト 28 行。#266 で作りはもう1か所なので、得るものが無いと判断した。数字は HANDOVER §4.57。
- 見張り(テスト)を足した:
  - (a) 触っていないコードは保存HTMLの `<pre>` の中身と同じ: `codeStaticMatchesSaved`。ほかに `codeEditingDomStaysPlain`・`codeSwitchKeepsHeight`・`codeStaticClickPlacesCaret`・`codeStaticDragSelects`(codeHighlightSuite)。
  - (b) style.css が SHARED_CSS の部品に見た目を書かない: `styleCssLeavesSharedPartsAlone`(documentStyleSuite。ゆるい版)。最初に `.math-error` が当たった(インライン数式の誤りの見た目を style.css にも書いていた)ので、style.css 側を数式のブロックの誤り(`.math-canvas > .math-error`)だけに絞った。見た目は変わらない。
  - (c) 部品の見た目(計算値)をエディタと保存HTMLで比べる共通の手助け `tests/parity.mjs`(`partLook`・`sameLook`)。#266・#272 の `zoomToolbarSameInEditorAndSaved`・`pdfViewSameInEditorAndSaved` をこれで書き直し、違った値を diff に出すようにした。
- 小さなずれの直し:
  - 表を見せる高さの決まり(下限 80px・上限 100000px)を `fmt.tableViewHeight` の1か所に(以前はエディタに上限が無く、保存HTMLだけ上限で切っていた)。
  - ページ目次の幅(既定 240・最小 160・最大 画面の半分で 600 まで)を `fmt.clampPageTreeWidth` の1か所に(以前は app.js と保存HTMLのランタイムに数で別々に書いていた。ランタイムへは埋め込む)。
  - 表のグループの見出し行: 保存HTMLの余白をエディタの値(4px 8px・押すところ 2px 4px・高さ 32px 以上)にそろえた。行の高さが 38.3px → 41px、名前の左が 9.5px → 8.5px(エディタと同じ)。テスト `dbGroupHeadSameInEditorAndSaved`(dbMoreSuite)。
  - 数式のブロックの上下の余白: CSS の値は違う(エディタ 4px・保存HTML 6px)が、組みが違うため、測った間はエディタと保存HTMLで同じ(段落から数式まで 12px)だった。値は変えていない。
- 文書: DESIGN_PRINCIPLES に P28、HANDOVER §4.57(4つの部分・状態で分ける決まり・見張り・Web Components の測定・移す順番と今どこまで移したかの表・不採用にした案)。
- SW の版を v300 へ。

---

## v299

要点: PDF を大きく開いた画面を、エディタと保存HTMLで1つの作りにした(Issue #268 の 2 の最初の部品)。見た目はエディタの形にそろえた(ユーザー合意)。保存HTMLでは閉じるボタンが拡大表示と同じ図形の×になり、題名が左上、PDF の枠の大きさがエディタと同じになる。エディタの見た目は変わらない。

- 根の原因: 同じ画面を2か所で別々に作っていた。エディタは画像の拡大表示(#image-lightbox)に PDF の形(is-pdf)を足し、保存HTMLはランタイムの `openPdf()` が文字列で `.doc-pdf-view` を組み立て、見た目も style.css と PORTABLE_PDF_CSS に別々に書いていた。共通なのは `PDF_VIEW_HASH` だけで、閉じるボタン(保存HTMLは文字の×・1px の枠・角 8px)、題名(エディタは左上に重ねる、保存HTMLは上の真ん中に縦に並べる)、枠の大きさ(エディタは幅 min(1000px,92vw)・高さ 画面−96px、保存HTMLは flex で残りいっぱい)がずれていた。
- HTML は `fmt.pdfViewHtml()`、閉じるボタンは拡大表示と同じ `fmt.zoomCloseHtml()`(zoomToolbarHtml から切り出した)、見た目は `SHARED_CSS.pdfView` と `SHARED_CSS.zoomClose`(zoomBar から閉じるボタンを切り出した)、動きは `fmt.attachPdfView()` の1か所。保存HTMLへはソースを埋め込む。
  - 開いた直後は画面そのものを選ぶ(拡大表示と同じ。保存HTMLは以前 × を選んでいた)。Tab・Shift+Tab で閉じるボタンへ。Esc・暗い所を押すと閉じ、開く前の所(見本)へ戻す。
  - エディタは、画像の拡大表示とは別の要素(#pdf-view)にした。後ろの画面を止める処理(inert・コピー・貼り付け・Ctrl のキー)は、拡大表示と PDF の画面の両方で効くよう `lightboxIsOpen()` にまとめた。
  - style.css の .image-lightbox.is-pdf・.image-lightbox-pdf・.image-lightbox-title と、PORTABLE_PDF_CSS の .doc-pdf-view・.doc-pdf-title・.doc-pdf-close は消した。
- 保存HTMLで、PDF の枠と大きく開く画面のランタイムを PDF のある文書にだけ足すようにした(以前は全文書に入っていた)。PDF の無い文書の出力が短くなる(黄金ハッシュを更新)。
- テスト(pdfSuite): エディタと保存HTMLで、PDF の画面の題名・閉じるボタン・PDF の枠の計算値(寸法・枠・地・字・位置)が同じで、開いた直後のフォーカスと Tab も同じこと(`pdfViewSameInEditorAndSaved`。1280px・800px・375px。前の作りでは落ちる)。
- 残したもの: 800px 以下では、閉じるボタンの下の端(52px)が PDF の枠の上の端(48px)に 4px 重なる(エディタの前からの形のまま)。
- SW の版を v299 へ。

---

## v298

要点: 拡大表示で、右上の道具(倍率の帯・閉じるボタン)が図の右上の角をいつも隠していたのを直した(Issue #264)。図が枠より大きいとき、端より少し先まで動かせ、上は道具の下まで動かせる。道具の枠は 2px(ふだん薄いグレー寄りの白、選んだときは白)にそろえ、道具の作りをエディタと保存HTMLで1つにした(Issue #268)。

- 原因: 見る位置の範囲(`attachZoomPan` の `show()`)が「図の端を枠の端まで」で、右上に重なる道具のことを考えていなかった。
- `attachZoomPan`(document-format.js)に、道具の位置を受ける `controls.bar` を足した。範囲は `edges()`(余白。上は道具の下の端をその都度測る)と `place()`(1つの向きの位置)の1か所で決め、ドラッグ・ホイール・ピンチ・矢印キー・ボタンのどれも同じ範囲を通る。保存HTMLへはソースをそのまま埋め込むので、エディタと保存HTMLの両方に効く。
  - 端より 16px 先まで、上は道具の下の端 + 8px まで動かせる。図と余白が枠に収まるときは、今までどおり真ん中。
  - 「収まる大きさ」(Fit)は必ず真ん中に置く(範囲が広がったので、前の位置を寄せるだけでは真ん中にならないことがある)。
  - 残したもの: 狭い画面(800px 以下)で高さで収めた図は、Fit のときは道具と重なりうる(下へ少し動かせば外れる)。Fit の大きさは変えていない。
- 右上の道具の帯と閉じるボタンの枠を 2px にそろえた(ユーザー指定 2026-10-27「同じ見た目のほうが美しい」)。ふだんは薄いグレー寄りの白(色の値 `overlay-frame`)、閉じるボタンを選んだとき(フォーカス)は枠を白にする。以前は灰色の 1px で、閉じるボタンを選ぶと外に白い輪が出た。
  - 選んだ印を外の輪から枠の色に変えた。白い枠のすぐ外に輪が出て、エディタで開いた直後(本文から×へフォーカスが移るので、ブラウザが印を出す)に二重線に見えたため(ユーザー指摘)。帯の中のボタンの印(内側の輪)は変えていない。
- 開いた直後は、× ではなく拡大表示そのものを選ぶようにした(図を一度押した状態。ユーザー指摘「× にフォーカスしているのが気持ち悪い」)。以前はエディタも保存HTMLも、開くたびに × を選んでいた(理由の記録は無い)。キーはページ全体で受けるので、Esc・+ - 0 1・矢印はそのまま効く。Tab で最初のボタン(−)、Shift+Tab で最後のボタン(×)へ移る。
- 右上の道具(倍率の帯と閉じるボタン)の作りを1つにした(Issue #268 の 1)。以前はエディタ(index.html・style.css)と保存HTML(portableZoomRuntime・PORTABLE_ZOOM_CSS)で別々に作っていて、保存HTMLは閉じるボタンが帯の中・−+× が文字・字が 15px だった。クラス名は保存HTMLの部品の決まりどおり `doc-zoom-…`。Tab でボタンを回る処理も `fmt.moveZoomFocus()` の1つにした(以前はエディタと保存HTMLに同じ処理を別々に書いていた)。
  - HTML は `fmt.zoomToolbarHtml()`(document-format.js)の1か所。エディタは index.html の置き場を app.js が差し替え(id は今までどおり)、保存HTMLは同じ文字列を埋め込む。アイコンは `iconSvg` の絵を保存HTMLにもそのまま入れる。
  - 見た目は `DocumentStyle` の `SHARED_CSS.zoomBar`(エディタと保存HTMLの両方に入る規則)の1か所。style.css の .image-lightbox-bar・-tool・-level・-close の規則は消した。
  - 見た目はエディタの形にそろえた(ユーザー指示 2026-10-27「エディタ側のほうが見た目が良い」)。閉じるボタンの上に乗せたときの色は、トークン `overlay-close-hover` にした(以前は style.css に直に書いていた)。
- テスト(zoomViewerSuite): エディタと保存HTMLで、道具の各部品の計算された見た目(枠・地・字・高さ・位置・アイコンの有無)が同じこと(`zoomToolbarSameInEditorAndSaved`。前の作りでは落ちる)。
- テスト(zoomViewerSuite): 100% で右上・左下の角へ寄せきり、図と道具が重ならないこと、端との間・Fit が真ん中であることを、エディタ(1280px・800px)と保存HTMLで確認。
- SW の版を v298 へ。

---

## v297

要点: 拡大表示(図・画像・グラフ)が、スマホの2本指のピンチに対応した(Issue #258)。指の間を中心に拡大・縮小し、2本指のまま動かすと見る位置も動く。

- 原因: 拡大表示(`attachZoomPan`)が受ける操作は、ホイール・1本指/マウスのドラッグ・ダブルクリック・キーだけで、2本指を受ける処理が無かった(不具合ではなく未対応)。
- `attachZoomPan`(document-format.js)に、触れている指の記録と2本指のピンチを足した。保存HTMLのランタイム(portableZoomRuntime)へはソースをそのまま埋め込むので、保存HTMLとエディタの両方に効く(二重に作っていない)。
  - 拡大率は指の間隔の比で変え、上限・下限はホイールの拡大と同じ `limits()` を通る(別の値は作っていない)。ピンチを始めた指の間の点が、今の指の間に来るように位置を決める(2本指のままの移動はそのまま見る位置の移動)。
  - 2本目の指が触れたら、1本指のドラッグと「背景を押したら閉じる」の判定(`wasDragged`)を取り消す。ピンチの終わりに閉じない。残った1本の指はそこからドラッグの続き。
  - 1本指のドラッグ・ダブルタップ・ホイール・キーは変えていない。拡大表示の枠はもともと `touch-action: none`(ページのピンチを止める)で、閉じたあとはページのピンチが今までどおり効く(ページの touch-action・viewport は触っていない)。
  - `setPointerCapture` の例外(触れていない id)を握りつぶすようにした。
- テスト(zoomViewerSuite): 合成した PointerEvent(touch)2本で、拡大・縮小・指の間が中心・2本指の移動・上限下限・ピンチの後に閉じない・1本指のドラッグ・touch-action を、エディタと保存HTMLの両方で確認。
- SW の版を v297 へ。

---

## v296

要点: 公開に向けて、リポジトリ内の「ユーザーの発言の引用」の口調を整えた(依頼 2026-10-27「口調とかが荒かったり雑なのは、意味はそのままで表現を直してほしい」)。

- 引用(「ユーザー指示「…」」「PM原文転送」など)のうち、くだけた言い方・方言・誤変換・感情的な言い方を、意味を変えずに丁寧な書き言葉へ直した(CHANGELOG・DESIGN_PRINCIPLES・HANDOVER・CLAUDE.md・FEATURE_TEST_CHECKLIST・コードのコメント・テストのコメント)。目印・日付・Issue 番号は残した。「叱責」は「指摘」にした。
- CLAUDE.md の決まりを足した: ユーザーの発言を引用するときは丁寧な書き言葉に直して書く。
- 2回目: 言い回しのリストに頼らず、引用を機械的に全件(約380件)抜き出して1件ずつ読み直し、取りこぼしていた分(app.js の「＋ボタン押したら…いらん」・「パクって」・「ワーニング出す」・改行をまたぐ引用など約70か所)を直した。
- コメントの変更だけで、挙動は変わらない。通し番号を v296 へ。sample/・テストの判定の文字列・画面の文言は触っていない。

---

## v295

要点: 公開の方針を変えた(2026-10-27 ユーザー決定「そこまで丁寧に隠す必要はない。個人情報が無ければ、そのまま公開してよい」)。v294(#257)の引用・体制語の書き換えを戻し、公開しないのは node_modules/・.claude/ だけにした。

- v294 の書き換え(コメント・テスト・文書の「ユーザー指示「…」」「PdM」など約370か所)を戻した。引用は「ユーザーが決めた(勝手に変えない)」目印として開発に役立つため。CLAUDE.md・HANDOVER.md なども公開する(個人・会社の情報が無いことを確かめた)。
- 見張りのテスト publicTextSuite と CLAUDE.md の決まり 11(コメントに引用を書かない)は外した。
- 残したもの: 旧名の外向き URL の直し(github.com/woodenCaliper/Pagelith → Monolio。markdownSuite・見本)。公開しない範囲の1か所 `scripts/public-files.mjs`(中身を node_modules/・.claude/ だけにした。公開用へ写す手順が使う)。
- v294 で書き換えた DESIGN_PRINCIPLES.md は、v294 の中で元に戻していたので変わらない。

## v293

要点: 版の番号を整理した(OSS 公開の準備。2026-10-27 ユーザー合意)。アプリは 1.0.0(セマンティック バージョニング)、通し番号は内部用に build として残す、保存形式は 1.0、保存HTMLに両方の版を書く。

- **アプリの版 1.0.0**: 正は `document-format.js` の `APP_VERSION`。`package.json`(0.0.0)・`package-lock.json`・`src-tauri/Cargo.toml`(0.1.0)・`Cargo.lock`・`tauri.conf.json`(0.1.0)を 1.0.0 にそろえ、
  versionSuite が一致を見張る。上げるのは公開のリリースのときだけ。exe・インストーラー・リリースはこの番号(README の deb 名も `Monolio_1.0.0_amd64.deb`)。
- **通し番号は build として残す**: SW の `CACHE` は今までどおり変更のたびに上げる(接頭辞 `doc-editor-pwa-` も同じ)。画面右下は「v292」から「v1.0.0 · build 293」に。
  読むテスト・スクリプト(mathSuite・desktopAttachmentSuite・`src-tauri/linux-e2e.mjs`)も合わせた。
- **保存形式を 1.0 に**(0.8.21 から): 「ここから先は互換を守る」起点。今の読み込みは版で分岐せず項目を読むので、0.8.x のファイルはそのまま開ける。
  形式の版の書き方は `"1.0"`(`compareFormatVersions` が数字ごとに比べるのでそのまま使える)。足すだけなら 1.1、読めなくなるなら 2.0。
- **保存HTMLに両方の版**: manifest に `formatVersion: "1.0"` と `generator: "Monolio 1.0.0"`(参考。読み込みでは使わず、文書にも入れない)、`<meta name="generator">`、先頭の注釈
  (`SingleHtmlTechnicalDocument 1.0, saved by Monolio 1.0.0`)。docs/format・AI_GUIDE.md に説明を足した。1ページの黄金ハッシュを新しい形に合わせた。
- 決まり: CLAUDE.md の 3(3つの番号の役割と上げ方)・4(互換を守る起点は公開と保存形式 1.0)・並行 PR の版数を書き直した。HANDOVER に §4.54(番号の役割)と §4.44 に WSL の既定のブラウザ(Chromium)を足した。
- テスト: 新しい versionSuite(版の一致・画面の build 表示・保存HTMLの両方の版・形式 1.0)。

---

v292 より前(番号を3つに分けた v293 より前。v116〜v292 と、それより前の機能の表・作業中メモ・テスト項目数の付録)は [docs/changelog/v292-and-earlier.md](./docs/changelog/v292-and-earlier.md) へ移した(2026-11-02。文は変えていない)。

# 機能テスト用メモ: そのほかの機能(提案・文書チェック・数式・Notion との差から足したもの)

[FEATURE_TEST_CHECKLIST.md](../../FEATURE_TEST_CHECKLIST.md) の機能ごとの節のうち、この分野のもの(2026-11-02 に文を変えずに移した)。
節の並びは元のファイルの順。どの節がどのファイルにあるかは、FEATURE_TEST_CHECKLIST.md の索引。

## 提案(v240。形式 0.8.14)

- AI 向けの案内(docs/format/index.md)の書き戻しの例と提案の例が、そのまま動く(開くと提案が出る) → `aiGuideSnippetAddsSuggestion` `aiGuideExampleOpensAsSuggestions`
- 保存ファイルの先頭の注釈は、構成の事実と案内へのリンクだけ(書き方の決まりは書かない) → `aiGuideLinkInFile`
- 人・AI・道具が書いた提案を開くと、本文に差分(消す=赤の取り消し線、足す=緑、足すブロック=仮の行、消すブロック=薄い赤)、右に提案の木。
  上の帯に「提案 N」。id・before の無い提案(AI が書いた形)も開ける → `suggestOpenShowsDiffAndPane`
- 語句は数・単位の途中で切らない(25℃ → 23±2℃) → `suggestPhrasesKeepNumbersWhole`
- 木の途中の段(列)のチェックを外して「選んだ所を採用」→ 外した所は提案のまま残る → `suggestUncheckedColumnStaysPending`
- 表の範囲を選ぶと、その範囲の提案だけ決める帯 → `suggestRangeBarDecidesSelectedCells`
- 語句にマウスを乗せて出る帯で採用・戻す → `suggestPhraseDecidedFromPopup`
- 決めたのは Undo 1手で戻る → `suggestUndoRestoresDecision`
- すべて採用(足す・消す・セル・語句) → `suggestAcceptAllApplies`。すべて戻す(中身は変わらない) → `suggestRejectAllKeepsContent`
- 保存すると、結果(accepted / rejected / partial・語句ごと)と前の値が提案に残る。開き直すと決め終わった提案は出ない
  → `suggestSavedWithResults` `suggestReopenKeepsDecisions`
- 付いているチェック(緑の地に白の ✓)・主ボタン(適用)に、マウスを乗せても地の色が変わらない(1280・800 の両方)。状態を地で見せるほかのボタンも保たれ、ふだんのボタンの hover は薄い灰のまま → `hoverKeepsCheckedBox1280` `hoverKeepsCheckedBox800` `hoverKeepsLinkApply1280` `hoverKeepsLinkApply800` `hoverKeepsOtherStateButtons` `hoverPlainButtonsStaySoft`
- 提案の無い文書の manifest には suggestions を書かない → `suggestPlainManifestHasNoSuggestions`
- 書いた後に元が変わった提案は「古い」: 採用できない、戻すだけ → `suggestStaleCannotBeAccepted`
- 細工した提案(スクリプト・図の絵)は何も動かない → `suggestHostileContentIsInert` `suggestInsertItemHasNoPictures`
- 式のセルへの提案: 隣のセルを打って計算し直されても、差分(前の式と提案の式)が見えたまま → `suggestFormulaCellKeepsDiff`
- レビュー(PR #79)の直し(v241): 提案中の段落とはつながない → `suggestReviewMergeKeepsDiffOut`。同じブロックの消す+書き換えを一緒に採用
  → `suggestReviewDeleteAndSetTogether`。同じセルへの2つの提案は先だけ入る → `suggestReviewSecondOnSameCellNotApplied`。足すブロックの直し
  → `suggestReviewInsertIsSanitized`。書式・参照の印を残す → `suggestReviewFormattingKept`。同じ所に2つ足す順 → `suggestReviewInsertOrderKept`。
  細工した行き先 → `suggestReviewHostileTargetDropped`。id の重なり → `suggestReviewDuplicateIdsSeparated`
- 2回目の確認の直し(v242): ブロックを選んだ書式・書式のクリアは提案中の段落を飛ばす → `suggestReviewBlockFormatSkipsDiff`。提案だけが使う添付が
  残る・開くときの添付の id の付け直しが届く → `suggestReviewSuggestionAttachmentsKept`。段落ごとの書き換えは
  書式とリンクの行き先を見せ、書式ごと入る → `suggestReviewWholeShowsFormatting`(html と text が合わない変更の守りは 1.0 のファイル用で、v309 で外した)。何も当てられなければ Undo の段・未保存の印を付けない
  → `suggestReviewNoopLeavesNoUndoOrDirty`。insertedId は採用済みだけ → `suggestReviewForgedInsertedIdDropped`
- 提案の欄と、メニュー類・上の道具の帯の一覧の重なり(v284・v285。Issue #243): メニュー類は横の欄より上 → `popoversAboveSidePanes`。提案の欄を開いたまま、
  1280px・800px とも、欄が帯の下端から始まり、書体・大きさ・文字色・背景色のボタンを押せて一覧が隠れない → `toolbarMenusAboveSuggestPane`
- 3回目の確認の直し(v243): パネルを開いたままでも検索・置換の「すべて置換」が押せる(パネルはバーの下から) → `suggestReviewPaneLeavesSearchBarFree`。
  提案中の段落でも検索の色は一致した文字に付く → `suggestReviewSearchPaintsMatchedText`
- 既知の制限: 書式のある段落は、差分を見ている間は書式なしで見える(採用すると書式は残る)。参照の印・コード・数式の途中にかかる語句は
  採用できない。提案中の所は打てない・つなげない(決めてから打つ)。足せるのはブロックの追加・削除・文字・セルだけ
  (表の行・列の増減、ブロックの並べ替えはまだ)。ファイルが外で書き換わったのは見ていない(開き直すと出る)。

## 文書チェック(v289。Issue #236)

- 入口: File メニューの「文書をチェック…」・コマンドパレット → `checkMenuItem` `checkPaletteCommand`。新しいファイルは配る場所の全部に入る → `checkFileIsShipped`
- 判定は既存の窓口(表の式の語彙は formulaErrorOf の1か所。参照・数式・グラフも表示と同じ関数) → `checkReusesExistingJudgement`
- 正常な文書は「見つかった問題はありません」。「問題なし」は正しさの保証ではない・外部のリンクは調べないと書く → `checkHealthyIsOk` `checkOkIsNotAGuarantee`
- 見ていないページの各種の不整合: 参照先なし(消した・ゴミ箱・題名を外した)・ブロックへのリンク・閉じたトグルの中・ページのブロック・表のリンクのセル・
  文書に無い添付・表の式(#ERR・#CYCLE・#REF・0 で割る)・グラフ(使えないコマンド・データの表が無い)・数式(ブロック・文中)・図(Mermaid の文法の誤り)
  → `checkFindsMissingReference` `checkFindsMissingBlockLink` `checkFindsTrashReference` `checkFindsUncaptionedTarget` `checkFindsInsideClosedToggle`
  `checkFindsMissingPageBlock` `checkFindsMissingAttachment` `checkFindsBrokenCellLinks` `checkFindsFormulaErrors` `checkFindsChartError` `checkFindsMathErrors`
  `checkFindsMermaidError`。正常な所は出さない → `checkHealthyPartsNotListed`
- チェックの前後で文書が変わらない(画面の値・保存の結果) → `checkDoesNotChangeDocument`
- 選ぶと移る(別のページ・閉じたトグルを開く・セルを光らせる)。トグルを開いたのは「変わりました」に数えない → `checkJumpOpensPageAndToggle` `checkJumpFlashesCell` `checkJumpIsNotAnEdit`
- 直すと「変わりました」、再チェックで消える → `checkMarksStaleAfterEdit` `checkRecheckClearsFixed`
- 図を待つ間は「確かめています」、読み込めないときは「確かめられなかった項目」(問題に数えない) → `checkShowsWaitingForDiagram` `checkUncheckedWhenDiagramCannotLoad`
- パネルは帯の下・画面に収まる(1280px・800px)・閉じる → `checkPaneBelowToolbar` `checkPaneFitsNarrow` `checkPaneCloses`
- 既知の制限: 外部の URL・ゴミ箱のページは調べない。1つの表の式のエラーは30か所まで並べる(残りは件数)。連鎖したエラー(参照先のエラーが伝わったもの)も
  セルごとに出る。空の図・空の数式のブロックは問題にしない(文中の空の数式は出す)。
- 窓の頭(v334。Issue #293): 提案と文書チェックの窓を下までスクロールしても、頭(題名・×)は窓の上に残り、× を押せる(`checkPaneHeadStaysOnTop`・`suggestPaneHeadStaysOnTop`。確かめは tests/lib.mjs の `paneHeadStaysOnTop`)

## TeX数式

- `/math`(スラッシュ/＋メニューの「数式」)でブロック数式を作れる。ソース欄とプレビューが揃う
- 空の数式ブロックのプレースホルダは横書き1行で本文列の幅を使う(`.math-canvas` は
  `.chart-canvas` と同じく `grid-column: 2`。指定漏れで 40px ガター列に落ちる縦書きバグが実際に出た)
- **空の段落で `$$` と打ってもブロック数式には変わらない**(ただの文字として残る)。
  数式ブロックは「ブロックに付与した属性」であり自動変換しない、というユーザー方針。
  そのまま `$$abc$$` と閉じれば、行頭でも(前に文字がなくても)インライン数式になる
- TeX を打つとプレビューが MathML(ブラウザのネイティブ描画)で描かれる
  - 対応サブセット: `\frac` `^` `_` `\sqrt`(`\sqrt[n]{}` 含む)・ギリシャ文字・
    `\sum` `\prod` `\int`(上下限付き)・比較/演算記号・`\sin` 等の関数名(立体)・
    `\left(\right)` の自動サイズ括弧・`\begin{pmatrix}` 系の行列・`\text{}`・`\underbrace` `\overbrace`(v257。#137)
  - トップレベルの `\\` / `\newline` は行区切り(複数行は mtable・中央揃え)。
    行列の中の `\\` は従来どおり行列の行区切り(意味が違う点に注意)。
    末尾の `\\` は無視、連続 `\\` は空行。ソース中の物理改行(Enter)は入力できるが
    描画には影響しない(LaTeX と同じく無視。行は `\\` の数で決まる)
- 編集していない間はソースは1pxに畳まれ、描画結果だけが残る(display:none だと
  キーボードでフォーカスできないため畳むだけにする)。開閉は `.source-open` クラスで
  app.js が駆動する(:focus-within だとクリック時の静的選択モードで畳まれてしまう)
- ソーステキストのクリックは、クリックした文字位置にそのままキャレットが立つ
  (キャレットを乗っ取る処理は無い。普通のテキストブロックと同じ)
- 描画結果のクリックで編集へ戻る。エラー表示(ソースが見えている)ならクリックした
  文字位置へ、MathML 描画なら横位置の割合に対応する位置へキャレットが立つ
- 数式ブロックの Enter は改行(コードブロックと同じ)。Tab はタブ文字
- **変換できない TeX は壊さない**: ソースをそのまま(エラー色で)表示し、データは常に TeX ソースが正
- インライン数式・コードは**チップ方式**(v104 で作り直し。Obsidian のライブプレビュー型):
  - モデルも編集中のDOMも `あ$$abc$$え` という**素の文字列**。編集中の範囲には特殊構造が
    一切ない(ZWSPなし・隠しスパンなし・編集不可要素なし)
  - **キャレット(選択)が触れていない** well-formed な範囲だけを、contenteditable=false の
    ウィジェット1個(数式: `span.inline-math[data-tex]`+MathML、コード:
    `code.inline-code[data-code]`+整形表示)に見せ替える。切替は selectionchange 駆動の
    描画パスであってテキスト操作ではない
  - 閉じの `$$` を打っている間(触れている間)は素のテキストのまま。キャレットが離れた
    瞬間にウィジェット化される(専用の「変換処理」は存在しない)
  - 進入: 隣接位置からの ←→/Backspace/Delete がウィジェットを素テキストに見せ替え、
    キー本来の処理はブラウザ標準に任せる(←は1文字進んで閉じデリミタの内側、
    Backspace は閉じデリミタを普通に1文字削除=構文が壊れて素のテキストへ)。
    クリックでも進入できる(クリック位置の割合でキャレット位置が決まる)
  - 退出: キャレットが範囲から離れた瞬間にウィジェットへ戻る(ソースを再パース)
  - 素のテキスト状態では、先頭・末尾を含む全キャレット位置に1手1位置で立てて、
    どこでも文字を挿入できる。編集・IME・選択・Undo は普通の段落と同一のコードパス
  - **不変条件**: 編集状態の範囲は、同じ文字列を textContent 直代入したプレーン参照と
    全キャレット位置の字送りが一致する(一致する限り「キャレットが文字に被る」類の
    視覚バグは原理的に起きない)
  - **見せ替えは表示の状態遷移であって編集ではない**: ←→で出入りしただけでは
    Undo 履歴も dirty(未保存表示)も動かない(html キャッシュだけ静かに更新)。
    selectionchange は高頻度なので、範囲になり得る文字が無いブロックでは即座に帰る
- `Ctrl+Shift+E`(Notion と同キー)とツールバーの √x は、選択を `$$…$$` で括った
  素のテキストを挿入するだけ(キャレットは閉じの内側。外に出ると描画される)
- シリアライズはウィジェット→data-src(`$$tex$$` / バッククォート)、素テキスト→そのまま。
  検索の位置写像はウィジェットをソース文字数の不可分1単位として数える
- 検索は TeX ソースに当たる(モデル block.text に `$$tex$$` が入っているため)
- 保存HTMLには MathML を焼き込み(閲覧側にランタイム不要)、TeX ソースは data-tex と
  manifest に残る。開き直すと編集を継続できる(ラウンドトリップ)。旧構造
  (value/デリミタ入り)で保存されたデータも読める(互換ゲッター)
- 保存HTMLに編集UI(math-popover / math-canvas)の痕跡が混入しない
- 既知の制限: MathML の字形は OS の数学フォント依存(同梱フォント原則の例外。README 参照)
- 対応するテスト: `mathBlockCreatedBySlash` `mathPlaceholderIsHorizontal` `mathBlockRendersMathML`
  `mathBlockSourceCollapsesOnBlur` `emptyParagraphDollarsStayText`
  `inlineMathConvertsAtLineStart` `mathBlockEnterInsertsNewline`
  `mathBlockInvalidShowsSource` `inlineMathConvertsOnClosingDollars`
  `inlineMathArrowEntersSourceEnd` `inlineMathSourceEditsInPlace` `inlineMathExitRerenders`
  `inlineMathBackspaceDeletesDelimiter` `inlineMathBackspaceDeletesOneChar`
  `inlineMathCaretReachesBothEnds` `inlineCodeCanInsertAtStart` `inlineSourceMatchesPlainTextMetrics`
  `inlineMathBrokenDelimiterFallsBackToText` `inlineMathUnwrapUndoRestores`
  `inlineMathCtrlShiftEWrapsSelection` `inlineMathSelectionUndoRestores`
  `inlineMathToolbarInsertsNew` `searchFindsMathSource` `exportedMathRoundtrip`
  `inlineChipTransitionsKeepHistoryClean` `legacyInlineHtmlExportsMath`
  `mathBlockSourceClickPlacesCaret` `mathBlockCanvasClickEntersAtPosition`
  `mathLineBreakCommands` `mathBlockLineBreakRenders` `mathUnderOverBrace`

## Notion との差から足した機能(v283。形式 0.8.20)
- 表の絞り込みの条件(数・文字・日付・チェック)と列どうしの AND/OR。保存HTMLも同じ行を隠す(#180) → filterConditionSuite
- ブロックへのリンクをコピー・印で移って光る・別のページ・保存HTML・被リンクの一覧(#176・#188) → blockLinkSuite
- 呼び出し(絵文字つきの囲み)とブロックの色。Notion からの貼り付けもこの形。保存HTML・印刷も同じ見た目(#161・#162) → calloutColorSuite
- 文字数・番号の形(1.1 / 1. / a. / i.)・音声の再生(#189・#171・#164 の音声) → countListAudioSuite
- 絵文字の候補(「:smi」「:笑」)・文中の日付(「@今日」「@2026-10-30」。押して選び直す。保存HTMLは <time>)。IME の変換中・コード・URL・時刻では出ない(#175・#173)。絵文字の表は Unicode 公式データから scripts/build-emoji-data.mjs で作る(v290)。公式の名前(`:thumbs_up`・`:thumbsup`)・日本語の名前(「ロケット」)・旗(`:flag_japan`)でも出る → emojiDateSuite
- ブロックを別のページへ移す(子ごと・複数・Undo 1手)・ページのゴミ箱(元に戻す・完全に削除・リンクの場所も戻る・保存HTMLに出ない)(#193・#187) → moveTrashSuite
- Markdown の書き出し・読み込み(往復で並びが同じ・コードの言語も戻る・スクリプトは動かない)(#192) → markdownSuite
- 文書の書体・小さい文字・ページのアイコンとカバー(エディタと保存HTMLの位置が同じ・Undo・無害化)(#190・#184) → appearanceSuite
- コードの言語と色分け(17 言語・DOM は素の文字・IME・Undo・検索・貼り付け・長いコードでも打鍵が軽い)(#163) → codeHighlightSuite
- データベースの列の種類(複数選択・状態・URL・メール・電話・ファイル・作成/更新日時)とグループ分け(1000 行で軽い・保存HTMLも同じ組)(#178・#179) → dbMoreSuite

## 保存の状態・未保存の控え・ヘルプ・日本語の画面・右のパネルの置き方(v337)

- 保存の状態(draftRecoverySuite): 打つとメニューの帯の右に「未保存の変更あり」、タブの題名の頭に「●」。保存すると「保存しました」→ 開いたファイルなら「名前 保存済み」
- 未保存の控え(draftRecoverySuite): 打って 2 秒ほどで控えができる / 保存せずに閉じて開き直すと「未保存の控え 1」と知らせ / 「戻す」で打った文字が戻り、変更ありになる /
  保存すると控えが消える / 変更ありのまま「新しい文書」(確認に答える)で控えが消える / 一覧の「捨てる」で消せる / 編集中のほかのタブの控えは出ない
- ヘルプ(helpMenuSuite): ヘルプ → ショートカットの一覧(Esc で閉じる) / ヘルプ → 機能見本を開く(同梱の見本は ../docs/sample の日本語版と同じ中身)
- 新しい文書は空の段落1つ(カーソルを置くと「「/」でブロックを追加」)。ブロックの一覧は、段落・見出し1〜3 が先頭、表・グラフは見出し4・5 とトグル見出しより前(helpMenuSuite)
- 画面の言葉: メニュー・一覧・確認・案内が日本語。「/table」「/heading」などの英語の綴りでも今までどおり絞り込める(slashConvertSuite ほか)
- 右のパネル(sidePaneLayoutSuite): 800・1000px では提案・文書チェックのパネルが下に出て、本文が横に隠れない。最後の行までパネルの上へ送れる。表の道具の帯はパネルの上 /
  1280px では右に並び、表の道具の帯はパネルに掛からない / 開いたまま幅を変えると置き方が変わる

## 思いがけない誤りの知らせ・表の形の分割・型の検査の見張り(v338)

- 思いがけない誤り(unexpectedErrorSuite): 捕まえていない例外で、押すまで消えない知らせ「思いがけない誤りが起きました(…)。…開き直してください」/
  3 秒の間の2つ目の誤りでは出し直さない / ResizeObserver の知らせ・AbortError では出さない /
  変更ありなら控えをすぐ書き、「控えに残しました」と知らせる / 誤りの後も打てて、開き直すと控えから戻せる
- 表の形(appSplitSuite の `tableModelWorksWithoutApp` ほか): table-model.js が配る所(index.html・SW・デスクトップ版)のすべてにあり、table-formula.js より前に読む /
  窓口だけで、列の数の足りない表と結合の写しを直し、その tableRows で表の式を計算できる。表の操作全体は tableSuite ほかの表のスイートが見る
- 型の検査(scriptNamesSuite の `scriptTypeChecksClean`): 使われていない変数・関数・届かない処理・case の書き落とし・window の窓口の名前の書き違いが 0 件

## 保存HTMLの「Monolio で開く」(v340。Issue #329)

- 保存HTMLのボタン(openInDesktopSuite): file: で開くと右上に「Monolio で開く」。行き先は `monolio://open?file=<この文書の file: の場所>`(# から後は渡さない。日本語・空白の場所も) /
  紙に刷らない / Web 上(http)・エディタの中では出ない / 押しても画面から離れないと「入っているか確かめて」と案内し、ほかを押す・画面から離れると消える
- デスクトップ版の受け取り(openInDesktopSuite・exe): 起動のときに渡された文書を開き、Ctrl+S でそのファイルへ上書き / 起動中に渡されたら、保存していない変更を先に確かめ、
  「やめる」なら開かない / 受け口は実在する .html だけ(`cargo test` の open_request_tests)
- exe(実機。PR に結果を書く): 一度起動すると monolio:// が登録される / 起動していないときに monolio:// を開くと起動して開く / 起動中は2つ目を立てずに今の窓で開く /
  「プログラムから開く」(exe に .html の場所)も同じ / .html でない・file: でないものは開かない
## ページどうしのつながり(「[[」・無いページを作ってリンク・保存HTMLの被リンク・つながりの図。v341)

- 「[[」(pageMentionSuite の `mentionWikiBrackets`): 「[[」「［［」で「@」と同じ一覧 / 選ぶと「[[…」が消えて印 / Ctrl+Z 1回で「[[…」へ / 「]」で閉じる
- 無いページを作ってリンク(`mentionWikiCreatesPage`): 「[[」で無い題名を打つと、一覧の最後に「「…」を作ってリンク」/ 選ぶとページができ、印がそこを指す(今のページのまま。目次では未分類)/
  Ctrl+Z 1回でページも印も消える / 同じ題名のページがあれば出さない / 「@」では出さない / Esc で閉じた「[[」は、続けて打っても開き直さない(「@」は開き直す)
- 保存HTMLの被リンク(pageBacklinksSuite): 題名の右にリンクの印と数 / 一覧の行がエディタの被リンクと同じ / 行を押すとリンクのある所へ移って閉じる /
  Esc・ほかを押して閉じる / 紙に刷らない / 800px でも帯の右・一覧が画面に収まる / 1ページの文書には出さない
- つながりの図(pageGraphSuite): 表示 → ページのつながり / 点 = ページ・2ページの間は線1本(親子は実線、ほかは点線)/ リンクの無いページは下の段 / 今のページは色つき・最初に選ばれる /
  点を押す・Tab と Enter で移って閉じる / Esc で閉じる / 置き場所は毎回同じ・枠に収まる・点が重ならない / 800px でも窓が画面に収まる

## 操作ガイドをアプリの中で読む(v342)

- ヘルプ → 操作ガイド(コマンドパレットの「操作ガイド」でも): 1280px では右、800px では下にパネルが出る。文書はそのまま(打った文字・変更ありが残る)(usageGuideSuite)
- パネルの頭の章の目次を押すと、パネルの中でその章へ移る / 外のリンクは新しいタブ(デスクトップ版は既定のブラウザ)で開く / 「READMEに戻る」などの相対リンクは出ない
- 文書チェックを開くとガイドが閉じ、ガイドを開くと文書チェックが閉じる。× で閉じる
- 同梱したガイド(editor-pwa/guide/usage.md)は ../docs/usage.md と同じ中身

## 3D のメッシュ(STL・3MF・GLB。v345。Issue #336)

- 添付すると 3D の枠(meshViewerSuite の `meshStlShowsViewer`): 近づいたら自分で開き、立方体が描ける / 大きさ(mm)と三角形の数
- 操作(`meshControlsRotateZoomView`): ドラッグで回す / ホイールで寄せる / 決まった向き(上)
- 断面(`meshSectionShowsCap`): Z で切ると切り口が塗られる / 塗らないと板は無い / 位置のつまみ / 反対側 / 断面なしで戻る
- 形式(`meshReadsAllFormats`): 文字の STL / 3MF の標準の色(物の色・三角形の色)・部品・単位 cm / スライサーの 3MF(別ファイルの形・フィラメントの色・塗り)/ GLB の基本の色・頂点の色
- 窓は4つまで(`meshLimitsActiveViewers`): 5つ目が開くと、いちばん古い窓は「3D で見る」の待ちに戻る
- 行との付き合い(`meshViewerSurvivesRowRebuild`): 断面の操作のあとほかで Enter しても行はそのまま / 添付のブロックの文字が変わらない / 寄せのボタンで行を作り直しても、窓と回した向きが残る
- 重さ(`meshBigFileWaitsAndStaysResponsive`): 8 MB を超えるファイルは押すまで読まない / 読むのは Worker / 読む間の画面の止まりが 250ms 未満
- 読めないファイル(`meshBrokenFileShowsMessage`): 枠の中に一言 / ページの誤りにしない
- 見せる向き(`meshOrientationSetInEditor`): 上: +Y で大きさの並びが変わる / 水平に 90° / ブロックに書く / Undo・やり直しで窓も戻る
- 向きの保存(`meshOrientationKeptInSavedHtml`): 保存HTMLもその向き / 向きの道具は出ない / 開き直すと値が戻る / 読めない値は外す
- 保存HTML(`meshSavedHtmlRotatesAndCuts`): 開くと描けて、回せて、断面も使える / 3D の無い文書には窓のスクリプトも CSS も入れない
- 800px(`meshNarrowBarFits`): 道具の帯が枠からはみ出さない(折り返す)
- 未確認: デスクトップ版(exe・WebView2)・Linux(WebKitGTK の WebGL)、実物のスライサーの 3MF

## 作図(図形・文字・線。v350。docs/diagram-design.md)
- [ ] `/作図` で入れると見本の図(3つの図形と2本の矢印)が描かれる。コード欄を直すとその場で描き直し、誤りは帯に「エラー n」と行番号で出る(diagramSuite)
- [ ] 図のダブルクリックで画面いっぱいの編集画面が開き、文書は触れなくなる。左の道具はアイコン(diagramEditorOpens)
- [ ] 図形を置く・動かす(格子にそろう)・Alt を押しながら動かすと吸い付かない(diagramGridSnap・diagramAltFreesSnap)
- [ ] つなぐ点から別の図形へドラッグすると、名前でつないだ矢印になる(diagramPortDragConnects)
- [ ] 線の曲がりをずらしても、図形を動かすとずれを保って追従する。split で振り分け、bundle で合流、既定は重なる(diagramShiftFollows・diagramSplitSpreads・diagramBundleJoins・diagramOverlapByDefault)
- [ ] 編集画面の Ctrl+Z は編集画面の中だけ。閉じると文書に書き戻され、文書の Ctrl+Z で丸ごと戻る(diagramEditorUndo・diagramEditorWritesBack・diagramDocumentUndoReverts)
- [ ] 保存HTMLに描いた SVG が入る(diagramSavedHtmlShowsSvg)。色・数に属性を抜ける値を入れても SVG に出さない(diagramRejectsBadValues)
- [ ] 手で: 線の端をドラッグして別の図形・辺の決めた場所へ付け替えられる。右の設定の経路・両端の形・角の丸め・交差の飛び越えが絵に出る。Windows の exe で Alt を押して離してもメニューに注目が移らない(未確認なら PR に書く)

## 画像の注釈・切り抜き・回転(v360。形式 2.2。HANDOVER §4.86)
- [ ] 拡大表示の「注釈・編集」で編集画面が開く(画像ブロックから開いたときだけ出る)。矢印・黒塗りを置く・回転する → 完了で、文書の画像に反映される(imageEditSuite)
- [ ] 保存 → 開き直しても、保存HTMLをそのまま開いても、同じ絵で見える。形式は 2.2(imageEditSurvivesReopen・imageEditPortableShows・imageEditSavedInBlock)
- [ ] 値の確かめ(色・数・項目の数・不正な型)と、文字・画像の URL が SVG の属性を抜けない(imageEditSanitizes・imageEditSvgSafe)
- [ ] 同じ添付を使う別のブロックは変わらない。元に戻す・やり直しで編集が外れる・戻る(imageEditShownInDocument・imageEditUndoRemoves・imageEditRedoRestores)
- [ ] 切り抜きは範囲どおりの大きさ(imageEditCrops)。文字を置く・選んで動かす・Delete・編集画面の中の Ctrl+Z(imageEditTextPlaced・imageEditSelectMoves・imageEditDeleteRemoves・imageEditUndoInEditor)
- [ ] 焼き込んで確定は新しい PNG の添付になり編集が外れる。別のブロックは元の添付のまま。取りやめ(Esc)は何も変えない(imageEditBakes・imageEditCancelKeeps)
- [ ] 手で: 1280px と 800px の両方で、道具の帯が折り返しても操作できる。大きな写真(数千 px)で矢印を置いても重くない。印刷で注釈が出る。Windows の exe(未確認なら PR に書く)

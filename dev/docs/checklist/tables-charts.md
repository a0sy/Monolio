# 機能テスト用メモ: 表・グラフ・Mermaid の図

[FEATURE_TEST_CHECKLIST.md](../../FEATURE_TEST_CHECKLIST.md) の機能ごとの節のうち、この分野のもの(2026-11-02 に文を変えずに移した)。
節の並びは元のファイルの順。どの節がどのファイルにあるかは、FEATURE_TEST_CHECKLIST.md の索引。

## テーブル

- 表の全画面の編集(v238): 帯の「全画面」で、表だけを画面の幅いっぱいに。ほかは隠す。全画面のまま編集・Undo できる。Esc は編集を取り消してから閉じる。
  閉じたらスクロールの位置が戻る。保存には残らない。別のページへ移ったら抜ける
  → `tableFocusOpens1280` `tableFocusOpens800` `tableFocusEditsInPlace1280` `tableFocusEscCancelsThenCloses1280` `tableFocusCloseButtonAndNotSaved` `tableFocusEndsOnPageChange`
  - 全画面の見出し(Excel): 押して選ぶ・ドラッグ/Shift で複数・角で全部・境目で幅・選んだ列を動かす・スクロールでとどまる・右クリックの挿入削除(Undo 1手)・式の途中なら参照
    → `tableSheetHeadersShown` `tableSheetHeaderSelects` `tableSheetHeaderResizesColumn` `tableSheetHeaderDragMoves` `tableSheetHeaderSticks` `tableSheetHeaderMenu` `tableSheetHeaderInsertsRefWhileEditingFormula`
  - 複数の列を選んでいるとき、境目のダブルクリックは全部を自動調整・ドラッグは全部を同じ幅(Undo 1手)
    → `tableSheetMultiColumnAutoFit` `tableSheetMultiColumnDragSameWidth`
  - 見せる高さ(v235)を決めた表も、全画面では全行(閉じたら高さに戻る。決めた高さは残る) → `tableFocusIgnoresViewHeight`
- 行の高さ(v238。形式 0.8.13): ドラッグ・保存・保存HTML・開き直し・Undo 1手・ダブルクリックで中身に合わせる・↑↓キー・挿入/削除/並べ替えでついていく・
  全画面で複数の行に効く・右クリックの自動調整
  → `tableRowHeightDragAndSave` `tableRowHeightUndoOneStep` `tableRowHeightAutoFitAndKeys` `tableRowHeightFollowsRows` `tableRowHeightSheetMulti`
- 列の幅・行の高さのドラッグ中も、番号・見出し・つまみがついてくる(ふだん・全画面、列・行) → `tableResizeHandlesFollowDuringDrag`
- 行・列の挿入、ヘッダー行・列の切り替えで、カーソルは今のセルから動かない(v239)。消したときは同じ番号の位置。Tab で最後から足したときだけ新しい行へ
  → `tableInsertKeepsActiveCell` `tableHeaderToggleKeepsActiveCell` `tableDeleteMovesToSamePosition` `tableTabAtEndStillMovesToNewRow`

- Excel の基本機能(v232)
  - Shift+矢印で範囲を広げる・縮める(セルの端でだけ。文字の途中は文字の選択)。範囲が無くても Shift+クリックで範囲
    → `tableShiftArrowExtendsRange` `tableShiftArrowInsideTextSelectsText` `tableShiftClickStartsRangeFromActiveCell`
  - 配置(左・中央・右)。範囲に効く。もう一度で外す。Undo 1手。Tx で外れる。保存HTMLも同じ
    → `tableAlignAppliesToRange` `tableAlignSavedHtml` `tableAlignUndoToggleAndReset`
  - 数の見せ方(桁区切り・パーセント・小数の桁)。式の結果にも効く。編集中・コピーは元の値。保存HTMLも同じ。Undo 1手
    → `tableNumberFormatShows` `tableNumberFormatEditsRawAndCopiesRaw` `tableNumberFormatSavedHtml` `tableNumberFormatUndo`
  - 関数・比べる・文字・&(IF は選ばなかった側を計算しない)。文字の中の参照は書き換えない
    → `tableFunctionsBasic` `tableFunctionsCount` `tableFunctionsConditional` `tableFormulaStringNotRewritten`
  - $ の絶対参照: フィルで動かない・挿入にはついていく・F4 で切り替え
    → `tableAbsoluteRefFill` `tableAbsoluteRefFollowsInsert` `tableAbsoluteRefF4Cycles`
  - 並べ替え: 見出しは動かない・空は最後・同じ行を指す式は同じ行のまま・範囲とグラフはそのまま・Undo 1手・縦の結合では使わない
    → `tableSortOrdersBody` `tableSortFormulasFollow` `tableSortUndoOneStep` `tableSortRefusesVerticalMerge`
  - 並べ替えの式は Excel と同じく「行を新しい位置へコピーした」扱い(v246。Issue #87): 相対の行がずれる・$ の行は動かない・累計は並べ替えた順で計算し直す
    → `tableSortShiftsRelativeRows` `tableSortRecomputesRunningTotal`(tableCutSortSuite)
  - 絞り込み: 値の一覧で隠す・表の下に一言・↓は隠した行を飛ばす・消去とコピーは見えている行だけ・保存HTMLでも隠す・列の挿入でずれる・Undo・すべて解除
    → `tableFilterHidesRows` `tableFilterKeysAndRangeSkipHidden` `tableFilterSavedHtml` `tableFilterFollowsColumnInsert` `tableFilterUndoAndClear`
  - 範囲の切り取り→貼り付け(v246。Issue #87。Excel と同じ): 切り取りでは消さず点線で囲む・同じ表へ貼ると式ごと移る・移したセルを指す式とグラフは
    移した先を指す(範囲は全部が中のときだけ)・上書きされたセルを指す参照は #REF・Undo 1手・Esc / ほかの編集でやめる・表の外へ貼っても元は残る・
    別の表へ貼ると値を貼って元を空にする・結合が掛かれば移さない。絞り込みで隠れた行を含む切り取りは、今までどおりその場で空にする
    → `tableCutKeepsCellsUntilPaste` `tableCutPasteMovesFormulas` `tableCutPasteMovesChartRange` `tableCutPasteUndoOneStep` `tableCutEscCancels`
    `tableCutEditCancels` `tableCutPasteOutsideKeepsSource` `tableCutPasteOtherTableMovesValues` `tableCutPasteOtherTableUndoOneStep` `tableCutPasteRefusesMerged`(tableCutSortSuite)

- 本文の欄より広い表は、表の中で横にスクロールできる(v231)。番号・取っ手は見えている範囲だけ。セルに入るとセル全体が見えるまで動く。
- 長い表は、表の下の端のつまみをドラッグして見せる高さを決められる(v235。超える分は表の中でスクロール、見出しの行は上に残る。ダブルクリックで
  全部見せる。保存HTMLも同じ。印刷では全行。ロック中はつまみなし)
  → `tableHeightPlainShowsAll` `tableHeightDragLimits` `tableHeightHeaderStaysOnTop` `tableHeightLabelsOnlyForVisibleRows` `tableHeightSavedHtmlSameView`
  `tableHeightPrintShowsAllRows` `tableHeightReopens` `tableHeightDoubleClickShowsAll` `tableHeightUndoRestores` `tableHeightSanitizedOnOpen` `tableHeightLockedHasNoGrip`
  描き直し・ページの行き来でも横の位置は戻らない。列のドラッグは左右の端で横に自動スクロール。保存HTMLも箱の中で横スクロール、印刷は紙の幅に縮める
  → `tableWideScrolls1100` `tableWideScrolls800` `tableWideLabelsStayInView1100` `tableWideLabelsStayInView800` `tableWideKeepsScrollOnRender1100`
    `tableWideKeepsScrollAcrossPages1100` `tableWideColumnDragAutoScrolls` `tableWideSavedHtmlScrolls` `tableWidePrintFitsPage`

- 行・列を取っ手のドラッグで入れ替えられる(v230)。移動先に線。押すだけなら選択。Esc でやめる。Ctrl+Z 1回で戻る
  → `tableMoveShowsDropLine` `tableMoveRowWithinRange` `tableMoveUndoInOneStep` `tableMoveClickStillSelects` `tableMoveEscapeCancels`
  - 式: 1つのセルはついていく。範囲は中で動かせばそのまま、外へ出せば抜ける。グラフの範囲も同じ
    → `tableMoveRowOutOfRange` `tableMoveChartRangeStaysWithinRange` `tableMoveChartRangeFollows` `tableMoveColumnRefsFollow`
  - 列幅・データベースの列の種類も一緒に動く。ヘッダー行・列、データベースの1行目、結合を分ける移動はしない
    → `tableMoveColumnCarriesTypesAndWidths` `tableMoveKeepsHeaderRow` `tableMoveKeepsDatabaseNamesRow` `tableMoveRespectsMerges`
  - 行のドラッグで画面の上下の端にとどまると自動スクロール。窓の外で離したら動かさない
    → `tableMoveAutoScrollsAtEdge` `tableMoveLostReleaseCancels`

- 表をデータベースにできる(v229)。表の道具の帯の右端「データベース」・つまみのメニュー。1行目が列の名前。表に戻すと文字はそのまま
  → `tableDbToggleTurnsOn` `tableDbToggleUndoesInOneStep` `tableDbBlockMenuTurnsBack`
  - 列の種類(文字・数・日付・選択肢・チェック・リンク)を列の名前の左の印から選ぶ。選択肢は札、数は右寄せ、チェックは四角、リンクは題名
    → `tableDbColumnTypesShow` `tableDbTypeChangeUndoes` `tableDbCheckToggles` `tableDbSelectOffersColumnValues`
  - リンク: HTML を落とすと題名を読む。読めなければ元のまま。javascript: は受けない
    → `tableDbLinkDropReadsTitle` `tableDbLinkKeepsTitleWhenUnreadable` `tableDbLinkRejectsUnsafeHref`
  - リンクの行き先に同じ文書のページ(v267 #147): 「ページを選ぶ…」で選ぶ・Ctrl+クリックで移る・題名を変えると文字が元の題名のセルはついてくる・
    ページを消すと文字を残して行き先だけ外れる(確認に数が出る)・ロック中のページのセルが指すページは消せない・保存HTMLでも移る・
    別の文書へ貼ると無いページへの行き先は外れる
    → `dbPageLinkCtrlClickSwitches` `dbPageLinkPickerChooses` `dbPageLinkTitleFollows` `dbPageLinkDeleteKeepsText` `dbPageLinkLockedLinkerBlocksDelete`
      `dbPageLinkSavedHtmlSwitches` `dbPageLinkPasteDropsMissingPages`
  - リンクの列のセルへ URL をそのまま打つ(貼る)と、その URL へのリンクになる(行き先が空のとき。v268)。ふつうの文字はリンクにしない
    → `dbLinkTypedUrlBecomesLink`
  - ふつうの表のセルにもリンク(v269。形式 0.8.15): 上のリンクのボタンで行き先の窓(太字などは押せないまま)・ページを選ぶ・URL を打つ・
    HTML を落とす・Ctrl+クリック・保存HTMLと開き直し。選択肢・チェックの列には付けない
    → `cellLinkButtonWorksInTable` `cellLinkPagePickInTable` `cellLinkTypedUrlInTable` `cellLinkHtmlDropInTable` `tableLinkCtrlClickOpens`
      `cellLinkRefusedOnSelectColumn` `cellLinkSavedInTable`
  - セルの手伝いは、下に入りきらなければセルの上に出る(画面の下の方のセルで一覧を開いても切れない) → `dbPageLinkHelperStaysInView`
  - 結合のある表は確かめてから外す(やめると何も変えない)。Ctrl+Z 1回で結合ごと戻る
    → `tableDbMergeAsksAndCancelKeeps` `tableDbMergeOkUnmergesKeepingTopLeft` `tableDbMergeUndoRestoresInOneStep`
  - 列の追加・削除で種類も動く。保存・開き直しで残る。保存HTMLも同じ見た目。データベースではヘッダー行を外せない
    → `tableDbColumnTypesFollowColumns` `tableDbSavesAndReopens` `tableDbSavedHtmlShowsTypes` `tableDbReopenKeepsTypes` `tableDbKeepsHeaderRow`

- テーブルブロックを作れる
- セルに入力できる
- テーブル作成後も他のブロック操作が壊れない
- セル内で `Backspace` を押しても、テーブルブロックごと削除されない
- 文字が入ったセルで `Backspace` を押すと、1文字だけ削除できる
- セル内の `↑` `↓` で、同じ列の上下のセルへ移動できる(Excel / スプレッドシート風)
  - 折り返しで複数行になったセルでは、セル内の行移動が優先され、端の表示行でだけセルを移る
    (行の判定はテキストの改行位置ではなく描画矩形で行う)
  - 結合で覆われた位置は飛ばして、覆っている本体のセルへ移る
  - 縦に結合したセルからの `↓` は、結合の下端の次の行へ移る
  - ヘッダー行(th)でも同じように行き来できる
  - 先頭行の `↑`(キャレットが文頭のとき)と最終行の `↓` は、これまでどおり表の外のブロックへ出る
  - 移動先が表の端のセル(右下や空の先頭セル)でも、表の外へ抜けずにそのセルに留まる
  - 対応するテスト: `tableArrowDownMovesToCellBelow` `tableArrowUpMovesToCellAbove`
    `tableArrowUpAtTopLeavesTable` `tableArrowDownAtBottomLeavesTable`
    `tableArrowUpStaysInsideMultilineCell` `tableArrowUpLeavesMultilineCellAtTopLine`
    `tableArrowMovesAcrossHeaderRow` `tableArrowUpSkipsCoveredCell`
    `tableArrowDownFromMergedCellSkipsCoveredRows`
    `tableArrowDownIntoLastCellStays` `tableArrowUpIntoEmptyTopCellStays`
- セル内の `←` `→` で、文字端にいるときだけ隣のセルへ移動できる(Notion / Google ドキュメントの表と同じ読み順)
  - `→` は本文末尾にいるときだけ右隣へ(移動先のキャレットは先頭)。途中では既定のキャレット移動のまま
  - `←` は本文先頭にいるときだけ左隣へ(移動先のキャレットは末尾)。途中では既定のまま
  - 行の右端の `→` は次の行の先頭セルへ、行の左端の `←` は前の行の末尾セルへ折り返す
  - 表全体の最後のセルの `→` は次のブロックへ、先頭セルの `←` は前のブロックへ出る
  - 結合で覆われた位置は、覆っている本体のセルへ移る
  - ヘッダー行(th)でも同じように行き来できる
  - セル移動が成立した keydown は伝播も止める(Bug-T1 と同じ轍を踏まない)
  - 対応するテスト: `tableArrowRightAtEndMovesToNextCell` `tableArrowLeftAtStartMovesToPreviousCell`
    `tableArrowSidewaysMidTextStaysInCell` `tableArrowRightWrapsToNextRow`
    `tableArrowLeftWrapsToPreviousRowEnd` `tableArrowRightAtLastCellLeavesTable`
    `tableArrowLeftAtFirstCellLeavesTable` `tableArrowRightWorksInHeaderRow`
    `tableArrowLeftSkipsCoveredCell`

## 表

- `/table` コマンドで3行3列の表を作れる
- 表の中にカーソルがあるとき、画面の一番下の帯に操作ボタンが出る(v216。ユーザー選択)
  - 本文の上に浮かせない（浮かせる方式は直前の本文を隠してしまうという指摘があった）。上のツールバーにも出さない(狭い画面で文書がずれた)
  - 表の外へフォーカスが移ると操作ボタンは消える（`tableToolbarShownAtBottom` `tableToolbarHidesOutsideTable`）
  - 狭い画面でセルを押しても文書がずれず、トリプルクリックでそのセルの中身だけが選ばれる（`tableCellClickKeepsLayout` `tableCellTripleClickSelectsCell`）
- 式のポイントモード（Excel と同じ）
  - 式（`=` 始まり）を編集中に同じ表の別セルをクリックすると、フォーカスを移さず参照（`B2` など）がキャレット位置に入る
  - 参照が入るのは `=`・演算子・`(`・`,`・`:` の直後だけ。それ以外の位置のクリックは通常のセル移動
  - クリックで入れた直後の参照は、続けて別のセルをクリックすると置き換わる（手入力やセル移動でこのモードは終わる）
  - （`formulaClickInsertsReference` `formulaClickReplacesPointedReference` `formulaOperatorThenClickAppends` `formulaPointedComputes` `formulaNonPointClickMovesNormally` `plainCellClickStillMoves`）
- ポイントモードのドラッグで範囲参照（SUM 専用ではない一般規則）
  - 参照を挿入できる位置でセルをドラッグすると範囲参照（`A1:B3`）が入る。クリック=単一参照、ドラッグ=範囲は同一モード内の連続した挙動（別機能ではない）
  - ジェスチャ衝突は状態で解く: 「式編集中＋参照挿入可能位置」というアプリ状態での pointerdown（参照挿入の成立）だけがドラッグを範囲挿入にする。ドラッグ途中の推測分岐はしない
  - 範囲はドラッグ方向によらず 左上:右下 に正規化（右下→左上に引いても `A1:B2`）。結合セルを跨いでも格子座標のまま
  - ドラッグ中は参照テキストが live で更新され（`A1`→`A1:A2`→`A1:B2`…）、対象範囲がハイライトされる（離すと消える）
  - 連続するクリック／ドラッグは直前の参照（範囲含む）を置き換える
  - スカラー文脈に範囲を置いたときの評価エラーは評価系に任せる（挿入自体は拒まない）
  - 通常のセル範囲選択（式を編集していないときのドラッグ）・フィルハンドルのドラッグとは取り合いにならない
  - （`formulaRangeDragInsertsRange` `formulaRangeDragHighlights` `formulaRangeDragAvoidsCellSelection` `formulaRangeDragReplacesPrevious` `formulaRangeReverseDragNormalizes` `formulaRangeThenClickReplacesWithSingle` `formulaRangeAfterCommaAppends` `formulaRangeComputes` `formulaRangeAfterOperatorInserts` `formulaRangeNormalDragStillSelects` `fillHandleWinsOverPointMode`）
- 列・行まるごと参照（`A:A` / `A:C` / `2:2` / `2:4`。Excel と同じ）
  - 範囲が許される場所ならどこでも使える（SUM/MIN/MAX/AVERAGE 専用にしない）。スカラー文脈の評価エラーは評価系任せ
  - **格納は文字どおり**（P18「参照は意図を保存する」）: セルの text には `A:A` をそのまま持ち、どの層でも `A1:A10` への展開を書かない
  - **生きた参照**: 評価のたびに現在の表の形へ解決し、行・列の増減に自動で追従する（行を増やせば SUM の対象も増える）。全体参照の解決は「範囲の列挙」と「フィルタ」を分離してあり、ヘッダー除外はフィルタ側の1点にだけ置く
  - 行・列の挿入では参照ラベルも追随する（A 列の左に列を挿入 → `A:A` は `B:B`、範囲は `A:B`→`A:C`）。参照先の行・列そのものを削除すると `#REF`
  - 軸違いの削除には巻き込まれない（New-24）: `A:A` のある表で行0を削除しても式は `A:A` のまま再計算され、`2:2` のある表で列0を削除しても同様（remap は軸対応の rowRole/colRole で、全体参照の「代表行0/代表列0」は端点として扱わない）
  - （`wholeColRefSurvivesFirstRowDelete` `wholeRowRefShiftsOnFirstRowDelete` `wholeRowRefSurvivesFirstColumnDelete`）
  - **エラー語彙の使い分け（Excel に合わせて #REF を正式採用）**: `#REF`＝参照切れ（参照先の行・列の削除、フィルで表からはみ出した参照）/ `#MERGE`＝結合セルの別名混在（下記）/ `#ERR`＝それ以外（構文・型・0除算など）/ `#CYCLE`＝循環。式の中の `#REF` トークンは表示も `#REF`
  - 式セル自身が対象の列・行に入ると `#CYCLE`（Excel の循環参照と同じ。自身を除外する独自仕様にしない。ヘッダー文字列も「数値だけ集計」規則で自然に無視され、専用分岐を書かない）
  - フィルの相対シフト: 列参照は横方向だけ動く（右へ `A:A`→`B:B`、下では不変）。行参照は縦方向だけ動く（下へ `2:2`→`3:3`、右では不変）。左端からはみ出せば `#REF`
  - 式のポイントモード中に行・列選択ハンドルをクリックすると `A:A` / `2:2` が入る（Excel の列ヘッダクリックと同等。直前参照の置き換え規則も同じ）。式編集中でなければハンドルは従来どおり行・列の選択
  - （`wholeColumnRowSyntaxComputes` `wholeColumnRefFollowsRowInsert` `wholeRowRefFollowsColumnInsert` `wholeColRangeRemapsOnColumnInsert` `wholeRowRangeRemapsOnRowInsert` `wholeRefFollowsDeletes` `wholeRefSelfCycleDetected` `wholeRowRefDeletedRowBecomesRef` `wholeColumnRefDeletedColumnBecomesRef` `wholeColumnRefFillDownUnchanged` `wholeRowRefFillRightUnchanged` `wholeRowRefFillDownShifts` `wholeColumnRefFillRightShifts` `wholeColumnRefFillPastEdgeRef` `wholeRefHandleInsertsColumnRef` `wholeRefHandleInsertsRowRefReplacing` `wholeRefHandleStillSelectsOutsidePointMode`）
- ヘッダー行・ヘッダー列と全体参照の除外（Excel の構造化テーブル方式。ユーザー承認済み）
  - **全体参照（`A:A` `2:2` 等）だけが宣言済みヘッダーを除外**する。明示範囲（`A1:B3`）は従来どおり全セルを含む（意図的に含めたいときの逃げ道）
  - ヘッダー行は既存のヘッダー行トグル、ヘッダー列は新設のヘッダー列トグル（表ツールバー、対象は最左列）で宣言する。未宣言の表では除外しない（素の Excel の `A:A` と同じ）
  - 除外は「参照の書き換え」や「事前展開」ではなく、全体参照を現在の表形状へ解決する箇所の**フィルタ1点**にだけ置く（P18 整合）。トグル切替後の再計算で結果が追従する
  - **ヘッダーフラグは「位置」に付く**: 先頭に行・列を挿入したら、新しい行0/列0がヘッダーになり、全体参照の除外対象も新行0/列0へ移る（Excel のテーブルと同じ）
  - 見た目: ヘッダー行・列のセルは**背景トーン＋太字**で本文セルと一目で区別できる（点線下線=式セル / 破線枠=フィル・参照プレビュー / 塗り=セル選択、の既存マーカー語彙と取り違えない系統）。保存HTMLにも同じ意匠を焼き込む（行は `doc-table-header`、列はセル自身の `doc-th-col` クラス）。ラウンドトリップで両フラグが戻る
  - ヘッダー行（⬒）とヘッダー列（◧）のアイコンは「片側が塗られた四角」の同じ視覚言語で対称（ユーザー指示: ペア感が一目で分かること）。ツールチップも「ヘッダー行」「ヘッダー列」で対称
  - （`wholeRefIncludesAllWithoutHeader` `headerToggleRecomputesWholeRefs` `explicitRangeIncludesHeader` `headerColumnExcludedFromWholeRowRef` `headerColumnTogglesTh` `headerCellsVisuallyDistinct` `headerFlagSticksToPosition` `headerColumnRoundtrips` `exportedHeaderKeepsLook` `headerToggleIconsArePaired`）
- ヘッダー境界と結合の制約（ユーザー指示:「ヘッダーがどこまでかが崩れる」ため）
  - 宣言された軸ごとに「ヘッダー|本文」境界（行0|行1・列0|列1）をまたぐ結合を禁止。結合ボタンは境界をまたぐ選択で disabled になり、実行もされない（二重の守り）
  - 境界をまたがない結合（ヘッダー行内の横結合・本文内の結合）は従来どおり可能。行・列の両方を宣言した角セル（A1）も同じ2条件の合成だけで決まる（角の特別分岐を書かない）
  - またぐ結合が既にある表でヘッダーをONにすると自動で分解してからヘッダー化（Excelのテーブル化と同じ）。文字は本体セルに残り、通知（setStatus）が出て、Undo 1手で「分解+ヘッダー化」がまとめて戻る
  - またぎ状態を作る全経路を塞ぐ: 結合操作・トグルONに加え、**ヘッダー行/列そのものの削除**（本文の結合が新しい行0/列0へずり上がる経路）でも自動分解+通知。行・列の挿入はヘッダーが位置に付く規則と不変条件により、またぎを作らない（監査済み）
  - （`headerMergeCrossBoundaryRefused` `headerRowInternalMergeAllowed` `headerCornerMergeRefused` `headerToggleSplitsCrossingMerge` `headerToggleSplitUndoIsOneStep` `headerExclusionWorksAfterAutoSplit` `headerDeleteAutoSplitsSlidingMerge`）
- 表の列幅（ドラッグ+ダブルクリック自動調整。Excel/スプレッドシート風）
  - セルを選んでいる間、各列の右端に縦帯のセパレータ（`role=separator`、col-resize カーソル、段組みの column-resizer と同じ操作言語）が出る。ドラッグで**その列だけ**が変わる（隣は不変=表全体の幅が列幅の合計に変わる）
  - 最初のドラッグで全列の実測幅を `tableColumnWidths` に焼いてから対象列だけ変える（未設定の表は従来どおり width:100% の均等割り）。表の幅は合計の明示 px（width:auto は親幅で頭打ちになり列が圧縮される実測バグを踏むため）
  - ダブルクリックで最長セル内容にフィット（測定は off-DOM の測定用スパン、colSpan>1 のセルは対象外）。帯にフォーカスして ←→ キーでも ±16px
  - 最小幅 48px。幅変更1回= Undo 1手（履歴は最初の実変更の直前に1回。動かないクリックは履歴を積まない）
  - 競合しない: セル中央のドラッグは従来のセル範囲選択、式編集中のセパレータドラッグは幅変更（参照は入らない）。アクティブセルの右下角は**フィルハンドルが優先**（z-index。Excel と同じ）。境界が結合セルの内部を通る列にはセパレータを出さない（見えないデッドゾーンを作らない）
  - 列の挿入・削除で幅の配列が splice で追随。保存HTMLには colgroup+合計幅で焼き込み、manifest 経由のラウンドトリップで `tableColumnWidths` が戻る
  - （`colResizeDragWidensOnlyTarget` `colResizeUndoSingleStep` `colResizeMinWidth` `colResizeDoubleClickFits` `colResizeKeyboardAdjusts` `colResizeAvoidsOtherGestures` `colResizeKeepsWidthsAcrossColumnInsert` `colResizePersistsRoundtrip`）
- セル結合の新モデル（「結合は表示だけ、グループ=1つの論理値」。ユーザー承認仕様）
  - 結合しても内部の各セルは独立に存在し、全員が本体と同じ値・色を持つ（ミラー）。ミラーの共通出口は `tableRows` の正規化1点（全読み書きが通る）で、input・フィル・置換・remap のどの経路で本体が変わっても自動整合。保存 manifest のメンバーにも値が入る
  - どのメンバー座標（A1/A2/B1/B2）でも参照でき同じ値を返す。解除すると各セルに同じ値・色が残り、参照は壊れない（集計は見た目どおり各セルぶんになる）
  - 範囲参照・全体参照（`A:A`）・グラフの range は**グループを1回だけ**数える。列挙は `rectNumberValues` の共通1箇所（ヘッダー除外フィルタと同居）で、**本体が範囲外でもメンバーが触れていれば1回**（covered スキップ方式は取りこぼす）
  - 1つの式に同一グループの**異なる座標**を混ぜると `#MERGE`（検査はトークン化直後の1パスで単一セル参照のみ。範囲は列挙側が守るので `=A1+SUM(A1:B5)` は合法。`=A1+A1` の複数回使用も合法）。ツールチップは「式 — 説明」形式（実座標入り: 「A1 と A2 は同じ結合セルの別名です…」）、確定時に setStatus でも通知、保存HTMLにも同じ title を焼き込み
  - 結合を知るのは cellOriginInRows への正規化だけ（読む側の使用箇所: 範囲列挙の dedup / 循環検出の seen キー / 式単位の重複検査 / 従来からの rawTableCellText。構造操作系の既存呼び出しは別）。別名経由の自己参照も正規化された鍵で `#CYCLE`
  - ポイントモードは格子を見る: 結合セルのクリックは**クリック位置のメンバー座標**を挿入（左半分なら A1、右半分なら B1。幾何は colgroup 適用後の実レイアウトから算出）。矢印・Tab のナビゲーションは従来どおり「結合=1セル」
  - 旧文書（covered が空）は読み込みの正規化で本体値がメンバーへ複製されて移行。`parsePortableHtml` は値入り covered を落とさない（往復）。部分書き込み（フィルが結合の一部にだけ書く形）は従来どおり安全側で拒否。ヘッダー境界の結合禁止（P19）とは共存
  - （`mergedMemberAliasSharesValue` `mergedRangeCountsGroupOnce` `mergedMemberTouchCountsOnce` `mergedAliasMixShowsMergeError` `mergedSameAliasTwiceLegal` `mergedChartCountsGroupOnce` `mergedAliasCycleDetected` `mergeKeepsSingleValueAggregate` `mirrorOnEditReachesMembers` `mirrorOnReplaceReachesMembers` `mergedModelSavesMemberValues` `mirrorOnColorReachesMembers` `mirrorOnRemapReachesMembers` `unmergeKeepsValuesAndRefs` `mergedPointModeUsesGridCoordinate` `mergedRoundtripKeepsMemberValues` `legacyCoveredMigratesOnLoad`）
- 表セル編集の Esc キャンセル（Excel と同じ）
  - Esc は「セル編集セッションのキャンセル」: **編集開始時の値へ戻す**（数式に限らずセル編集全般）。開始値のキャプチャはセルの focus ハンドラ1点（focusTableCell 経由も同じ focus を通る）
  - キャンセル後は編集モードを抜けた扱いで、フォーカスはセルのまま。再計算・依存グラフも戻った値で整合（復元は既存の input 経路を通すのでミラー(結合)も自動整合＝結合セルのキャンセルで全メンバーが開始時の値に戻る）
  - ポイントモード中の Esc も「編集開始時の値へ戻す」で一貫（参照挿入・置き換えマーカー・ドラッグ・ハイライトを破棄）
  - **優先順位は「最も局所の状態が勝つ」**: セル内の Esc は onTableKeydown が消費して stopPropagation。グローバル Esc（検索バー・パレット等を閉じる document capture リスナー）は発生元がセルなら一歩引く。非編集時（セル外フォーカス）の Esc 挙動は従来のまま
  - Undo を汚さない: 履歴の外科手術はせず、復元は同一セルの coalesce 窓に合流（Esc 後の Undo は同値で無害、次の Undo で「編集開始前の直前操作」が戻る）。※この前提だった「セル連続入力の coalesce」自体が壊れていたのを **New-25** として発見・修正（beforeinput のバブルが別キーの saveHistory を挟み、打鍵ごとに履歴が分解されていた。onBlockBeforeInput に表ガード追加）
  - （`escCancelRestoresPlainCell` `escCancelRestoresFormulaCell` `escCancelRestoresMergedMembers` `escCancelDuringPointMode` `escCancelKeepsUndoClean` `escCancelScopedAgainstSearchBar`）
- セルの色
  - セル（または取っ手・ドラッグで選択した行・列・範囲）に、ツールバーの背景色・文字色ボタンで色を塗れる
  - 標準色スウォッチとカスタム色入力の両方が効く。塗ったあともセルの編集は続けられる
  - `Tx`（書式クリア）でそのセル（範囲）の色をまとめて外せる
  - 色はモデル（`cell.color` / `cell.background`）に入り、再描画・保存HTMLでも保たれる
  - セル編集中も色ボタンと Tx は有効（フォント・サイズ・B/I/S は無効のまま）
  - セルへの入力がブロックの本文（block.text）へ漏れない（漏れると再描画で表の上に文字が現れる）
  - （`cellBackgroundAndTextColorApply` `cellColorsSurviveRerender` `cellTypingDoesNotLeakIntoBlockText` `rowSelectionBackgroundColorsAllCells` `cellFormatResetClearsColors` `exportedCellKeepsColors`）
- 数式セルの見分け（計算値には点線の下線）
  - 式（`=` 始まり）のセルは、計算結果に淡い点線の下線が付く。手で入れた値には付かない
  - マウスを乗せると元の式がツールチップで見える。編集中（フォーカス中）は式そのものが見えるので下線は消える
  - 式⇄値の書き換えに追随する。保存した単一HTMLにも同じ印とツールチップが付く
  - （`formulaCellShowsDottedUnderline` `plainCellHasNoUnderline` `formulaUnderlineFollowsEdits` `exportedFormulaCellUnderlined`）
- 行・列の選択ハンドル（Notion と同じ）
  - アクティブなセルの「列の上」と「行の左」にだけ小さな取っ手が出る
  - 押すとその列・行がまるごとセル範囲として選択され、「セルを結合」などに使える
  - 別のセルへ移ると取っ手も付いてくる。表の外へ出ると消える
  - （`tableRangeHandlesAppearForActiveCell` `tableColumnHandleSelectsColumn` `tableRowHandleSelectsRow` `tableRangeHandlesFollowActiveCell` `tableRowSelectionCanMerge` `tableRangeHandlesHideOutsideTable`）
  - 本文の中に置くとボタンの記号がブロックの文字として数えられ、キャレットの端判定が狂う
- 行を上/下に挿入、行を削除できる
- 列を左/右に挿入、列を削除できる
- 道具の帯の挿入の4つは Material Symbols の形、削除の2つは「消す行・列の両側に残る形と ×」を Material とそろう線で描いた形(v355。Issue #348)。6つとも違う絵（`tableRowColIconsMatchMaterial`）
- 最低1行1列は残す（それ以上は削除できない）
- 構造の変更は Undo・Redo で戻せる
- セルをドラッグして範囲を選べる（Shift+クリックでも範囲を広げられる）
  - 表のセル上のドラッグは、ブロックまたぎのテキスト選択を起動しない
    （起動すると入れ物へフォーカスが移り、操作対象のセルが分からなくなる）
- 選んだ範囲を1つのセルへ結合できる（縦・横どちらも）
  - 中身は失わず、空でない文字を繋げる
  - 覆われたセルは描画・保存の両方から省く
  - 範囲の端で結合が切れている場合は、その結合を含む矩形まで広げてから結合する
- 結合を解除して1マスずつに戻せる
- ヘッダー行を切り替えられる（1行目が `th` になる）
- 結合と行列数は保存HTMLへ `colspan` / `rowspan` として引き継がれる

## 表の数式

- `=` で始まるセルを式として計算する
- セルの指定は `A1` 形式、範囲は `A1:B3` 形式
- 四則演算（`+` `-` `*` `/`）、括弧、単項マイナスが使える
- 剰余 `%` が使える（`* /` と同じ強さ。0で割ると `#ERR`、符号は割られる側。`tableFormulaCasesMatch` ほか）
- `AVERAGE` が使える（数値の入っているセルだけで平均。対象が無ければ `#ERR`。`tableFormulaCasesMatch` ほか）
- 累乗 `^` が使える（Excel と同じ思想）
  - `*` `/` より強く効く（`=2*A1^2` は `2*(A1^2)`）
  - 左結合（`=2^3^2` は `(2^3)^2 = 64`）
  - 単項マイナスが累乗より先（`=-2^2` は `4`）。負の指数 `=2^-2` も可
  - （`tableFormulaCasesMatch`）
- 関数は `SUM` `MIN` `MAX` の3つ。範囲でも引数の並びでも渡せる
- 関数の引数には式も書ける（例: `=MAX(A1*2,B1*3)`）
- 参照先のセルを書き換えると、その場で計算し直す
- 編集中は式そのものを表示し、離れると計算結果を表示する（Excel と同じ）
- ゼロ除算・文法の誤り・未対応の関数は `#ERR`
- 自分自身や相互に参照し合う式は `#CYCLE`（無限に回らない）

## グラフ

- `/chart` コマンドでグラフブロックを作れる。書き方の見本が入っている
- 定義は matplotlib.pyplot に似せた「1行1コマンド」の形
  - `scatter(A1:A10, B1:B10)` 散布図
  - `plot(A1:A10, B1:B10)` 折れ線
  - `bar(A1:A10, B1:B10)` 棒
  - `hist(C1:C50, bins=12)` ヒストグラム
  - `title("...")` `xlabel("...")` `ylabel("...")` `grid(false)` `xlim(0,10)` `ylim(0,50)`
  - `label="..."` を付けると凡例に出る
  - `table(2)` で文書内の n 番目の表を指定できる（既定は上にある一番近い表）
- 値は表から読む。式のセルは計算結果を読む
- 表を書き換えるとグラフが追従して描き直される
- 絵は本文の外に置く（軸の文字がブロックの文字として数えられないように）
- 書き方の誤りは、その場で理由を出す（使えないコマンド・範囲がない・読めない行）
- 保存HTMLには、見えていた絵と定義をそのまま載せる
  - 書き出した文書では値が変わらないため、描き直しの仕組みは持たせない
- 外部ライブラリは使わずSVGを組み立てる（オフラインと単一HTML保存のため）

- 添付画像を左揃え・中央揃え・右揃えに切り替えられる
- 揃えのボタンは文字ではなく、ワープロで一般的な行揃えアイコン
  - 長い線と短い線を交互に並べた形で、短い線の位置が向きを示す
  - 読み上げ用のラベルは Align left / Align center / Align right
- ファイル名・容量・配置・Downloadは画像ブロックの選択中だけ表示される
- 別のブロックや画面の余白を選ぶと画像の情報と操作が非表示に戻る
- 添付画像をダブルクリックすると暗い背景の拡大プレビューが開く
- 拡大画像は縦横比を保ち、画面内に収まる最大サイズで中央表示される
- 拡大プレビューは閉じるボタン・`Escape`・画像外の背景クリックで閉じられる
- 拡大プレビューを閉じると、開く前の画像へフォーカスが戻る
- 画像幅と配置はUndo・Redo、保存HTML、開き直し後にも保持される
- 添付ファイルの名前、サイズ、MIME 情報が表示される
- エディタ上の添付ファイルをダウンロードできる
- 添付ブロックを削除すると未使用の添付データも削除され、Undoで復元できる
- `Ctrl+S` で `.html` ファイルを保存できる
- 保存HTMLに文書データが埋め込まれる
- 保存HTMLに添付ファイルデータが埋め込まれる
- 保存HTMLをブラウザで開いて閲覧できる
- 保存HTMLでも添付画像が表示される
- 保存HTMLから添付ファイルをダウンロードできる
- 添付ファイルのハッシュ検証ができる
- フォントファイルをサブセット化せず、ファイルまるごと埋め込める
- 埋め込んだフォントが編集中もフォント選択に現れ、実際の書体で表示される
- 保存HTMLの添付データが、元のフォントファイルとサイズもハッシュも一致する
- 保存HTMLを開き直すと、埋め込みフォントが再登録されて選べる状態に戻る
- 保存のたびに、本文で使っていない埋め込みフォントは削除される
- 「Attach Files」メニューの一覧で、埋め込みフォントの行の削除ボタンから消せる(v176)。そのフォントを使っていた文字は
  書体の指定も外して標準の書体へ戻る(保存HTMLにも残らない)。`Ctrl+Z` でフォントごと戻る
- 使っていないフォントの添付データも保存HTMLに残らない
- 削除されたフォントはフォント選択からも消える
- 本文で使っているフォントは保存後も残る
- 保存時に削除されたフォントは Undo で戻せる
- 保存HTMLにインラインコード用の `code.inline-code` 要素が含まれる
- 保存HTMLを開き直してもインラインコードの内容と見た目が保持される
- 散布図・折れ線に近似曲線を引ける(v177)。`trendline="linear"`(`True`)・`"poly2"`(二次)・`"log"`(対数)・`"exp"`(指数)。
  式・R² は `trendline_eq=True`・`trendline_r2=True` で枠の左上に出る。系列の色の破線で、X の端から端まで。自動の Y の範囲は曲線も含む。
  分類の軸の X は 1, 2, 3…。棒・対数の X ≤ 0・指数の Y ≤ 0・知らない種類は見える形のエラー。設定欄は種類の選択と式・R² のチェック
  (`chartTrendSuite`: `trendLinearEquationAndR2` `trendCurveEquations` `trendIncludedInAutoRange`
  `trendCategoryAxisUsesOneBasedX` `trendInvalidUsesShowErrors` `trendSvgSurvivesSanitize` `trendPaneWritesCode` ほか)

## Mermaid の図(v194。形式 0.8.5)

ユーザー「図は svg で」。設計は HANDOVER §4.27。テストは `mermaidSuite`。

| 確認すること | テスト項目 |
|---|---|
| `/mermaid` で入れると見本の流れ図が SVG で描かれ、コードが開いてそこにフォーカス。foreignObject なし、id は `pagelith-mermaid-` | `mermaidInsertedFromSlash` `mermaidRendersPureSvg` |
| `/図` でも入る | `mermaidInsertedFromJapaneseSlash` |
| 図の無い文書では Mermaid 本体を読み込まない(図を入れたとき・図のある文書を開いたときだけ) | `mermaidNotLoadedWithoutDiagram` `mermaidNotLoadedForDocumentWithoutDiagram` `mermaidLoadedOnDemand` |
| コードを書き換えると描き直す | `mermaidRerendersOnEdit` |
| 文法の誤りは図の下に赤で出る。コードは開いたまま、前の図は薄く残る。body に何も漏れない | `mermaidShowsSyntaxError` `mermaidErrorKeepsLastGoodSvg` `mermaidErrorLeaksNothing` |
| 保存は形式 0.8.5。保存HTMLに SVG と畳んだコード、Mermaid の script は無い。開き直してもコードと図が残る | `mermaidSavedAsFormat085` `mermaidSavedHtmlHasSvgAndCode` `mermaidSurvivesReopen` |
| 保存HTMLを Mermaid なしで開いても図が見え、印刷に出る(コードは刷らない) | `mermaidSavedHtmlShowsSvgWithoutMermaid` `mermaidPrints` |
| 細工した SVG(script・foreignObject・on〜・外を指す href/url・@import・図の外を選ぶ CSS・アプリと同じ id)は、開くとき・画面・保存で無害になる | `mermaidHostileSvgSanitizedOnOpen` `mermaidHostileSvgInertInEditor` `mermaidHostileSvgSanitizedOnSave` `mermaidHostileSavedHtmlInert` |
| (2026-10)同梱の Mermaid 自体が、文書のコードから仕込める攻撃を無害にする: 書体の指定(fontFamily・altFontFamily)・themeCSS・classDef・style からの CSS の入り込み(図の外へ効く規則・兄弟セレクタ)、設定のプロトタイプ汚染、securityLevel を緩める指定。無害な指定は効く(対照)。無害化を通した後も外へ効かない。判定の自己点検つき。Mermaid を上げたとき・設定を緩めたときに赤になる | `mermaidLibAttackProbeRan` `mermaidAttackDetectorWorks` `mermaidLibAppliesBenignDirective` `mermaidLibDropsFontFamilyInjection` `mermaidLibBlocksCssEscapes` `mermaidLibNoPrototypePollution` `mermaidLibStaysStrict` `mermaidAttackSvgSanitizedClean` |
| ロックしたページの図はコードを編集できず、描いても「中身が変わった」と戻されない | `mermaidLockedPageNotEditable` `mermaidRenderDoesNotTripLock` |
| 複製すると図がすぐ出る(控えを使う)。コピーの text/plain はコード | `mermaidDuplicateShowsDiagramAtOnce` `mermaidCopiesSourceAsPlainText` |
| (v196)無害化で絵が欠けない: ジャーニーの区切りの名前が見える・アーキテクチャ図のアイコン(入れ子の svg)・根の id を含む id(特性要因図の矢印)・サンキー図の流れの塗り・ユースケース図の max-width | `mermaidKindsRenderWithoutErrors` `mermaidJourneySectionLabelVisible` `mermaidArchitectureKeepsIcons` `mermaidKeepsIdsWithRootInside` `mermaidSankeyLinksPainted` `mermaidKeepsMaxWidthBesideCssVariables` |
| (v196)入れ子の svg も on〜 を捨てる。根の style は max-width の数だけ。根の id を含まない id は捨てる | `mermaidNestedSvgSanitized` |
| 全種類(35種)の描画は機能見本の作り直し(`node sample/build-sample.mjs`。日本語版・英語版の両方)で図ごとに ok/誤りを出して確かめる | (見本スクリプトの出力) |

- 既知の制限: 文法の誤りのまま保存すると、保存HTMLには前に描けた図が載る(コードは誤りのまま)。古い版の Pagelith で 0.8.5 の
  ファイルを開くと、図のコードが段落の文字として見える(種類と SVG は残るので、新しい版で開き直せば図に戻る。古い版で編集して
  保存すると SVG は古いまま)。描くのはブラウザの中なので、文字の幅は開いた環境のフォントで決まる
- 既知の制限(v196): イベントモデリング(eventmodeling)は箱の文字を foreignObject(HTML)でしか描かないため、無害化で文字が消えて空の箱になる
  (データを書くと HTML の `<br>` が入り、SVG として読めず「図を描けませんでした」になる)。zenuml は同梱していない。サンキー図の名前は
  英数字だけ(Mermaid 12.1.0 の文法。日本語は引用符で囲んでも書けない)。ジャーニーの区切りの名前は、Mermaid の HTML の文字ではなく控えの SVG の文字で出る

## 表のフィルハンドル(オートフィル)

- アクティブセル(または範囲選択)の右下に、Excel と同じ小さな四角のハンドルが出る
  (`.block` 直下の絶対配置で、本文の文字数には影響しない)
- ハンドルを上下左右へドラッグすると、その方向のセルへ内容を展開する
  - ドラッグ中は適用先の範囲が破線でプレビューされる
  - フィル後はソース+適用先が選択され、ハンドルはその右下へ移る
- フィルの規則(優先順、Excel に合わせる):
  - 数式セルは相対参照を移動量ぶんシフト(`=A1+B1` を下へ → `=A2+B2`。`A1:B1` の範囲参照も同じ)。
    表の左上からはみ出す参照は `#REF` になる
  - レーン(縦フィルなら1列・横なら1行)が全て数値で2セル以上の等差 → 数列を継続(1,3 → 5,7)
  - 1セルの数値は値コピー(Excel の既定)
  - 「項目1」のような末尾数値は数値部分をインクリメント(0埋めは桁を保つ)
  - その他のテキストは値コピー(複数ソースは繰り返しパターン)
- セルの色(cell.color / cell.background)もソースからフィル先へ写る
- フィル1回 = Undo 1手。フィル後は数式の再計算と依存グラフの再描画が既存経路で走る
- ハンドル以外からのセル間ドラッグは、これまでどおり範囲選択(フィルと競合しない)
- 結合セルは安全側: ソースに結合が絡むとハンドルを出さず、適用先に結合が絡むフィルは何も起きない
- 対応するテスト: `tableFillHandleAppearsOnActiveCell` `tableAbsoluteRefFill`
  `tableFillFormulaShiftsRangeRefs` `tableFillContinuesArithmeticSeries`
  `tableFillTextSuffixIncrements` `tableFillCopiesPlainText` `tableFillUndoIsSingleStep`
  `tableFillCopiesSingleValueAcross` `tableFillCopiesCellColors`
  `tableFillDoesNotHijackCellDragSelection` `tableFillHandleHiddenOnMergedSelection`
  `tableFillSkipsMergedTarget` `tableFillLeftCopiesValue`

## グラフ設定GUI(右ペイン)

- **グラフを選ぶと、画面右に設定ペインが(算出値で)表示される**(v157。グラフ編集GUI 段1。出典はユーザー原文、細部はユーザー委任下の PdM 判断)
  - グラフの絵をクリックすると開き、系列と設定が見える。ブロックは選ばれ、**コード欄にはキャレットもフォーカスも入らない**
  - 絵は Tab で届き、Enter でも開く。コード欄へのフォーカス・ハンドルでの選択・矩形選択でグラフ1つだけ、でも開く
  - ペインの中を操作している間は開いたまま(入力はコードへ書き戻る)
  - 本文の別の場所のクリック(フォーカスの移らない余白も)・Esc・ページの切り替え・グラフの削除・Undo/Redo でグラフが消えた・
    ファイルを開き直した、で閉じる。別ページから戻っても勝手には開かない
  - 狭い画面では、ページ目次のオーバーレイとペインを同時に開かない(後から開いた方が勝つ)
  - (`chartCanvasClickOpensPane` `chartCanvasClickKeepsCaretOutOfCode` `chartPaneStaysOpenWhileEditingIt` `chartPaneClosesOnOutsideClick`
    `chartPaneClosesOnEscape` `chartCanvasEnterOpensPane` `chartPaneClosesOnNonFocusClick` `chartPaneShowsWhileEditingChart`
    `chartGripSelectionOpensPane` `chartMarqueeSelectionOpensPane` `chartPaneClosesOnPageSwitch` `chartPaneClosesOnDelete`
    `chartPaneClosesWhenHistoryRemovesChart` `chartPaneClosesWhenUndoRemovesChart` `chartPaneClosesOnReopen`
    `chartPaneAndPageTreeNeverBothOpenOnNarrow` `pageTreeOverlayClosesChartPaneByItself`)
- **データの表を選べる**(v158。グラフ編集GUI 段2): 「直上の表(自動)」+ページの表の一覧(表 n・直前の見出し・先頭行で見分ける)
  - 表を選ぶとコードに `table(id="…")`(表そのものを指す)が書かれ、別の表を選ぶとその行が書き換わる。自動に戻すと行が消える
  - GUI で選んだ表は、上に表を足しても同じ表を読む。手書きの `table(2)` は従来どおり位置で読む
  - 表を削除すると「データの表が見つかりません」と出て、ペインでは「見つからない表」を選んだ状態で見える(選び直せる)。Undo で戻る
  - 存在しない n(手書きの table(n))を指しているときは「見つからない表 (n)」を選んだ状態で見える
  - GUI では編集できない設定(xlim・知らないコマンド・知らないオプションなど)があると「GUI では編集できない設定がコードに N 行あります」と出る。
    コメントは数えない
- **広い画面では本文の右にペインの幅を空け、グラフとペインが重ならない**(v158。両方が収まる幅のときだけ)
  - 開いた瞬間に本文が縮んでも、クリックしたグラフは画面上の同じ位置に残る。グラフの絵は縮んだ列の幅で描かれる
  - 閉じるクリックで本文が広がっても、クリックした段落にキャレットが入る。押した瞬間には本文を動かさない(チェックボックスのクリックが届く)
  - 列幅を決めた表が縮んだ列からはみ出すなら空けない。両方が収まらない幅では従来どおり重ねる
- **貼り付けるブロックの id は、文書に無ければそのまま・あれば振り直す**(v158。移動では同一性を保ち、複製では新しくする)
  - 表とグラフを一緒にコピーして貼ると、貼った側のグラフは貼った側の表を読む
  - 表だけを切り取って同じページに貼ると id はそのままで、グラフは読み続ける。同じ切り取りを2回貼ると2回目は別の id
  - グラフだけを別ページへ貼ると「データの表が見つかりません」。外から来た安全でない id は振り直す
  - (`chartPaneReservesSpaceOnWideScreen` `chartPaneKeepsClickedChartInPlace` `chartSvgFitsReservedColumn`
    `chartPaneTableOptionsAreDistinguishable` `chartPaneTablePickWritesLine` `chartPaneTableAutoRemovesLine`
    `chartPaneNotesUneditableLines` `chartTablePickedByIdSurvivesInsertAbove` `handwrittenTablePositionStillReadsByPosition`
    `chartTableDeletedShowsNotFound` `chartPaneShowsMissingTable` `chartPaneCountsUneditableLinesButNotComments`
    `chartPaneCloseKeepsLayoutUntilRelease` `chartPaneCloseClickLandsInClickedBlock` `chartAndTableCopiedTogetherReadPastedTable`
    `cutTablePastedKeepsIdAndChartReadsIt` `sameCutPastedTwiceGetsNewIdSecondTime` `chartPastedToOtherPageShowsTableNotFound`
    `chartPaneSkipsReserveWhenSizedTableWouldOverflow` `pastedBlockIdIsKeptOnlyWhenSafe` `chartPaneOverlaysWhenBothDoNotFit`)
- **系列の範囲を表からドラッグで選べる**(v160。グラフ編集GUI 段3): X・Y の欄の横の「表から選ぶ」(▦)
  - 読んでいる表に枠が付き、いまの範囲が強調される。ドラッグ中は欄が live で変わり、離すとコードの行が書き換わる。その間ペインは閉じない
  - Undo 1手で戻る。Esc で取り消すとコードは変わらず、欄も元に戻る。Enter でも決まる。クリックは1セル、Shift+クリックでいまの範囲から伸ばす
  - 見出し: ヘッダー行を宣言した表では、X も Y も見出しを含めて選ぶとどちらも2行目から、ラベルは Y の見出し
  - 宣言していない表では、Y の1行目が文字ならそれをラベルにして2行目から。X が見出しの行から始まっていれば X もそろう。X 側は
    文字かどうかで推測しない(分類の軸の「1月」)。手で付けたラベルは上書きしない
  - 読んでいない表は薄くなり、押しても選ばない(「このグラフが読んでいる表(表 n)の上で選んでください」)。表の外を押すと取り消して
    ペインが閉じる。読む表が無いグラフでは押せない
  - 長い表で下端の近くに止めると、自動でスクロールしながら範囲が伸びる
  - 選んでいる途中でページを切り替えても、表の印はすべて消え、表のセルは普通に編集できる
  - (`chartRangePickDragWritesFieldAndCode` `chartRangePickKeepsPaneOpen` `chartRangePickUndoesInOneStep` `chartRangePickEscapeCancels`
    `chartRangePickHeaderRowBecomesLabel` `chartRangePickDeclaredHeaderDropsBothAndLabels` `chartRangePickClickShiftClickAndEnter`
    `chartRangePickIgnoresOtherTables` `chartRangePickOutsideClickCancelsAndCloses` `chartRangePickDisabledWithoutTable`
    `chartRangePickEdgeAutoScroll` `chartRangePickEndsCleanlyAndCellsStayEditable` `chartRangePickNumericFirstRowIsNotHeader`
    `chartRangePickOrderDoesNotMatter` `chartRangePickAlignsWithManualLabel`)
  - ラベルを手で付けていても、Y→X の順で X は見出しの次の行からにそろう(根拠は見出しの判定。v162)
  - 見出しの判定は表の数の判定と同じ: 1行目が「1,000」なら見出しにしない(v161)
  - 選ぶ順で結果が変わらない: 宣言のない表で X→Y でも Y→X でも、X と Y はどちらも見出しの次の行から(v161)
- **グラフのコードは既定で畳む**(v161。グラフ編集GUI 段4): コードの上の帯に「コードを表示/コードを隠す」とコードの行数
  - 表示→隠すで開閉する。開いたコードにフォーカスするとペインが開く(従来どおり)。隠すとフォーカスは帯のボタンへ
  - 畳んだまま GUI で編集するとコードが変わり、Undo が効く(Undo でコードは開かない)
  - エラーや GUI では編集できない行があると、畳んでいても帯に「エラー N 件」「GUI では編集できない行 N」が出る
  - コード欄そのものにフォーカスが入ると開く。開閉は文書に保存しない。保存HTMLのコードは閉じた <details>
  - 開いて Undo しても開閉は戻らない。複製したグラフは畳んだ状態。開き直すと畳んだ状態
  - 矢印キーで畳んだグラフへ入ると、コードではなくグラフを選ぶ(打っても隠れたコードに文字が入らない)。絵の上の矢印キーで次へ移れる
  - 畳んだコードの中の語を検索すると、そのグラフのコードが開いて一致が見える
  - 新しく入れたグラフは畳んだまま始まり、ペインの最初の欄にフォーカスが入る
  - (`chartCodeCollapsedByDefault` `chartCodeShowHideToggles` `chartCollapsedCodeEditsThroughGuiAndUndoes`
    `chartCollapsedCodeShowsErrorsAndForeignLines` `chartCodeOpensWhenFocusedByKeyboard` `chartSourceStateIsNotSavedAndExportCollapses`
    `chartSourceOpenStateIsNotUndone` `chartPastedCopyStartsCollapsed` `chartArrowKeysSelectCollapsedChartWithoutTyping`
    `chartSearchInCollapsedCodeOpensIt` `newChartStartsCollapsedWithFocusInPane` `chartSourceCollapsesAfterReopen`
    `exportedChartSourceKeepsCodeStyle`)
  - 保存HTMLでコードを開くと、枠・背景が付き、長い行は横スクロールになる(v162)
- **分類の軸・系列の色・凡例・目盛線**(v163。グラフ編集GUI 段5a)
  - 縦棒・折れ線で X が文字(1月・2月…)なら分類の軸になり、目盛に文字が出る。縦棒が2つなら枠の中で横に並ぶ
  - 散布図の X が文字なら「散布図の X は数で指定してください」のエラーが見える(以前は黙って何も描かなかった)
  - Y の途中が空欄でも、後ろの点はずれない(その点だけ抜け、折れ線はそこで切れる)。分類は2系列で並びが違っても和集合の順
  - X が「1,000」のような数だけなら数の軸のまま。長い分類名は「…」で縮める
  - color="C3"・"tab:red"・"#rrggbb" で系列の色が変わる。CSS の名前(red)などはエラーにして既定の色。色を指定しない系列は自分の
    既定の色のまま。ペインの色の見本(C0〜C9 を書く)・自由入力の欄で書き換わり、空にすると自動
  - エディタが描いたグラフの SVG は、保存HTMLの無害化を通しても変わらない(許可リストと描画の語彙が一致)
  - 凡例: 既定は系列が2つ以上でラベルがあれば右に。legend(False) で出さない。legend(loc="bottom") などで位置。名前の無い系列は「系列 n」。
    ペインの「凡例」で書き換わる(自動を選ぶと行が消える)
  - 目盛線: 既定は横だけ。grid("x")・grid("both")・grid(False)。小文字の grid(false) も読む。ペインの「目盛線」で書き換わる
  - grid と legend は温存行として数えない。保存HTMLを直接開いても、開き直しても、分類の目盛・色・凡例が同じに描かれる
  - (`chartCategoryAxisBarTicks` `chartCategoryAxisLineTicks` `chartScatterTextXShowsError` `chartSeriesColorApplied`
    `chartLegendDefaultPlacementAndHide` `chartLegendTopShowsSeriesName` `chartGridFourKinds` `chartGridAndLegendAreNotForeign`
    `chartPaneGridSelectWritesLine` `chartPaneLegendSelectWritesLine` `chartPaneColorWritesLine` `chartStyleSurvivesSaveAndExport`
    `chartColorGrammarAndDefaults` `chartBlankYDoesNotShiftPoints` `chartCategoryUnionOrder` `chartCommaNumbersStayNumericAxis`
    `chartLongCategoryNamesAreShortened` `chartSvgSanitizeIsIdentity` `chartNumericBarsSitAtXValues` `chartYAxisHasHeadroom`
    `chartLegendLongNameIsShortened`)
  - 数の X の縦棒は X の値の位置に立つ(Y の途中が空欄でも後ろの棒は自分の目盛りの位置。端の棒ははみ出さない)(v164)
  - 自動の Y 軸は、最大値がちょうど目盛りに乗るとき1目盛り上まで取る(ylim を書けばそれに従う)。凡例の長い名前は「…」で縮める(v164)
- [ ] 軸の最小・最大とデータラベル(v165。グラフ編集GUI 段5b)
  - xlim(下, 上)・ylim(下, 上)。片側だけ(ylim(bottom=0)・ylim(top=50)・ylim(None, 100)・ylim(0, ))は反対側が自動(余白も付く)
  - ylim(5) は下限 5(ylim(bottom=5) と同じに描く)。xlim(2) は左端 2(v166。matplotlib と同じ)
  - 範囲をデータより狭くしても(ylim(50, 100))、棒・線・点は枠の中だけ。目盛りは範囲の中だけ
  - 読めない形・下≥上・分類の軸の xlim は見える形のエラー。読めない側だけ自動(ylim(a, 3) の上は 3)。分類の軸では X の欄が無効で理由が出る
  - ペインの範囲の欄: 片側だけなら ylim(bottom=0) の形で書く。読めない ylim の行は温存行(欄は空)。欄に打つと、その行を置き換える
  - 範囲の欄に「-」→「-5」、「0.」→「0.5」と1文字ずつ打っても、ylim の行は1つでエラーなし(打ちかけの間は欄に印だけ)(v166)
  - 同じ名前の行が2つあれば、ペインは後の行を映して書き換える(描画と同じ。題名も)(v166)
  - values=True: 縦棒は上(負は下)、折れ線は点の上。文字は表の表示(1,200)。ペインの「値を表示」で書き換わる。重なりは間引かない
  - 上端の値のラベルは枠からはみ出さない: 縦棒は棒の中に白い文字、折れ線は点の下
  - グラフを選んだまま、パネルの欄で Backspace / Delete / ↑ / Enter / Tab を押してもグラフは消えない・動かない(v165 で直した不具合)
  - 保存HTMLを直接開いても同じに描かれる(ラベルの大きさ・色はクラス .chart-value / .chart-value-inside。属性の font-size は無い)(v166)
  - (`chartYlimBothSidesClips` `chartYlimOneSideAuto` `chartXlimClipsPoints` `chartBadLimitsShowErrors` `chartCategoryXlimShowsError`
    `chartBarValueLabelsAboveAndBelow` `chartLineValueLabelsAbovePoints` `chartPaneXlimHiddenOnCategoryAxis`
    `chartPaneLimitFieldsWriteLines` `chartPaneFieldKeysKeepChart` `chartPaneValuesCheckboxWritesOption`
    `chartYlimNamedOneSide` `chartNarrowYlimKeepsBarsInFrame` `chartValueLabelsStayInFrame` `chartPaneUnreadableLimitStaysForeign`
    `chartTicksStayInsideOddLimits` `chartPaneLimitPartialTypingOneLine` `chartPaneLimitWritesLastSameNameLine` `chartPaneLimitReplacesUnreadableLine`
    `chartSingleArgLimitIsLowerBound`
    `chartAxisSvgSanitizeIsIdentity` `chartAxisSurvivesExport`)
- [ ] 横棒 barh(v167。グラフ編集GUI 段5c)
  - 分類は縦の軸に表の順で上から。数の位置は値の位置を中心に(下から上へ)。複数系列は縦に並ぶ(先の系列が上)。負の値は 0 から左へ
  - xlim は値の軸(横)、ylim は位置の軸(縦)。分類の軸で ylim はエラー。範囲の外は枠で切る
  - データラベルは棒の右(負は左)。はみ出すときは棒の中に白い文字
  - 目盛線の既定は縦の線(値の目盛りの位置)。grid("y") で横の線
  - ほかの種類と混ぜたら見える形のエラー(最初の系列の向きに揃える)。長い分類の名前は左を空けて出す。左の凡例と重ならない
  - invert_yaxis() で縦の向きが逆(横棒の分類は下から・縦棒は値が下へ増えラベルも下)。引数つきはエラー。温存行に数えない
  - 横棒でも範囲選択: 値(2番目)を見出しごと選ぶとラベルになり、位置(1番目)の始まりがそろう
  - ペイン: 種類に barh。範囲の欄は「X(値)」「Y(位置)」、分類の軸では Y の欄が無効。目盛線は「縦(既定)」。系列の追加は横棒
  - 自動の値の軸の上端は目盛りの値(最大値 210・間隔 50 なら 250。いちばん高い棒は枠の上端に付かず、ラベルは棒の外)(v167 で直した不具合)
  - 保存HTMLを直接開いても同じに描かれる(描いた SVG と同じ)
  - (`chartBarhCategoriesTopDown` `chartBarhNumericPositions` `chartBarhMultiSeriesStacksVertically` `chartBarhNegativeGoesLeft`
    `chartBarhValueLabels` `chartBarhLimitsMeaning` `chartBarhCategoryYlimError` `chartBarhMixShowsError` `chartBarhGridDefault`
    `chartBarhLongCategoryNamesFit` `chartPaneBarhLimitsAndKind` `chartPaneBarhWritesCode` `chartPaneBarhKindSwitch`
    `chartBarhLeftLegendDoesNotOverlap` `chartBarhInvertYaxis` `chartInvertYaxisOnColumns` `chartPaneInvertYaxisIsNotForeign`
    `chartRangePickBarhHeaderBecomesLabel` `chartAutoAxisEndsOnTick` `chartBarhSvgSanitizeIsIdentity` `chartBarhSurvivesExport`)
- [ ] 円グラフ pie(v168。グラフ編集GUI 段5d)
  - pie(分類, 値)。pie(値, labels=分類)(matplotlib の形)も同じに描く。12時から時計回り、扇形は分類ごとの既定の配色
  - values=True は値、autopct=True は整数の %、autopct="%1.1f%%" は小数1桁。両方なら「1,200(22%)」
  - 負の値はエラー(その扇形は描かない)。0 は扇形なし(凡例には出る)。全部 0 はエラー。1つだけなら円全体
  - ほかの種類と混ぜたらエラー。円は1系列だけ。color= はエラー。凡例は既定で分類の名前、legend(False) で消える
  - xlim・ylim・grid・xlabel・ylabel・invert_yaxis は書いてあっても使わない(エラーにも温存行にもしない)
  - ペイン: 種類に pie。円のときは軸まわりの欄・色・ラベル・系列の追加が隠れ、「割合を表示」が出る。種類を切り替えるとペインが追随する
  - 無害化: 円の SVG に対して恒等。path の d に語彙の外の文字があれば path ごと落ちる。保存HTMLを直接開いても同じに描かれる
  - 向きは最初の系列の行で決まる(書きかけの barh() でも)。向きの違う系列の分類は軸に入らない
  - 半分を越える扇は中点で2本の弧(large-arc は常に 0)。ほぼ 100% の扇([1, 1000000])も消えずに描かれる(v169)
  - 無害化: d は path にだけ許す(rect・line などに付けた d は落ちる)(v169)
  - startangle=0 は3時から、counterclock=True は反時計回り。同じ名前の分類は合計しない
  - 円に残った軸まわりの設定は、帯に「円では効かない行 N」。labels= の行はペインで温存行。種類の選択肢は重複なし・日本語
  - (`chartPieSlicesStartAtTopClockwise` `chartPieMatplotlibFormSame` `chartPieLabelsValuesAndPercent` `chartPieAutopctFormat`
    `chartPieNegativeAndZero` `chartPieMixShowsError` `chartPieOneSeriesOnly` `chartPieColorIsError` `chartPieIgnoresAxisSettings`
    `chartPieLegend` `chartPieFullCircle` `chartOrientationFromFirstSeriesLine` `chartDroppedSeriesAddNoCategories`
    `chartPanePieHidesAxisFields` `chartPanePieWritesCode` `chartPieSvgSanitizeIsIdentity` `chartSanitizeDropsBadPathData` `chartPieSurvivesExport`
    `chartPieLargeArcFlag` `chartPieNearlyFullSliceIsDrawn` `chartSanitizeDropsDOutsidePath` `chartPieStartAngleAndDirection` `chartPieDuplicateNamesNotMerged` `chartPanePieLabelsFormIsForeign` `chartPaneKindChoicesAreUnique`)
- [ ] グラフ編集の区切りの片付け(v170)
  - 見出しのある表の下にグラフを作ると、見本は表から(範囲はデータの行だけ・A 列が文字なら縦棒・ラベルと軸の名前は見出し)でエラーが無い
  - 見出しを宣言した表・宣言の無い見出しの表・すべて数の表のどれでも、見本はデータの行だけでエラーが無い
  - 「系列を追加」は X は前の系列と同じ、値はまだ使われていない最初の列(無ければ最後の列)、ラベルはその列の見出し
  - ペインの言葉は日本語(グラフの設定・＋ 系列を追加・題名・X 軸の名前・Y 軸の名前・系列を削除)
  - 円全体(描く扇が1つ)は中心を通らない(半径の線が出ない)
  - (`chartSampleFromHeaderTable` `chartAddSeriesFromTable` `chartPaneTextsAreJapanese`。既存の chartPaneSuite は表から作る見本に合わせて書き換えた)
- [ ] アプリ名 Monolio(v222。旧名 Pagelith は v171〜v221)
  - 画面の題名・PWA の manifest(name / short_name / description)・デスクトップ版の productName とウィンドウの題名・確認ダイアログの題名・package.json の name・Cargo のパッケージ名と実行ファイルの名前・開けなかったときの知らせが Monolio
  - 保存ファイルの形式名(SingleHtmlTechnicalDocument)・Tauri の identifier(com.doceditor.desktop)・SW のキャッシュ名の接頭辞(doc-editor-pwa-)・Mermaid の図の id の接頭辞(pagelith-mermaid-)・localStorage のキー(pagelith-…)は変わらない
  - (`appNameIsMonolio` `appRenameKeepsInternalIds`)
- **既知の制限**: 列幅を決めた表が本文の列よりはみ出すときは、グラフのペインが重なる(本文の右を空けない。表を横スクロールの
  入れ物に入れる形は作っていない。列幅・フィルのつまみの位置合わせを壊すため。v158)
- GUI は「グラフ生成コードを書き換えるボタン」で、コード(block.text)が唯一の真実
  - GUI 操作は必ず該当するコード行の書き換え・挿入・削除として現れ、
    既存の parseChartSpec → buildChart → renderChartSvg の経路で描き直される
  - コード欄はこれまでどおり残り、手で編集できる
- ペインは #blocks の外にあり、グラフ本文の textContent を汚さない
  (.block-content に装飾要素を入れると壊れる罠のガード)
- 系列の一覧(種類・Xレンジ・Yレンジ・label・hist の bins)と追加・削除、
  全体設定(title / xlabel / ylabel)を操作できる
  - 種類が hist のときは Y の代わりに bins を編集する
  - 空にした title / xlabel / ylabel はその行ごと消える
- コードを手で編集すると GUI に反映される。パースできない行があっても GUI は壊れず、
  解釈できた範囲だけを表示する
- コメント行・未知のコマンド行・未知のオプションは GUI 操作後も原文のまま温存される
- GUI のタイプ入力は本文の入力と同じ規則で履歴にまとまり、Undo で1手ずつ戻る
- 保存HTMLにペインの痕跡(chart-pane)が混入しない
- モバイル幅では下側のシートになり、画面からはみ出さず横スクロールも生まない
- 対応するテスト: `chartPaneShowsWhileEditingChart` `chartPaneStaysOutsideDocument`
  `chartPaneReflectsCode` `chartPaneTitleEditsCodeOnly` `chartPaneSeriesRangeEditsCode`
  `chartPaneKindSwitchRewritesLine` `chartPaneAddSeriesInsertsLine`
  `chartPaneRemoveSeriesDeletesLine` `chartPanePreservesHandwrittenLines`
  `chartPaneEditsUndoInOneStep` `exportedHtmlHasNoChartPane` `chartPaneFitsMobileViewport`

## グラフの編集の流れ(v343)

- 表の無い所に /グラフ: エラーではなく「グラフは表の値から描きます…」と「見本の表を作る」。帯は「表がありません」。押すとグラフの上に表ができてグラフが描ける。Ctrl+Z 1回で戻る(chartEditFlowSuite)
- 設定のペイン: × で閉じる / つまみのメニューの「グラフの設定を開く」で開く・「コードを表示」でコードが開く
- 系列の色: 系列の行には色の四角が1つ(自動なら斜めの線)。押すと一覧(10色・ほかの色・自動に戻す)。色を押すと color= が書かれ、ペインは開いたまま。Esc で一覧だけ閉じる
- データの表の欄はペインの幅いっぱい。長い名前は乗せると全部読める
- 分類の軸(月など)のグラフでは、X の最小・最大の欄が出ない(横棒では Y)
- 値の範囲を表から選び直すと、ラベルが新しい列の見出しになる。自分で打ったラベルは変わらない
- 1280px・800px の両方で、ペインの中が切れない(色の一覧も画面に収まる)

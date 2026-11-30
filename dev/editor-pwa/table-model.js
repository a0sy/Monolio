// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// 表の形(Issue #207)。画面(td)には触らない。形の理由は HANDOVER §4.51。
// forgetTableCalc は道具の方が後で作られるので、呼ぶときに探す関数で渡す。
window.TableModel = (() => {
  "use strict";
  function create({ forgetTableCalc }) {
    const fmt = window.SingleHtmlFormat;

    const TABLE_MIN_SIZE = 1;

    function emptyTableCell() {
      return { text: "", colSpan: 1, rowSpan: 1 };
    }

    function emptyTable(rowCount = 3, columnCount = 3) {
      return Array.from({ length: rowCount }, () => Array.from({ length: columnCount }, emptyTableCell));
    }

    // 「rows は常に格子と同じ形（1マス1要素）」を約束にすると、行列の挿入削除が素直に書ける。
    function normalizeTableCell(cell) {
      if (cell && typeof cell === "object") {
        const next = {
          text: String(cell.text ?? ""),
          colSpan: Math.max(1, Math.floor(Number(cell.colSpan) || 1)),
          rowSpan: Math.max(1, Math.floor(Number(cell.rowSpan) || 1)),
        };
        // セルの色。文字列だけ受け付ける（描画は CSSOM を通すので無効な値は効かない）。
        if (typeof cell.color === "string" && cell.color) next.color = cell.color;
        if (typeof cell.background === "string" && cell.background) next.background = cell.background;
        const align = fmt.tableCellAlign(cell);
        if (align) next.align = align;
        const numberFormat = fmt.normalizeNumberFormat(cell.numberFormat);
        if (numberFormat) next.numberFormat = numberFormat;
        if (typeof cell.link === "string" && cell.link) next.link = cell.link;
        if (cell.covered) next.covered = true;
        return next;
      }
      return { text: String(cell ?? ""), colSpan: 1, rowSpan: 1 };
    }

    // セルの書式の鍵の並び。結合のミラー・解除・フィル・書式のクリアはこの並びをまとめて写すので、書式を足したらここに足すだけで全部に効く(P25)。
    const TABLE_CELL_STYLE_KEYS = ["color", "background", "align", "numberFormat"];
    function copyTableCellStyle(from, to) {
      TABLE_CELL_STYLE_KEYS.forEach((key) => {
        const value = from?.[key];
        if (value) to[key] = typeof value === "object" ? { ...value } : value;
        else delete to[key];
      });
      return to;
    }

    // ---- 表の形を整える(tableRows) ----
    // 壊れた結合が残ると描画が崩れるため、読むたびに直す。
    // 整えるのはその場で行い、block.rows・行の配列・セルのオブジェクトは作り直さない(Issue #198)。作り直すと、(1) 手元に持った rows・セルが途中の tableRows() で古くなり、書き込みが黙って消える、(2) 1打鍵ごとに行×列のオブジェクトができる、(3) 表の計算の通しの覚え(tableCalc)が途中の読み出しのたびに無効になる。
    // 直したあとのセルは normalizeTableCell() と同じ中身・同じ鍵の並び(保存の文字・履歴の控えが前と変わらない)。

    const TABLE_CELL_KEY_ORDER = ["text", "colSpan", "rowSpan", "color", "background", "align", "numberFormat", "link", "covered"];
    const TABLE_NUMBER_FORMAT_KEY_ORDER = ["comma", "percent", "decimals"];

    function isPlainTableCellObject(cell) {
      return Boolean(cell) && typeof cell === "object" && !Array.isArray(cell);
    }

    function tableNumberFormatIsNormal(value) {
      if (!isPlainTableCellObject(value)) return false;
      let next = 0;
      let count = 0;
      for (const key in value) {
        const at = TABLE_NUMBER_FORMAT_KEY_ORDER.indexOf(key);
        if (at < next) return false;
        next = at + 1;
        count += 1;
        if (key === "decimals") {
          if (!Number.isInteger(value.decimals) || value.decimals < 0 || value.decimals > 10) return false;
        } else if (value[key] !== true) return false;
      }
      return count > 0;
    }

    function tableCellIsNormal(cell) {
      if (typeof cell.text !== "string" || !Number.isInteger(cell.colSpan) || cell.colSpan < 1
        || !Number.isInteger(cell.rowSpan) || cell.rowSpan < 1) return false;
      let next = 0;
      for (const key in cell) {
        const at = TABLE_CELL_KEY_ORDER.indexOf(key);
        if (at < next) return false;
        next = at + 1;
        const value = cell[key];
        if (key === "color" || key === "background" || key === "link") {
          if (typeof value !== "string" || !value) return false;
        } else if (key === "align") {
          if (!value || fmt.tableCellAlign(cell) !== value) return false;
        } else if (key === "numberFormat") {
          if (!tableNumberFormatIsNormal(value)) return false;
        } else if (key === "covered") {
          if (value !== true) return false;
        }
      }
      return true;
    }

    // 手元に持たれたセルが古くならないよう、オブジェクトはそのままに中身と鍵の並びを next にする。
    function replaceTableCellContents(cell, next) {
      Object.keys(cell).forEach((key) => {
        delete cell[key];
      });
      return Object.assign(cell, next);
    }

    function sameTableStyleValue(a, b) {
      if (!b || typeof b !== "object") return a === b;
      if (!a || typeof a !== "object" || a === b) return false;
      const keys = Object.keys(b);
      const other = Object.keys(a);
      return keys.length === other.length && keys.every((key, index) => other[index] === key && a[key] === b[key]);
    }

    const TABLE_MIRROR_HEAD_KEYS = ["text", "colSpan", "rowSpan", "covered"];
    function tableMirrorIsExact(cell, origin) {
      if (cell.text !== origin.text || cell.colSpan !== 1 || cell.rowSpan !== 1 || cell.covered !== true) return false;
      let head = 0;
      let style = 0;
      const skipAbsentStyles = () => {
        while (style < TABLE_CELL_STYLE_KEYS.length && !origin[TABLE_CELL_STYLE_KEYS[style]]) style += 1;
      };
      for (const key in cell) {
        if (head < TABLE_MIRROR_HEAD_KEYS.length) {
          if (key !== TABLE_MIRROR_HEAD_KEYS[head]) return false;
          head += 1;
          continue;
        }
        skipAbsentStyles();
        if (key !== TABLE_CELL_STYLE_KEYS[style] || !sameTableStyleValue(cell[key], origin[key])) return false;
        style += 1;
      }
      skipAbsentStyles();
      return head === TABLE_MIRROR_HEAD_KEYS.length && style === TABLE_CELL_STYLE_KEYS.length;
    }

    function tableRows(block) {
      let changed = false;
      if (!Array.isArray(block.rows) || !block.rows.length) {
        block.rows = emptyTable();
        changed = true;
      }
      const rows = block.rows;
      let columnCount = 0;
      let merged = false;
      for (let r = 0; r < rows.length; r += 1) {
        if (!Array.isArray(rows[r])) {
          rows[r] = [emptyTableCell()];
          changed = true;
        }
        const row = rows[r];
        if (row.length > columnCount) columnCount = row.length;
        for (let c = 0; c < row.length; c += 1) {
          let cell = row[c];
          if (!isPlainTableCellObject(cell)) {
            cell = normalizeTableCell(cell);
            row[c] = cell;
            changed = true;
          } else if (!cell.covered && !tableCellIsNormal(cell)) {
            replaceTableCellContents(cell, normalizeTableCell(cell));
            changed = true;
          }
          if (cell.covered || cell.colSpan > 1 || cell.rowSpan > 1) merged = true;
        }
      }
      rows.forEach((row) => {
        while (row.length < columnCount) {
          row.push(emptyTableCell());
          changed = true;
        }
      });
      if (merged) {
        const covered = new Array(rows.length * columnCount);
        // 覆う側に回ったセルがミラーになるときは別のオブジェクトにする(ほかの位置の写し元のため)。
        const origins = new Set();
        rows.forEach((row, r) => {
          row.forEach((cell, c) => {
            if (cell.covered) return;
            if (cell.rowSpan > rows.length - r) {
              cell.rowSpan = rows.length - r;
              changed = true;
            }
            if (cell.colSpan > columnCount - c) {
              cell.colSpan = columnCount - c;
              changed = true;
            }
            for (let dr = 0; dr < cell.rowSpan; dr += 1) {
              for (let dc = 0; dc < cell.colSpan; dc += 1) {
                if (dr === 0 && dc === 0) continue;
                covered[(r + dr) * columnCount + c + dc] = cell;
                origins.add(cell);
              }
            }
          });
        });
        rows.forEach((row, r) => {
          row.forEach((cell, c) => {
            const origin = covered[r * columnCount + c];
            if (origin) {
              // この正規化は全読み書きが通る唯一の出口なので、input・フィル・置換・remap どの経路で本体が変わってもここで自動的に整合する。
              if (tableMirrorIsExact(cell, origin)) return;
              const mirror = { text: origin.text, colSpan: 1, rowSpan: 1, covered: true };
              if (origins.has(cell)) row[c] = copyTableCellStyle(origin, mirror);
              else copyTableCellStyle(origin, replaceTableCellContents(cell, mirror));
              changed = true;
            } else if (cell.covered) {
              replaceTableCellContents(cell, { text: String(cell.text ?? ""), colSpan: 1, rowSpan: 1 });
              changed = true;
            }
          });
        });
      }
      if (changed) forgetTableCalc(block);
      if (block.database) normalizeTableDatabase(block, columnCount);
      if (block.tableFilter) {
        const filters = fmt.normalizeTableFilter(block.tableFilter, columnCount);
        if (filters.length) block.tableFilter = filters;
        else delete block.tableFilter;
      }
      if (block.tableFilterJoin !== undefined && (block.tableFilterJoin !== "or" || !block.tableFilter)) delete block.tableFilterJoin;
      if (block.tableGroupBy !== undefined) {
        const groupBy = fmt.normalizeTableGroupBy(block.tableGroupBy, columnCount);
        if (!groupBy) delete block.tableGroupBy;
        else if (JSON.stringify(groupBy) !== JSON.stringify(block.tableGroupBy)) block.tableGroupBy = groupBy;
      }
      if (block.tableRowHeights) {
        const heights = fmt.normalizeTableRowHeights(block.tableRowHeights, rows.length);
        if (heights) block.tableRowHeights = heights;
        else delete block.tableRowHeights;
      }
      return rows;
    }

    // ---- データベースの表(v229。ユーザー指示「表とデータベースは本質的には同じもので、どちらにも切り替えられるようにしたい」) ----
    // もう整っていれば触らない(tableRows() から読むたびに呼ばれるので、block.database を作り直さない。Issue #198)。
    function normalizeTableDatabase(block, columnCount) {
      const source = block.database && typeof block.database === "object" ? block.database : {};
      const columns = Array.isArray(source.columns) ? source.columns : [];
      const normalColumn = (column) => {
        if (!isPlainTableCellObject(column) || !fmt.DB_COLUMN_TYPES.includes(column.type)) return false;
        for (const key in column) if (key !== "type") return false;
        return true;
      };
      // 穴の空いた配列(every は穴を飛ばす)も作り直すよう、1つずつ見る。
      let normal = source === block.database && !Array.isArray(source) && columns === source.columns && columns.length === columnCount;
      for (let c = 0; normal && c < columnCount; c += 1) normal = normalColumn(columns[c]);
      if (normal) return;
      block.database = {
        ...source,
        columns: Array.from({ length: columnCount }, (_, c) => ({ type: fmt.DB_COLUMN_TYPES.includes(columns[c]?.type) ? columns[c].type : "text" })),
      };
    }

    function dbCellType(block, rowIndex, cellIndex) {
      return block.database && rowIndex > 0 ? fmt.dbColumnType(block, cellIndex) : null;
    }

    return {
      TABLE_MIN_SIZE,
      emptyTableCell,
      emptyTable,
      copyTableCellStyle,
      tableRows,
      dbCellType,
    };
  }
  return { create };
})();

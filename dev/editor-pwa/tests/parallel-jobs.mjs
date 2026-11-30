// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// 全テスト(test-parallel.mjs)の組の数を決める。コアの数だけでなく、始める時点の空きメモリでも上限を決める(2026-11-02)。
// 理由: 組ごとに Chrome が1つ立ち、1組あたり約 0.8〜0.95 GB を使う(Windows が一部を詰めるので、空きが減るのは約 0.76 GB)。14 コアの Windows(メモリ 15.4 GB・ほかのアプリで約 9 GB 使い、
// 空きは約 6.6 GB)で 10 組にすると、空きが 0.2 GB まで下がり、機械が数秒止まって時間に敏感なテストが落ちた
// (全テスト 4 回中 2 回。押す操作が 2 秒で終わらない・知らせが 5 秒で出ない。Chrome や組のプロセスごと落ちて、組の残りが全部止まったこともある)。
// 7 組では空きが 1.3 GB 残り、4 回とも揺れなかった(約 50 秒遅くなる)。

export const MAX_JOBS = 10;
// 1組が使うメモリの目安(7 組で空きが 6.6 GB → 最小 1.3 GB。1組あたり約 0.76 GB)と、ほかのために残す分。
export const MEMORY_PER_JOB = 0.75 * 2 ** 30;
export const MEMORY_RESERVE = 1 * 2 ** 30;

export function chooseJobs({ cores, freeBytes, requested = null }) {
  // 組の数の上限は 10(2026-10-18 の計測。12 組は1本ずつの遅れが大きく伸びが小さい)。
  const byCores = Math.min(MAX_JOBS, Math.max(Math.floor(cores / 2), cores - 4));
  const byMemory = Math.floor((freeBytes - MEMORY_RESERVE) / MEMORY_PER_JOB);
  const jobs = requested > 0 ? requested : Math.max(1, Math.min(byCores, byMemory));
  return { jobs, byCores, byMemory, requested: requested > 0 ? requested : null };
}

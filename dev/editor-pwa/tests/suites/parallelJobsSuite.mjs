// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { chooseJobs } from "../parallel-jobs.mjs";

// ---- 全テストの組の数(tests/parallel-jobs.mjs) ----
// 組の数をコアの数だけで決めると、メモリの少ない機械では Chrome の数が多すぎて機械が止まり、時間に敏感なテストが揺れた
// (2026-11-02。14 コア・空き 6.6 GB で 10 組 → 全テスト 4 回中 2 回揺れた。7 組では 4 回とも揺れなかった)。
// 空きメモリでも上限を決めることと、メモリが十分なら今までどおりコアで決まることを見る。
const GB = 2 ** 30;
export default async function parallelJobsSuite() {
  const plan = (cores, freeGb, requested = null) => chooseJobs({ cores, freeBytes: freeGb * GB, requested }).jobs;
  const cases = {
    // この機械(14 コア・空き 6.6 GB)は、揺れなかった 7 組
    lowMemoryMachine: plan(14, 6.6) === 7,
    plentyOfMemory: plan(14, 32) === 10,
    fewCores: plan(4, 16) === 2,
    atLeastOne: plan(14, 0.5) === 1,
    requestedWins: plan(14, 6.6, 10) === 10,
  };
  return {
    parallelJobsFollowFreeMemory: cases.lowMemoryMachine && cases.atLeastOne,
    parallelJobsKeepCoreLimit: cases.plentyOfMemory && cases.fewCores && cases.requestedWins,
    parallelJobsEvidence: JSON.stringify(cases),
  };
}

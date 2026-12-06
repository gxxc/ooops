/* PROTOTYPE — pure推演引擎, no React/UI coupling. Input: topology + workload + fault injection.
   Output: deterministic stages, per-node filter verdicts, score breakdown, or rollout step sequence. */

import { SIM } from './data.js';

export function schedule(input = SIM) {
  const { nodes, pod } = input;
  const rows = nodes.map((n) => {
    const reasons = [];
    const freeCpu = n.cpu * 1000 - (n.used?.cpu ?? 0);
    const freeMem = n.mem * 1024 - (n.used?.mem ?? 0);
    if (pod.cpu > freeCpu) reasons.push(`Insufficient cpu: need ${pod.cpu}m, free ${freeCpu}m`);
    if (pod.mem > freeMem) reasons.push(`Insufficient memory: need ${pod.mem}Mi, free ${freeMem}Mi`);
    if (pod.selector !== 'any' && n.labels.disktype !== pod.selector) reasons.push(`node affinity: disktype=${pod.selector} not matched`);
    const tainted = n.taints.length > 0;
    if (tainted && !pod.toleration) reasons.push(`had untolerated taint {${n.taints[0]}}`);
    const passed = reasons.length === 0;

    const cpuPct = Math.round(((n.cpu * 1000 - freeCpu + pod.cpu) / (n.cpu * 1000)) * 100);
    const memPct = Math.round(((n.mem * 1024 - freeMem + pod.mem) / (n.mem * 1024)) * 100);
    const leastAllocated = passed ? Math.round((200 - cpuPct - memPct) / 2) : 0;
    const imageLocality = passed && n.labels.disktype === 'ssd' ? 20 : 0;
    const score = Math.min(100, leastAllocated + imageLocality);
    return { node: n.name, passed, reasons, score, parts: { leastAllocated, imageLocality }, cpuPct, memPct, tainted };
  });

  const feasible = rows.filter((r) => r.passed).sort((a, b) => b.score - a.score);
  const chosen = feasible[0] || null;
  const event = chosen
    ? `Successfully assigned ${pod.name || 'web'} to ${chosen.node}`
    : `0/${rows.length} nodes are available: ${rows.flatMap((r) => r.reasons.map((x) => `${r.node} ${x.split(':')[0]}`)).slice(0, 3).join(', ')}`;
  return { rows, feasible, chosen, event, phase: chosen ? 'Bind' : 'Filter' };
}

export function rollout({ replicas = 4, maxSurge = 1, maxUnavailable = 0, failNew = false } = {}) {
  const cap = replicas + maxSurge;
  const minAvail = replicas - maxUnavailable;
  let old = replicas, created = 0, ready = 0, step = 0;
  const steps = [];
  const snap = (note, extra = {}) => steps.push({ step: step++, oldRS: old, newRS: ready, pending: created - ready, total: old + ready, cap, minAvail, note, ...extra });
  snap('初始：旧 RS 满副本，新 RS 不存在');
  for (let guard = 0; guard < 80; guard++) {
    if (created < replicas && old + created < cap) {
      created++;
      if (failNew) { snap('新 Pod 已创建但未 Ready（探针失败）→ 控制器停止放量', { stuck: true }); return { steps, done: false, stuck: true }; }
      ready++;
      snap(`新建 1 个新 Pod 并 Ready（Pod 总数 ${old + ready}，surge 上限 ${cap}）`);
      continue;
    }
    if (old > 0 && old + ready - 1 >= minAvail) {
      old--;
      snap(`回收 1 个旧 Pod（可用 ${old + ready}，下限 ${minAvail}）`);
      continue;
    }
    if (old > 0) {
      snap(`死锁：surge 上限 ${cap}、可用下限 ${minAvail} 无法同时满足`, { stuck: true });
      return { steps, done: false, stuck: true };
    }
    break;
  }
  snap('收敛完成：旧 RS 归零，新 RS 满副本', { done: true });
  return { steps, done: true, stuck: false };
}

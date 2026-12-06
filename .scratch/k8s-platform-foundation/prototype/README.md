# PROTOTYPE · 前端形态探索（throwaway）

问题：图谱工作台与专题三视图应该长什么样？两个页面各 3 个结构不同的变体，用 `?variant=` 切换。

## 运行

```
python -m http.server 4173 --bind 127.0.0.1
```

- 图谱工作台：`http://127.0.0.1:4173/graph.html?variant=A`
- 专题三视图：`http://127.0.0.1:4173/topic.html?variant=A&topic=pod-create`

底部黄色切换条 / `←` `→` 切换变体，URL 可分享。纯静态，无构建，无后端。

## 变体

| 页面 | 变体 | 结构主张 |
| --- | --- | --- |
| graph | A | 分屏工作台：左画布 + 右常驻专题栏 |
| graph | B | 画布优先：全屏图谱 + 悬浮 HUD + 抽屉检查器 |
| graph | C | 矩阵表格：不要画布，按能力域扫读上下游与爆炸半径 |
| topic | A | 单栏长文 + 锚点目录（阅读优先） |
| topic | B | 三栏同屏对照（机制 / 运维 / CKA 并列） |
| topic | C | 终端优先：命令驱动 + 右侧速查卡 |

## 覆盖到的规格点

模式切换（学习 / 故障排查 / CKA 冲刺）联动边高亮、节点 → 专题联动、版本差异标牌、英文事实源、机制模拟器（调度 Filter/Score、滚动更新步进，纯函数引擎 `js/sim.js`）、情景自测、CKA 清单、掌握状态、笔记、`Ctrl+K` 检索、主题切换、JSON 导出/导入（`localStorage`）。

## 状态

数据是假的（`js/data.js`），不接真实内容与后端。选中的变体确定后，把结论写进 `.scratch/k8s-platform-foundation/` 的 issue，再按正式工程重写；本目录保留在 `proto/ui-surfaces` 分支。

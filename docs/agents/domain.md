# Domain docs

工程技能探索代码库前，按以下规则读取领域文档。

## 开始探索前

- 阅读根目录 `GLOSSARY.md`。
- 阅读与当前工作区域相关的 `docs/adr/` 记录。
- 文件或目录不存在时静默继续，不主动建议补建。

本项目采用 single-context 布局：

```text
/
├── GLOSSARY.md
├── docs/adr/
└── ...
```

`GLOSSARY.md` 和 ADR 由 `/domain-modeling` 在术语或决策实际确定时按需创建。

## 使用词汇

输出中的领域概念应使用 `GLOSSARY.md` 定义的词汇，不自行换成被明确排除的同义词。缺失的重要概念可作为后续 domain-modeling 的信号。

## ADR 冲突

如果输出与既有 ADR 冲突，应明确说明，而不是静默覆盖：

> Contradicts ADR-0007，但由于……值得重新讨论。

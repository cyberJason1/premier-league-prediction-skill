<div align="center">
  <img src="cover.gif" alt="Premier League Prediction Engine" width="100%">
</div>
<br />

# ⚽ 英超预测引擎 v17.2
**Premier League Prediction Engine**

[![Version](https://img.shields.io/badge/version-v17.2-ff9f43?style=for-the-badge&logo=git&logoColor=white)](https://github.com/cyberJason1/premier-league-prediction-skill)
[![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/HTML)
[![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)
[![Groq](https://img.shields.io/badge/Powered_by-Groq-8b5cf6?style=for-the-badge)](#)
[![Football-Data](https://img.shields.io/badge/Data-Football--Data.org-22d3ee?style=for-the-badge)](#)

> ⚽ **英超 2026/27 AI 比分预测引擎**
> Football-Data 权威赛程与实时积分榜 · Groq 大模型叙事 · 免费开源零成本

<h3>
  <a href="https://cyberJason1.github.io/premier-league-prediction-skill/">🚀 在线体验 Demo</a> · 
  <a href="https://cyberJason1.github.io/premier-league-prediction-skill/about.html">📖 关于项目</a>
</h3>

---

## 🌟 核心亮点

*   📊 **实时积分榜**：直接从 Football-Data.org 拉取，每次更新自动同步。
*   🧠 **AI 深度推演**：结合底层数据与 Groq 大模型，输出结构化 JSON 预测。
*   🔒 **防幻觉架构**：可选接入 Bzzorio 量化模型，为 AI 提供数学锚点。
*   🎨 **沉浸式 UI**：三套主题、粒子动效、逐字标题动画、马来西亚时区显示。
*   ⚙️ **完全自动化**：`node update.js` 一条命令拉齐赛程 + 积分榜。

---

## 🛠️ 技术架构

*   **前端**：原生 HTML / CSS / JS（单文件零依赖）
*   **推理**：Groq API（`openai/gpt-oss-120b` 模型）
*   **数据层**：football-data.org（赛程 + 积分榜）；Bzzorio（可选量化预测）
*   **部署**：GitHub Pages
*   **自动化**：`update.js` + GitHub Actions

---

## 🚦 快速开始

### 1. 配置环境变量

复制 `.env.example` 为 `.env`，填入：

```ini
FD_TOKEN=你的football-data-token
# BZZOIRO_KEY=可选
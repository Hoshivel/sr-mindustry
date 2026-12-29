<p align="center">
  <a href="https://sr.hoshivel.com/?utm_source=sr_mindustry&utm_medium=readme">🌐 官方網站</a> ·
  <a href="https://demo.sr.hoshivel.com/?utm_source=sr_mindustry&utm_medium=readme">🎮 網頁試玩版</a> ·
  <a href="https://github.com/Hoshivel/sr-mindustry">📦 GitHub 倉庫</a> ·
  <a href="https://github.com/Hoshivel/sr-mindustry/releases">🏷️ 下載 Release</a> ·
  <a href="https://github.com/Hoshivel/sr-mindustry/issues">🐛 問題回報</a>
</p>

<h1 align="center">碎界：元素改道塔防<br/>Shattered Realms: Elemental Maze TD</h1>

<p align="center">
  適用於 <strong>Mindustry v7 (146+) 與 v8 (160+)</strong>（PC & Android）的純 HJSON + Rhino ES5 模組。<br/>
  結合四種元素電力砲塔、迷宮撞牆連鎖反應，以及可隨時開啟的 <strong>6x6 碎界星盤（Astrolabe）</strong> 戰術解謎與無盡遺物輪抽。
</p>

---

## 快速匯入（PC & Android GitHub 直裝）

本模組省略 `mod.hjson` 的 `main` 欄位，無需預編譯 JAR/DEX，可直接在遊戲內從 GitHub 匯入：

1. 開啟 **Mindustry v7 (build 146+)** 或 **v8 (build 160+)**。
2. 前往 **Mods（模組） → Import Mod（匯入模組） → Import from GitHub（從 GitHub 匯入）**。
3. 輸入：

```text
Hoshivel/sr-mindustry
```

4. 匯入完成後重啟遊戲即可使用。

> **離線安裝**：亦可從 [Releases](https://github.com/Hoshivel/sr-mindustry/releases) 下載 `sr-mindustry-0.1.0.zip`（附 `SHA256SUMS.txt`）並於 Mods 畫面選擇匯入檔案。

---

## 方塊一覽（6 個 2x2 原生 64x64 像素方塊）

| 方塊 ID | 中文 / 英文名稱 | 類型 | 研究節點 | 定位與效果 |
| --- | --- | --- | --- | --- |
| `sr-flame-pylon` | 焰柱塔 / Flame Pylon | `PowerTurret` | `duo` | 熔炎彈施加 `sr-wildfire-burn`，引爆纏蔓與霜印目標 |
| `sr-frost-obelisk` | 霜碑塔 / Frost Obelisk | `PowerTurret` | `duo` | 寒霜雷射施加 `sr-frost-marked` 與緩速，疊滿 3 層破冰爆發 |
| `sr-vine-snare` | 藤縛塔 / Vine Snare | `PowerTurret` | `duo` | 棘蔓孢彈施加 `sr-vine-rooted`，緩速並鋪墊引爆與散射 |
| `sr-rift-repulsor` | 裂隙斥塔 / Rift Repulsor | `PowerTurret` | `duo` | 高擊退星界衝擊波，將敵軍撞向壁壘或擴散藤蔓陷阱 |
| `sr-bastion-wall` | 星界壁壘 / Bastion Wall | `Wall` | `copper-wall-large` | 吸收雷射的高耐久迷宮城牆，強化裂隙撞牆連鎖 |
| `sr-star-conduit` | 星軌中繼 / Star Conduit | `Wall`（effect） | `core-shard` | 星界信標，點擊即可開啟 6x6 碎界星盤與元素圖鑑 |

---

## 五種跨塔元素連鎖反應

| 反應 ID | 名稱 | 觸發組合 | 效果 | 基礎追傷 |
| --- | --- | --- | --- | --- |
| `vine_burn` | 燃蔓爆裂 / Vine Burn | 烈焰 + 藤蔓 | 引爆纏蔓敵軍或藤格，造成範圍爆炸 | +32 AoE |
| `frost_shatter` | 霜裂爆發 / Frost Shatter | 寒霜 x3 | 消耗 3 層霜印，觸發高額破冰爆發 | +55 AoE |
| `steam_blind` | 蒸氣致盲 / Steam Blind | 烈焰 + 寒霜 | 冰火交會造成蒸氣傷害並令敵軍跳過前進 | +24 AoE |
| `wall_slam` | 裂隙撞牆 / Wall Slam | 裂隙 + 壁壘 | 擊退撞上星界壁壘或邊界，造成重創 | +46（星界壁壘 +62） |
| `scatter_trap` | 散射棘網 / Scatter Trap | 裂隙 + 藤蔓 | 衝擊波擴散棘蔓至鄰近敵軍並施加纏繞 | +20 AoE |

---

## 6x6 碎界星盤（Astrolabe）小遊戲

透過點擊場上的 **星軌中繼（`sr-star-conduit`）**，或點擊畫面上的 **「碎界星盤」** 按鈕，即可開啟三頁籤視窗：

1. **碎界星盤（Astrolabe）**
   - 五種符文：`烈焰 (Flame)`、`寒霜 (Frost)`、`藤蔓 (Vine)`、`裂隙 (Rift)`、`壁壘 (Wall)`。
   - **6 道手工解謎關卡**：每關皆有獨立標準步數（Par）與符文配額，並由自動驗證腳本逐關實測通關。
   - **無盡波次 + 遺物 3 選 1**：使用確定性種子 PRNG 生成遞增波次，每清場一次可從 6 件遺物中隨機抽取 3 件擇 1（餘燼星核、凝霜稜鏡、棘蔓印記、壁壘迴響、裂隙電容、星軌導流）。
2. **元素圖鑑（Reactions）**：完整列出五種跨塔連鎖反應的觸發條件與效果。
3. **關於碎界（About）**：版本資訊、平台限制說明，以及導向官網、網頁試玩版與 GitHub 的按鈕連結。

---

## 平台支援與驗證狀態

- **PC & Android**：支援 Mindustry v7 (146+) 與 v8 (160+)。
- **iOS 限制說明（誠實告知）**：iOS 版 Mindustry 基於平台限制停用了 Rhino JavaScript 引擎；因此 **HJSON 方塊與狀態效果可正常載入**，但**元素連鎖腳本與 6x6 碎界星盤 UI 僅支援 PC 與 Android**。
- **目前驗證狀態**：`待實機啟動確認`
  - 已通過自動化驗證：決定性 PNG 位元組與尺寸檢查、嚴格 Rhino ES5 詞法分析、完整 HJSON 遞迴解析驗證、四語系（EN / zh-TW / zh-CN / JA）鍵集合 100% 對齊、5 種反應與 6/6 解謎關卡 Par 證明、無盡遺物輪抽、模擬 Mindustry 執行期事件／防遞迴／AoE 與陣營隔離／記憶體上限測試、公開倉庫邊界掃描與決定性 ZIP CRC32 自驗。
  - 尚未執行項目與已知邊界：未於真機 PC／Android Mindustry 客戶端內實際啟動載入，發布前須完成實機確認。`shootSound` 欄位名稱（`flame`、`laser`、`sap`、`pulseBlast`）以 v7 build 146+ 為基準，v8 build 160+ 音效載入尚待實機確認；JS 元素連鎖反應由直接命中（`UnitDamageEvent`）驅動，純濺射邊緣擦傷可能不會觸發。

## 開發與本地驗證

```sh
node tools/gen-assets.mjs --check
node tools/verify-and-pack.mjs
```

更多上架與發布細節見 [docs/publishing.md](docs/publishing.md)。

---

## Shattered Realms 衍生生態目錄

| 倉庫 | 平台 / 類型 | 簡介 |
| --- | --- | --- |
| [Hoshivel/sr-web](https://github.com/Hoshivel/sr-web) | 官方網站 | Shattered Realms 入口官網與導覽站點 |
| [Hoshivel/sr-demo](https://github.com/Hoshivel/sr-demo) | 網頁離線試玩 | 零後端純前端六角格戰術試玩版 |
| [Hoshivel/sr-mini](https://github.com/Hoshivel/sr-mini) | 輕量小遊戲 | 碎界主題網頁輕量戰術體驗 |
| [Hoshivel/sr-mc](https://github.com/Hoshivel/sr-mc) | Minecraft | 碎界主題 Minecraft 模組與資料包 |
| [Hoshivel/sr-mindustry](https://github.com/Hoshivel/sr-mindustry) | Mindustry | 碎界：元素改道塔防與 6x6 碎界星盤（本倉庫） |
| [Hoshivel/sr-stardew](https://github.com/Hoshivel/sr-stardew) | Stardew Valley | 碎界主題星露谷物語擴充模組 |
| [Hoshivel/sr-terraria](https://github.com/Hoshivel/sr-terraria) | Terraria | 碎界主題泰拉瑞亞武器與元素機制模組 |
| [Hoshivel/sr-dst](https://github.com/Hoshivel/sr-dst) | Don't Starve Together | 碎界主題饑荒聯機版衍生模組 |
| [Hoshivel/sr-balatro](https://github.com/Hoshivel/sr-balatro) | Balatro | 碎界主題小丑牌風格遺物與牌組模組 |
| [Hoshivel/sr-sts](https://github.com/Hoshivel/sr-sts) | Slay the Spire | 碎界主題殺戮尖塔風格角色與遺物模組 |

另可關注桌面美術衍生倉庫 [Hoshivel/sr-wallpaper](https://github.com/Hoshivel/sr-wallpaper)。

## 授權

本專案採 [Apache-2.0](LICENSE) 授權發布。

<p align="center">
  <a href="https://sr.hoshivel.com/?utm_source=sr_mindustry&utm_medium=readme">🌐 官方網站</a> ·
  <a href="https://demo.sr.hoshivel.com/?utm_source=sr_mindustry&utm_medium=readme">🎮 網頁試玩版</a> ·
  <a href="https://hoshivel.com/?utm_source=sr_mindustry&utm_medium=readme">✨ Hoshivel</a> ·
  <a href="https://github.com/Hoshivel/sr-mindustry">📦 GitHub 倉庫</a> ·
  <a href="https://github.com/Hoshivel/sr-mindustry/releases">🏷️ 下載 Release</a>
</p>

<h1 align="center">碎界：元素改道塔防 v1.0.0<br/>Shattered Realms: Elemental Maze TD</h1>

<p align="center">
  適用於 <strong>Mindustry v7 (146+) 與 v8 (160+)</strong>（PC & Android）的純 HJSON + Rhino ES5 模組。<br/>
  收錄 <strong>6 座元素電力砲塔、4 座戰術防禦方塊、6 種元素狀態與跨塔連鎖反應</strong>，以及可隨時從主選單、HUD 或點擊星軌中繼開啟的 <strong>《碎界星樞：元素戰術模擬室 1.0》</strong>。
</p>

---

## 快速匯入（PC & Android GitHub 直裝）

本模組省略 `mod.hjson` 的 `main` 與 `java` 欄位，無需預編譯 JAR/DEX，可直接在遊戲內從 GitHub 匯入：

1. 開啟 **Mindustry v7 (build 146+)** 或 **v8 (build 160+)**。
2. 前往 **Mods（模組） → Import Mod（匯入模組） → Import from GitHub（從 GitHub 匯入）**。
3. 輸入：

```text
Hoshivel/sr-mindustry
```

4. 匯入完成後重啟遊戲即可使用。

> **離線安裝**：亦可從 [Releases](https://github.com/Hoshivel/sr-mindustry/releases) 下載 `sr-mindustry-1.0.0.zip`（附 `SHA256SUMS.txt`）並於 Mods 畫面選擇匯入檔案。

---

## 方塊一覽（10 座 2x2 原生 64x64 機械星界像素方塊）

### 6 座元素電力砲塔（附獨立固定底座 `-base`、發射熱輝 `-heat` 與預覽圖 `-preview`）

| 方塊 ID | 中文 / 英文名稱 | 類型 | 研究節點 | 定位與效果 |
| --- | --- | --- | --- | --- |
| `sr-flame-pylon` | 焰柱塔 / Flame Pylon | `PowerTurret` | `duo` | 熔炎彈施加 `sr-wildfire-burn`，引爆纏蔓與霜印目標 |
| `sr-frost-obelisk` | 霜碑塔 / Frost Obelisk | `PowerTurret` | `duo` | 寒霜雷射施加 `sr-frost-marked` 與緩速，疊滿 3 層觸發永凍碎裂 |
| `sr-vine-snare` | 藤縛塔 / Vine Snare | `PowerTurret` | `duo` | 棘蔓孢彈施加 `sr-vine-rooted`，緩速並鋪墊野火與荊棘縛散 |
| `sr-rift-repulsor` | 裂隙斥塔 / Rift Repulsor | `PowerTurret` | `duo` | 高擊退星界衝擊波，撞向壁壘／震穹塔或擴散荊棘纏繞 |
| `sr-storm-capacitor` | 雷穹電容塔 / Storm Capacitor | `PowerTurret` | `arc` | 連鎖高壓電弧施加 `sr-electrified-mist`，於霜印／纏蔓敵群導電爆發 |
| `sr-astral-prism` | 星界稜鏡塔 / Astral Prism | `PowerTurret` | `lancer` | 多元素催化光束，施加 `sr-astral-vulnerable`（反應增傷 +25%）並引爆既有標記 |

### 4 座戰術防禦方塊

| 方塊 ID | 中文 / 英文名稱 | 類型 | 研究節點 | 定位與效果 |
| --- | --- | --- | --- | --- |
| `sr-bastion-wall` | 星界壁壘 / Bastion Wall | `Wall` | `copper-wall-large` | 吸收雷射的高耐久迷宮城牆，將裂隙撞牆增幅至 `+68` |
| `sr-star-conduit` | 星軌中繼 / Star Conduit | `Wall`（effect） | `core-shard` | 星界信標，點擊開啟《碎界星樞：元素戰術模擬室 1.0》 |
| `sr-cryo-mender` | 霜癒投影儀 / Cryo Mender | `MendProjector` | `mend-projector` | 寒霜修復與冷卻場，讓範圍內霜碑塔 2 層即觸發強化永凍碎裂（`+74`） |
| `sr-tectonic-pylon` | 地鳴震穹塔 / Tectonic Pylon | `ShockwaveTower` | `copper-wall-large` | 地震衝擊波攔截敵彈，並將周邊裂隙撞牆傷害強化至 `+78` |

---

## 6 種元素狀態與跨塔連鎖反應

所有 6 種狀態效果（`sr-wildfire-burn`、`sr-frost-marked`、`sr-vine-rooted`、`sr-permafrost-shatter`、`sr-electrified-mist`、`sr-astral-vulnerable`）皆附帶 32x32 專屬像素圖示：

| 反應 ID | 名稱 | 觸發組合 | 效果 | 基礎追傷 |
| --- | --- | --- | --- | --- |
| `wildfire` | 野火引爆 / Wildfire | 烈焰 + 藤蔓 | 引爆纏蔓敵軍或藤格，造成大範圍野火爆炸 | +36 AoE |
| `steam_meltdown` | 蒸氣融解 / Meltdown Steam | 烈焰 + 寒霜 | 冰火熱衝擊造成蒸氣範圍傷害並短暫致盲緩速 | +28 AoE |
| `permafrost_shatter` | 永凍碎裂 / Permafrost Shatter | 寒霜 x3（霜癒場 x2） | 消耗霜印，施加 `sr-permafrost-shatter` 並爆發破冰傷害 | +64（霜癒場 +74） |
| `briar_bind` | 荊棘縛散 / Briar Bind | 裂隙 + 藤蔓 | 衝擊波擴散棘蔓至周邊敵軍並施加纏繞 | +24 AoE |
| `electrified_mist` | 感電雷霧 / Electrified Mist | 雷電 + 寒霜／藤蔓／水霧 | 高壓電弧於霜霧與潮濕目標間連鎖傳導並施加 `sr-electrified-mist` | +44 AoE |
| `rift_cliff_drop` | 裂隙墜崖／撞牆 / Rift Cliff-Drop | 裂隙 + 牆／壁壘／震穹塔／斷崖 | 擊退撞上壁壘、震穹塔或墜崖造成巨額重創 | +48（壁壘 +68／震穹 +78） |

> **星界催化增幅**：附帶 `sr-astral-vulnerable` 的敵軍承受所有元素連鎖反應傷害額外 **+25%**，且星界稜鏡塔可直接催化引爆既有霜印、灼燒與雷霧標記。

---

## 《碎界星樞：元素戰術模擬室 1.0》三頁籤互動系統

從主選單按鈕（含星徽圖示）、左側中央 HUD 按鈕（避開 Android 左下角虛擬搖桿），或點擊場上 **星軌中繼（`sr-star-conduit`）** 皆可開啟：

1. **頁籤 1 —《星途破局》五英雄戰術戰役**
   - 收錄全部 5 名碎界英雄：**白棠（冰霜）**、**赤炎（烈焰）**、**暗影（裂隙）**、**青蘿（藤蔓）**、**灰燼（星界）**，可自由編組 3 人小隊並於戰場即時切換操控英雄。
   - **6x6 高低差戰術棋盤**：支援戰術移動、高地壓制 **+25%** 增傷、斷崖墜擊、英雄奧義充能（`0..100%`）、**16 張戰術卡牌**、**8 件遺物**，以及通往 **星骸巨像首領（Star Colossus Boss）** 的 **6 關分歧星圖**。
2. **頁籤 2 —《元素煉金試煉（8 關）》**
   - 8 道確定性手工解謎試煉，涵蓋全部 6 種元素連鎖反應，附標準步數（Par）、**3 星評級（滿星 24★）**，以及完整 **撤銷（Undo）／重置（Reset）**。
3. **頁籤 3 —《即時鏈式沙盤與圖鑑》**
   - 內建 6x6 即時地形反應沙盤（可切換預設情境、繪製高地／藤蔓／水霧／壁壘／斷崖、生成目標並實時試射 6 種元素砲塔），以及完整的 6 塔／4 方塊／6 反應圖鑑與官方連結。

---

## 平台支援與驗證狀態

- **PC & Android**：支援 Mindustry v7 (146+) 與 v8 (160+)。HJSON 皆使用跨版本安全音效與欄位，並於執行期依版本自動升級專屬音效。
- **多人與無頭伺服器安全**：無頭模式自動停用 UI／音效；多人連線僅房主／單機端結算權威連鎖傷害；他玩家點擊星軌中繼不會劫持本地畫面；換圖／重置自動清理快取。
- **iOS 限制說明（誠實告知）**：iOS 版 Mindustry 停用 Rhino JavaScript 引擎；因此 **10 座 HJSON 方塊與 6 種狀態效果可正常載入**，但**腳本元素連鎖與模擬室 UI 僅支援 PC 與 Android**。
- **驗證狀態**：
  - 已通過自動化驗證：38 張決定性 PNG 資產（256x256 圖示、64x64 徽章、6 座砲塔四層圖、4 座防禦方塊與發光層、6 張 32x32 狀態圖示）、嚴格 Rhino ES5 詞法分析、跨版本 HJSON 驗證、四語系（EN / zh-TW / zh-CN / JA）192 鍵 100% 對齊、6 種連鎖反應與星界催化、5 英雄戰役與星骸巨像首領全通關、8/8 試煉滿星（24★）與窮舉反逃課證明、沙盤與模擬執行期、公開倉庫邊界掃描與決定性 ZIP 自驗。
  - 已通過實機 **Mindustry v8 (build 160.9)** 桌面版客戶端載入驗證：零 HJSON 錯誤、零音效缺檔警告、零 Rhino JS 錯誤。Android 與 v7 (146) 實機尚待人工補充確認。

## 開發與本地驗證

```sh
npm run gen-assets
npm run build
git diff --check
```

更多上架與發布細節見 [docs/publishing.md](docs/publishing.md)。

## 授權

本專案採 [Apache-2.0](LICENSE) 授權發布。

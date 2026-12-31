# 發布與上架指南（Publishing Guide）

本文件說明 **Shattered Realms: Elemental Maze TD v1.0.0 (`sr-mindustry`)** 在各平台的匯入、發布與限制事項。

## 1. PC 與 Android：GitHub 直接匯入（推薦）

`sr-mindustry` 採用純 HJSON + Rhino ES5 JavaScript 架構且省略 `mod.hjson` 的 `main` 與 `java` 欄位，可直接由 GitHub 匯入：

1. 開啟 Mindustry（v7 build **146+** 或 v8 build **160+**）。
2. 前往 **Mods（模組） → Import Mod（匯入模組） → Import from GitHub（從 GitHub 匯入）**。
3. 輸入倉庫名稱：`Hoshivel/sr-mindustry`。
4. 匯入完成後重新啟動遊戲即可生效。

## 2. 離線 ZIP 安裝與 GitHub Release

推送 `v*` 標籤時，`.github/workflows/release.yml` 會自動執行：

1. `node tools/gen-assets.mjs --check`（驗證 38 張決定性 PNG 資產位元組）
2. `node tools/verify-and-pack.mjs`（執行嚴格 ES5 / 跨版本 HJSON / 四語系 / 單元與模擬執行期測試，並打包決定性 ZIP）
3. 建立標題包含 `[v146]` 的 GitHub Release，附上 `dist/sr-mindustry-1.0.0.zip` 與 `dist/SHA256SUMS.txt`。

手動安裝方式：下載 Release ZIP 放入 Mindustry `mods/` 目錄後重啟遊戲，或於 Mods 畫面選擇 **Import File（匯入檔案）**。

## 3. Steam Workshop 上架流程

1. 於 PC Steam 版 Mindustry 中先以 GitHub 或 ZIP 匯入並啟用 `sr-mindustry`。
2. 進入 **Mods → 點擊 `sr-mindustry` → Submit to Workshop**。
3. 確認預覽圖（`icon.png` 256x256）、說明文字與標籤，並保留官網、網頁試玩版與 Hoshivel 連結（附帶 `utm_source=sr_mindustry&utm_medium=mod_about`）。
4. 每次升版前先執行 `npm run build` 並於實機確認後再更新 Workshop 版本。

## 4. Mindustry Mod Browser 投稿流程

Mindustry 內建的 Mod Browser 由官方索引倉庫收錄：

1. 確認本倉庫維持 **Public**、包含正確 `mod.hjson`（含 `name`、`author`、`version: "1.0.0"`、`minGameVersion: "146"`、`repo: "Hoshivel/sr-mindustry"`）與 `icon.png`（256x256）。
2. 確認至少有一個已完成驗證且標題清楚的正式 Release。
3. 前往官方索引倉庫 [Anuken/MindustryMods](https://github.com/Anuken/MindustryMods) 提交 PR，將 `"Hoshivel/sr-mindustry"` 加入清單。

## 5. iOS 平台限制說明（誠實告知）

- 由於 Apple App Store 政策限制，**Mindustry iOS 版本停用 Rhino JavaScript 執行引擎**：
  - 在 iOS 上，**HJSON 定義的 10 座方塊與 6 種狀態效果仍可正常載入**。
  - 需要 JavaScript 的**6 種跨塔元素連鎖反應**與**《碎界星樞：元素戰術模擬室 1.0》互動介面**僅在 **PC 與 Android** 運作。

## 6. 跨版本（v7 / v8）與多人相容性說明

- HJSON 檔案統一使用 v7/v8 共通安全音效（`shoot` / `explosion`）與共通欄位；`scripts/main.js` 會在載入時依版本特徵偵測自動切換至 v8（`shootFlame` / `shootLaser` / `shootSap` / `shootArc` / `shootLancer` / `shockwaveTower`）或 v7 對應音效。
- 實機 **Mindustry v8 (build 160.9)** 桌面端已驗證零錯誤、零缺圖、零缺音檔警告；Android 與 v7 (146) 實機仍建議於上架前完成手動抽檢。

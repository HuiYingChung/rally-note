# RallyNote 課堂錄影版

`demo-school-project` 是交給老師的螢幕錄影專用分支，永久獨立。請勿將這個分支合併回 `main`。IBM 比賽版本繼續在 `main` 開發。

## 錄影

在桌面瀏覽器開啟 [課堂版日曆](http://127.0.0.1:3490/calendar)。使用瀏覽器全螢幕（Windows 可按 F11），在手機畫面內捲動。上方時間使用電腦的當地時區，每分鐘更新。日曆依實際日期及專案設定的芝加哥時區判斷今天和課程狀態。訊號、Wi-Fi 和電池是外框圖示。

## 重新開啟預覽

要錄下真實語音轉錄和 AI 摘要，請沿用 [3000 埠的本機 live 服務](http://127.0.0.1:3000/calendar)。若服務尚未啟動，在第一個 PowerShell 視窗開啟已設定 IBM 服務的 `main` 專案目錄，執行以下指令。

```powershell
$env:APP_AI_MODE = 'live'
$env:APP_RATE_PROFILE = 'local'
npm run dev:local
```

在第二個 PowerShell 視窗進入主專案目錄。第一次準備課堂錄影時，建立獨立工作目錄。

```powershell
git worktree add --detach ../rallynote-school-recording demo-school-project
```

在第二個視窗執行以下指令，建置課堂分支並啟動手機外框。

```powershell
cd ../rallynote-school-recording
git switch --detach demo-school-project
npm ci
$env:APP_AI_MODE = 'fixture'
$env:SCHOOL_LIVE_NOTES = '1'
npm run build
npm run start -- --hostname 127.0.0.1 --port 3490
```

在 [3490 埠的課堂版](http://127.0.0.1:3490/calendar) 錄影，並讓兩個視窗保持運作。課堂版會將語音轉錄和筆記摘要交給 3000 埠處理，其餘 AI 功能沿用示範模式。使用同一個瀏覽器與 3490 網址，即可接續之前保存在本機的練習資料。

預設的離線示範只需要第二個視窗。將建置指令中的 `$env:SCHOOL_LIVE_NOTES = '1'` 改為 `$env:SCHOOL_LIVE_NOTES = '0'`，即可使用固定轉錄與示範摘要。模式在建置時決定，每次切換都要先停止 3490 的服務，再執行 `npm run build` 和啟動指令。相同版本和模式再次開啟時，在課堂目錄設定 `$env:APP_AI_MODE = 'fixture'` 並執行啟動指令即可。

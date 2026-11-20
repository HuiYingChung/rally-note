# RallyNote 課堂錄影版

`demo-school-project` 是交給老師的螢幕錄影專用分支，永久獨立。請勿將這個分支合併回 `main`。IBM 比賽版本繼續在 `main` 開發。

## 錄影

在桌面瀏覽器開啟 [課堂版日曆](http://127.0.0.1:3490/calendar)。使用瀏覽器全螢幕（Windows 可按 F11），在手機畫面內捲動。上方時間使用電腦的當地時區，每分鐘更新。日曆依實際日期及專案設定的芝加哥時區判斷今天和課程狀態。訊號、Wi-Fi 和電池是外框圖示。

## 重新開啟預覽

第一次建立獨立的錄影目錄時，從專案根目錄執行以下 PowerShell 指令。這個目錄只包含 Git 追蹤的課堂版檔案。

```powershell
git worktree add --detach ../rallynote-school-recording demo-school-project
cd ../rallynote-school-recording
npm ci
$env:APP_AI_MODE = 'fixture'
npm run build
npm run start -- --hostname 127.0.0.1 --port 3490
```

之後可直接在該錄影目錄設定 `APP_AI_MODE=fixture` 並執行最後一行。使用同一個瀏覽器和網址即可接續之前保存在本機的練習資料。

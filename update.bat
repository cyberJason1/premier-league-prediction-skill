@echo off
chcp 65001 >nul
echo ============================================
echo  英超预测引擎 - 本地更新
echo ============================================
echo.
node update.js
if errorlevel 1 (
  echo.
  echo ❌ update.js 执行失败
  echo    请检查 .env 中的 FD_TOKEN 是否正确
  pause
  exit /b 1
)
echo.
echo 正在提交 data.json...
git add data.json
git commit -m "chore: auto-update %date% %time%"
echo.
echo 正在拉取线上最新代码...
git pull origin main --rebase
echo.
echo 正在推送数据...
git push origin main
echo.
echo ✅ 完成
pause
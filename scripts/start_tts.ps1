# 音声合成エンジンを起動する（それぞれ別のウィンドウで動く。止めるときはそのウィンドウを閉じる）。
#   COEIROINK   → http://127.0.0.1:50032
#   AivisSpeech → http://127.0.0.1:10101（エラー情報の外部送信は切る）
#   VOICEVOX    → http://127.0.0.1:50021（四国めたん・九州そら。D-034）
# 使い方: powershell -ExecutionPolicy Bypass -File scripts\start_tts.ps1
$root = Split-Path -Parent $PSScriptRoot
$coe = Join-Path $root "tools\coeiroink\engine\engine.exe"
$aivis = Join-Path $root "tools\aivisspeech_engine\run.exe"
$vv = Join-Path $root "tools\voicevox_engine\run.exe"
foreach ($p in @($coe, $aivis, $vv)) {
    if (-not (Test-Path $p)) { Write-Error "$p がありません。README の「音声合成エンジン」の手順で展開してください。"; exit 1 }
}
Start-Process -FilePath $coe -WorkingDirectory (Split-Path $coe)
Start-Process -FilePath $aivis -ArgumentList "--host", "127.0.0.1", "--port", "10101", "--disable_sentry"
Start-Process -FilePath $vv -ArgumentList "--host", "127.0.0.1", "--port", "50021"

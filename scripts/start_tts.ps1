# 音声合成エンジンを起動する（それぞれ別のウィンドウで動く。止めるときはそのウィンドウを閉じる）。AivisSpeech は使わない（D-041）。
#   COEIROINK   → http://127.0.0.1:50032
#   VOICEVOX    → http://127.0.0.1:50021（四国めたん・九州そら。D-034）
# 入っているエンジンだけ起動する。ないものは警告を出す（どちらもなければ止める）。
# 使い方: powershell -ExecutionPolicy Bypass -File scripts\start_tts.ps1
$root = Split-Path -Parent $PSScriptRoot
$coe = Join-Path $root "tools\coeiroink\engine\engine.exe"
$vv = Join-Path $root "tools\voicevox_engine\run.exe"
$started = 0
if (Test-Path $coe) {
    Start-Process -FilePath $coe -WorkingDirectory (Split-Path $coe)
    $started++
} else {
    Write-Warning "$coe がありません。COEIROINK の声は使えません（docs/runbook.md 1）。"
}
if (Test-Path $vv) {
    Start-Process -FilePath $vv -ArgumentList "--host", "127.0.0.1", "--port", "50021"
    $started++
} else {
    Write-Warning "$vv がありません。VOICEVOX の声（metan・sora）は使えません（README の「音声合成エンジン」）。"
}
if ($started -eq 0) {
    Write-Error "エンジンがひとつもありません。docs/runbook.md 1 の手順で入れてください。"
    exit 1
}

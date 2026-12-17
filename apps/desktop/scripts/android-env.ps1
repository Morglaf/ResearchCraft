# Load Android / NDK env for Tauri mobile commands (Windows).
# Usage: . .\apps\desktop\scripts\android-env.ps1

$sdk = Join-Path $env:LOCALAPPDATA "Android\Sdk"
if (-not (Test-Path $sdk)) {
  Write-Error "Android SDK not found at $sdk"
  return
}

$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk

$ndkRoot = Join-Path $sdk "ndk"
$ndk = Get-ChildItem $ndkRoot -Directory -ErrorAction SilentlyContinue |
  Sort-Object Name -Descending |
  Select-Object -First 1
if (-not $ndk) {
  Write-Error "Android NDK not found under $ndkRoot — install via sdkmanager `"ndk;27.0.12077973`""
  return
}
$env:NDK_HOME = $ndk.FullName

$prebuilt = Join-Path $env:NDK_HOME "toolchains\llvm\prebuilt\windows-x86_64\bin"
$env:Path = @(
  (Join-Path $sdk "cmdline-tools\latest\bin"),
  (Join-Path $sdk "platform-tools"),
  (Join-Path $sdk "emulator"),
  $prebuilt,
  $env:Path
) -join ";"

Write-Host "ANDROID_HOME=$env:ANDROID_HOME"
Write-Host "NDK_HOME=$env:NDK_HOME"

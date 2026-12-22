@echo off
REM SeroDr - Windows kurulum (tek dosya). Cift tikla.
REM Asagidaki PowerShell kodu bu dosyanin icindedir; ayri .ps1 gerekmez, Python gerekmez.
chcp 65001 >nul
setlocal
set "SERODR_BAT=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=[IO.File]::ReadAllText($env:SERODR_BAT,[Text.Encoding]::UTF8); $m=[char]10+'#'+'PS-BASLA'; $i=$s.IndexOf($m); if($i -lt 0){Write-Host 'Kurulum kodu bulunamadi.'; exit 1}; iex $s.Substring($i+$m.Length)"
exit /b %ERRORLEVEL%
#PS-BASLA
# SeroDr — Windows kurulum betiği (bu .bat dosyasının içine gömülü PowerShell).
# macOS'taki SeroDr-Kur.command ile aynı adımları izler; Python gerektirmez.
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}

$ScriptDir = (Split-Path -Parent $env:SERODR_BAT)
$HerdrHome = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME } else { Join-Path $env:USERPROFILE '.config\herdr-app' }
$Stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$BackupDir = Join-Path $env:USERPROFILE ".serodr-backups\kurulum-oncesi-$Stamp"
$Utf8 = New-Object System.Text.UTF8Encoding($false)

function Read-Json($path) { [IO.File]::ReadAllText($path, $Utf8) | ConvertFrom-Json }
function Write-Json($obj, $path) {
  $tmp = "$path.serodr-tmp"
  [IO.File]::WriteAllText($tmp, ($obj | ConvertTo-Json -Depth 32) + "`n", $Utf8)
  Move-Item -LiteralPath $tmp -Destination $path -Force
}
function Pause-Exit($code) { Write-Host ''; Read-Host "Kapatmak için Enter'a bas" | Out-Null; exit $code }

$Version = '2.0.3'
$vj = Join-Path $ScriptDir 'version.json'
if (Test-Path -LiteralPath $vj) { try { $Version = (Read-Json $vj).surum } catch {} }

Clear-Host
Write-Host '=========================================='
Write-Host "  SeroDr v$Version — Herdr Temiz Kurulum (Windows)"
Write-Host '=========================================='
Write-Host ''
Write-Host "Kaynak : $ScriptDir"
Write-Host "Hedef  : $HerdrHome"
Write-Host ''

try {
  if (-not (Test-Path -LiteralPath $HerdrHome)) {
    Write-Host "Bilgi: $HerdrHome henüz yok (sıfır kurulum), klasörler oluşturuluyor."
  }
  foreach ($d in 'layouts', 'themes', 'mods', 'fonts') { New-Item -ItemType Directory -Force -Path (Join-Path $HerdrHome $d) | Out-Null }

  # 1) Üzerine yazılacak mevcut dosyaları yedekle
  $toBackup = @()
  foreach ($f in 'keys.json', 'programs.json', 'settings.json') {
    $p = Join-Path $HerdrHome $f
    if (Test-Path -LiteralPath $p) { $toBackup += @{ src = $p; rel = $f } }
  }
  foreach ($sub in 'layouts', 'themes', 'fonts') {
    $srcDir = Join-Path $ScriptDir $sub
    if (-not (Test-Path -LiteralPath $srcDir)) { continue }
    Get-ChildItem -LiteralPath $srcDir -File | ForEach-Object {
      $p = Join-Path $HerdrHome "$sub\$($_.Name)"
      if (Test-Path -LiteralPath $p) { $toBackup += @{ src = $p; rel = "$sub\$($_.Name)" } }
    }
  }
  $icons = Join-Path $HerdrHome 'mods\sero-spaces\custom-icons'
  if ($toBackup.Count -gt 0 -or (Test-Path -LiteralPath $icons)) {
    foreach ($b in $toBackup) {
      $dst = Join-Path $BackupDir $b.rel
      New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dst) | Out-Null
      Copy-Item -LiteralPath $b.src -Destination $dst -Force
    }
    if (Test-Path -LiteralPath $icons) {
      $dst = Join-Path $BackupDir 'mods\sero-spaces'
      New-Item -ItemType Directory -Force -Path $dst | Out-Null
      Copy-Item -LiteralPath $icons -Destination $dst -Recurse -Force
    }
    Write-Host "✓ Mevcut ayarlar yedeklendi: $BackupDir"
  }

  # 2) Düzen, tema, sero-* modülleri, programs.json ve bin araçları
  $counts = @{}
  # fonts: sero-90s düzeninin yazı tipleri (Herdr açılışta yükler)
  foreach ($sub in 'layouts', 'themes', 'fonts') {
    $counts[$sub] = 0
    $srcDir = Join-Path $ScriptDir $sub
    if (-not (Test-Path -LiteralPath $srcDir)) { continue }
    Get-ChildItem -LiteralPath $srcDir -File | ForEach-Object {
      Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $HerdrHome $sub) -Force
      if ($_.Extension -eq '.json' -or $_.Extension -eq '.ttf') { $counts[$sub]++ }
    }
  }

  $modCount = 0
  Get-ChildItem -LiteralPath (Join-Path $ScriptDir 'mods') -Directory | ForEach-Object {
    $name = $_.Name
    $dst = Join-Path $HerdrHome "mods\$name"
    $keepIcons = $null
    $oldIcons = Join-Path $dst 'custom-icons'
    if (Test-Path -LiteralPath $oldIcons) {
      $keepIcons = Join-Path ([IO.Path]::GetTempPath()) "serodr-icons-$name-$Stamp"
      Copy-Item -LiteralPath $oldIcons -Destination $keepIcons -Recurse -Force
    }
    if (Test-Path -LiteralPath $dst) { Remove-Item -LiteralPath $dst -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $dst | Out-Null
    # Herdr yarım kopyalanmış bir modülü yüklemesin: önce mod.json, main.js en son.
    $manifest = Join-Path $_.FullName 'mod.json'
    if (Test-Path -LiteralPath $manifest) { Copy-Item -LiteralPath $manifest -Destination $dst -Force }
    Get-ChildItem -LiteralPath $_.FullName -Force | Where-Object { $_.Name -notin @('mod.json', 'main.js', '.DS_Store') } |
      ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $dst -Recurse -Force }
    if ($keepIcons) {
      Copy-Item -LiteralPath $keepIcons -Destination (Join-Path $dst 'custom-icons') -Recurse -Force
      Remove-Item -LiteralPath $keepIcons -Recurse -Force
    }
    $main = Join-Path $_.FullName 'main.js'
    if (Test-Path -LiteralPath $main) { Copy-Item -LiteralPath $main -Destination $dst -Force }
    $modCount++
  }

  $pj = Join-Path $ScriptDir 'programs.json'
  if (Test-Path -LiteralPath $pj) { Copy-Item -LiteralPath $pj -Destination $HerdrHome -Force }
  if (Test-Path -LiteralPath $vj) { Copy-Item -LiteralPath $vj -Destination (Join-Path $HerdrHome 'serodr-version.json') -Force }

  # bin: Windows'ta yalnız .ps1 araçları kurulur; her biri için komut olarak çalışan bir .cmd eklenir.
  $binSrc = Join-Path $ScriptDir 'bin'
  if (Test-Path -LiteralPath $binSrc) {
    $binDst = Join-Path $env:USERPROFILE '.local\bin'
    New-Item -ItemType Directory -Force -Path $binDst | Out-Null
    Get-ChildItem -LiteralPath $binSrc -File -Filter '*.ps1' | ForEach-Object {
      Copy-Item -LiteralPath $_.FullName -Destination $binDst -Force
      $shim = "@echo off`r`npowershell -NoProfile -ExecutionPolicy Bypass -File `"%~dp0$($_.Name)`" %*`r`n"
      [IO.File]::WriteAllText((Join-Path $binDst "$($_.BaseName).cmd"), $shim, [Text.Encoding]::ASCII)
    }
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    if (-not (($userPath -split ';') -contains $binDst)) {
      $newPath = if ($userPath) { "$userPath;$binDst" } else { $binDst }
      [Environment]::SetEnvironmentVariable('Path', $newPath, 'User')
      Write-Host "✓ $binDst kullanıcı PATH'ine eklendi (yeni açılan terminallerde geçerli)."
    }
  }

  Write-Host "✓ Kopyalandı: $($counts['layouts']) düzen, $($counts['themes']) tema, $($counts['fonts']) yazı tipi, $modCount modül."

  # 3) Kontrast ayarını birleştir; diğer ayarlar ve daha yüksek kontrast korunur.
  $ss = Join-Path $ScriptDir 'settings.json'
  if (Test-Path -LiteralPath $ss) {
    $minimum = (Read-Json $ss).minimum_contrast
    $sp = Join-Path $HerdrHome 'settings.json'
    $dst = if (Test-Path -LiteralPath $sp) { Read-Json $sp } else { [pscustomobject]@{} }
    if ($dst -isnot [pscustomobject]) { throw 'settings.json bir JSON nesnesi olmalı; üzerine yazılmadı.' }
    $cur = $dst.minimum_contrast
    if ($null -eq $cur -or $cur -is [bool] -or -not ($cur -is [ValueType]) -or [double]$cur -lt [double]$minimum) {
      $dst | Add-Member -NotePropertyName 'minimum_contrast' -NotePropertyValue $minimum -Force
      Write-Json $dst $sp
    }
    Write-Host '✓ Terminal kontrastı en az 4.5 olarak ayarlandı; diğer ayarlar korundu.'
  }

  # 4) keys.json birleştir (mevcut kısayollar korunur, eski better-config güncellenir)
  $ks = Join-Path $ScriptDir 'keys.json'
  if (Test-Path -LiteralPath $ks) {
    $src = Read-Json $ks
    $kp = Join-Path $HerdrHome 'keys.json'
    $dst = if (Test-Path -LiteralPath $kp) { Read-Json $kp } else { [pscustomobject]@{} }
    $changed = -not (Test-Path -LiteralPath $kp)
    foreach ($sec in $src.PSObject.Properties) {
      if (-not $dst.PSObject.Properties[$sec.Name]) {
        $dst | Add-Member -NotePropertyName $sec.Name -NotePropertyValue ([pscustomobject]@{})
      }
      $cur = $dst.($sec.Name)
      foreach ($k in $sec.Value.PSObject.Properties) {
        # Windows'ta Ctrl+Alt = AltGr (karakter yazar); cmd-alt-X kısayolu ctrl-shift-X olarak kurulur.
        $keyName = $k.Name -replace '^cmd-alt-', 'ctrl-shift-'
        $have = $cur.PSObject.Properties[$keyName]
        if (-not $have -or $have.Value -eq 'mod.open:better-config') {
          $cur | Add-Member -NotePropertyName $keyName -NotePropertyValue $k.Value -Force
          $changed = $true
        }
      }
    }
    if ($changed) { Write-Json $dst $kp }
    Write-Host '✓ Kısayollar birleştirildi (Ctrl+Shift+, → SeroBetterSetting).'
  }

  # 5) sero-90s düzenini aç: Herdr açıksa hemen geç, kapalıysa ilk açılışta gelsin
  Write-Host ''
  $switched = $false
  $herdr = Get-Command 'herdr-app' -ErrorAction SilentlyContinue
  if ($herdr) {
    & $herdr.Source do layout.switch --name sero-90s *> $null
    if ($LASTEXITCODE -eq 0) { $switched = $true; Write-Host "✓ Herdr 'sero-90s' düzenine geçirildi." }
  }
  if (-not $switched) {
    # Herdr kapalı: gösterilecek düzeni shared.json'a yaz (diğer anahtarlar korunur)
    $sharedPath = Join-Path $HerdrHome 'shared.json'
    try {
      $shared = if (Test-Path -LiteralPath $sharedPath) { Get-Content -LiteralPath $sharedPath -Raw -Encoding UTF8 | ConvertFrom-Json } else { [pscustomobject]@{} }
      $shared | Add-Member -NotePropertyName 'layout' -NotePropertyValue 'sero-90s' -Force
      [System.IO.File]::WriteAllText($sharedPath, ($shared | ConvertTo-Json -Depth 100), (New-Object System.Text.UTF8Encoding($false)))
      Write-Host "✓ Herdr açıldığında 'sero-90s' düzeniyle başlayacak (Ctrl+Shift+L ile 'sero-herdr'e geçebilirsin)."
    } catch {
      Write-Host "ℹ Herdr'ı açıp Ctrl+Shift+L ile 'sero-90s' seçebilirsin."
    }
  }

  Write-Host ''
  Write-Host '=========================================='
  Write-Host "  SeroDr v$Version kurulumu tamamlandı!"
  Write-Host '=========================================='
  Pause-Exit 0
} catch {
  Write-Host ''
  Write-Host "✗ Kurulum yarıda kaldı: $($_.Exception.Message)" -ForegroundColor Red
  if (Test-Path -LiteralPath $BackupDir) { Write-Host "Yedek burada: $BackupDir" }
  Pause-Exit 1
}

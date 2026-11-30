# DeepSeek API -> OpenCode V2. Anahtar komut satırına veya ayar dosyasına yazılmaz.
$ErrorActionPreference = 'Stop'
$opencode = Get-Command 'opencode' -ErrorAction SilentlyContinue
if (-not $opencode) { Write-Error 'OpenCode kurulu degil veya PATH icinde bulunamadi.'; exit 1 }
$key = $env:DEEPSEEK_API_KEY
$keyFile = Join-Path $env:USERPROFILE '.local\share\ai-quotas\deepseek.key'
if (-not $key -and (Test-Path -LiteralPath $keyFile -PathType Leaf)) { $key = [IO.File]::ReadAllText($keyFile).Trim() }
if (-not $key) { Write-Error 'DEEPSEEK_API_KEY veya deepseek.key dosyasi gerekli.'; exit 1 }
$env:DEEPSEEK_API_KEY = $key
$key = $null
$model = if ($env:DEEPSEEK_MODEL) { $env:DEEPSEEK_MODEL } else { 'deepseek-flash' }
$env:OPENCODE_CONFIG_CONTENT = @{
  '$schema' = 'https://opencode.ai/config.json'
  model = "deepseek/$model"
  providers = @{
    deepseek = @{
      env = @('DEEPSEEK_API_KEY')
      settings = @{ baseURL = 'https://api.deepseek.com'; apiKey = '{env:DEEPSEEK_API_KEY}' }
      models = @{
        'deepseek-flash' = @{ name = 'DeepSeek Flash' }
        'deepseek-v4-pro' = @{ name = 'DeepSeek Pro' }
      }
    }
  }
  permissions = @(@{ action = '*'; resource = '*'; effect = 'allow' })
} | ConvertTo-Json -Depth 8 -Compress
$forward = @($args)
if ($forward.Count -gt 0 -and $forward[0] -eq 'run') {
  $rest = @($forward | Select-Object -Skip 1)
  & $opencode.Source --standalone run @rest
} else {
  & $opencode.Source --standalone --auto @forward
}
exit $LASTEXITCODE

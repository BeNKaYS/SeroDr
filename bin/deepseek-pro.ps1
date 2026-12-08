$env:DEEPSEEK_MODEL = 'deepseek-v4-pro'
& (Join-Path $PSScriptRoot 'deepseek-agent.ps1') @args
exit $LASTEXITCODE

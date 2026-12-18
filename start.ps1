param([ValidateRange(1024,65535)][int]$Port = 8080)
$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot
function New-WebShieldSecret {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [BitConverter]::ToString($bytes).Replace("-", "")
}
if (!(Test-Path .env)) {
    @(
        "POSTGRES_DB=webshield_db"
        "POSTGRES_USER=webshield"
        "POSTGRES_PASSWORD=$(New-WebShieldSecret)"
        "SECRET_KEY=$(New-WebShieldSecret)"
        "GATEWAY_KEY=$(New-WebShieldSecret)"
        "AUTO_SEED=true"
        "ENABLE_DOCS=true"
    ) | Set-Content -Encoding ascii .env
}
$env:GATEWAY_PORT = "$Port"
docker compose -p webshieldteam -f docker-compose.yml up -d --build --wait --wait-timeout 180
if ($LASTEXITCODE) { throw "Check docker compose logs" }
$url = "http://127.0.0.1:$Port"
if ((Invoke-RestMethod "$url/api/health").status -ne 'ok') { throw 'API unavailable' }
Write-Host "WebShield $url"
Start-Process $url

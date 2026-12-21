param([switch]$Stop, [switch]$Prepare)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$station = @('--env-file','.env.station','-p','webshieldstation','-f','docker-compose.yml','-f','cloud-deployment/station.yml','--profile','public')
function Invoke-StationCompose {
    docker compose @station @args
    if ($LASTEXITCODE) { throw 'Station command failed. Check Docker Desktop and the output above.' }
}
if (!(Test-Path .env.station)) {
    if ($Stop) { return }
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $config = @('POSTGRES_DB=webshield_db','POSTGRES_USER=webshield')
    foreach ($key in 'POSTGRES_PASSWORD','SECRET_KEY','GATEWAY_KEY') {
        $bytes = New-Object byte[] 32
        $rng.GetBytes($bytes)
        $config += "$key=" + [BitConverter]::ToString($bytes).Replace('-', '')
    }
    $rng.Dispose()
    $config | Out-File .env.station -Encoding ascii -NoClobber
}
if ($Stop) {
    Invoke-StationCompose stop
    return
}
Invoke-StationCompose config --quiet
Invoke-StationCompose stop tunnel
Invoke-StationCompose up -d --build --wait --wait-timeout 180 gateway log-adapter
Invoke-StationCompose exec -T gateway curl -fsS http://127.0.0.1:8080/api/health
Write-Host ''
if ($Prepare) { return }
$count = Invoke-StationCompose exec -T db psql -U webshield -d webshield_db -Atc "SELECT count(*) FROM users WHERE role='admin' AND is_active"
if ($count -eq '0') { Invoke-StationCompose exec backend python -m app.bootstrap_admin }
Invoke-StationCompose up -d --no-deps --force-recreate tunnel
for ($i = 0; $i -lt 45; $i++) {
    $log = docker compose @station logs --no-color tunnel 2>&1 | Out-String
    if ($log -match 'https://[a-z0-9-]+\.trycloudflare\.com\b') {
        $url = $Matches[0]
        try {
            if ((Invoke-RestMethod "$url/api/health" -TimeoutSec 5).status -eq 'ok') {
                Write-Host "WebShield Internet $url"
                return
            }
        } catch { }
    }
    Start-Sleep -Seconds 2
}
Invoke-StationCompose stop tunnel
throw 'Public health check failed. Check Docker network and tunnel logs.'

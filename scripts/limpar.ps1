# Limpa do disco o que o projeto gera e que nao precisa ficar guardado.
# Uso:
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/limpar.ps1
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/limpar.ps1 -Tudo
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/limpar.ps1 -Leve
#
# Sem flags: remove build (.next, out, coverage), caches, logs, temporarios e exports.
# Com -Tudo: remove tambem node_modules (precisa de npm install de novo) e
#            arquivos antigos da pasta temporaria do OpenBot.
# Com -Leve: so logs e temporarios soltos (usado pelo hook de commit).

param(
    [switch]$Tudo,
    [switch]$Leve,
    [switch]$Silencioso
)

$ErrorActionPreference = "Continue"
$repo = Split-Path -Parent $PSScriptRoot

function Get-Bytes {
    param([string]$Path)
    $item = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
    if (-not $item) { return [long]0 }
    if ($item.PSIsContainer) {
        return [long]((Get-ChildItem -LiteralPath $Path -Recurse -File -Force -ErrorAction SilentlyContinue |
                Measure-Object Length -Sum).Sum)
    }
    return [long]$item.Length
}

function Remove-Alvo {
    param([string]$Path)
    $nome = Split-Path -Leaf $Path
    if (-not (Test-Path -LiteralPath $Path)) { return $null }
    $bytes = Get-Bytes $Path
    try {
        Remove-Item -LiteralPath $Path -Recurse -Force -ErrorAction Stop
        $status = "removido"
    } catch {
        $status = "em uso (pare o dev server e rode de novo)"
    }
    return [pscustomobject]@{ Item = $nome; Bytes = $bytes; Status = $status }
}

$alvos = @()

# pastas de build e cache (puladas no modo -Leve)
if (-not $Leve) {
    foreach ($d in @(".next", "out", "build", "coverage", ".turbo", ".cache", ".swc", "exports", "relatorios", "tmp")) {
        $p = Join-Path $repo $d
        if (Test-Path -LiteralPath $p) { $alvos += $p }
    }
}

# arquivos soltos gerados por ferramentas
foreach ($f in @("*.log", "*.tmp", "*.temp", "*.bak", "*.orig", "*.rej", "*.tsbuildinfo", ".eslintcache", ".stylelintcache")) {
    Get-ChildItem -LiteralPath $repo -Filter $f -File -Force -Recurse -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -notmatch "\\node_modules\\|\\.git\\" } |
        ForEach-Object { $alvos += $_.FullName }
}

if ($Tudo) {
    $nm = Join-Path $repo "node_modules"
    if (Test-Path -LiteralPath $nm) { $alvos += $nm }

    # sobras antigas (mais de 7 dias) da pasta temporaria do OpenBot
    $tempOpenBot = Join-Path $env:LOCALAPPDATA "Temp\opencode"
    if (Test-Path -LiteralPath $tempOpenBot) {
        Get-ChildItem -LiteralPath $tempOpenBot -Force -ErrorAction SilentlyContinue |
            Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-7) } |
            ForEach-Object { $alvos += $_.FullName }
    }
}

$resultado = @()
$totalBytes = [long]0
foreach ($a in ($alvos | Select-Object -Unique)) {
    $r = Remove-Alvo $a
    if ($null -ne $r) {
        $totalBytes += $r.Bytes
        $resultado += $r
    }
}

if (-not $Silencioso) {
    Write-Output "Limpeza do projeto BT-Stock-Intelligence"
    Write-Output ("Pasta: " + $repo)
    if ($resultado.Count -eq 0) {
        Write-Output "Nada para limpar. Disco ja enxuto."
    } else {
        foreach ($r in $resultado) {
            Write-Output ("  {0,-24} {1,10} KB  {2}" -f $r.Item, [math]::Round($r.Bytes / 1KB, 1), $r.Status)
        }
        Write-Output ("Total liberado: {0} MB" -f [math]::Round($totalBytes / 1MB, 2))
        if (-not $Tudo) { Write-Output "Para remover tambem node_modules: rode com -Tudo" }
    }
}

exit 0

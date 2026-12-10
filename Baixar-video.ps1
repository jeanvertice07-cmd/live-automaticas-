$ErrorActionPreference = 'Stop'

function Update-ToolPath {
    $machinePath = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    $wingetLinks = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links'
    $env:Path = "$env:Path;$machinePath;$userPath;$wingetLinks"
}

function Get-YouTubeVideoId([string]$Link) {
    $uri = $null
    if (-not [Uri]::TryCreate($Link.Trim(), [UriKind]::Absolute, [ref]$uri)) { return $null }
    if ($uri.Scheme -notin @('http', 'https') -or $uri.UserInfo) { return $null }

    $parts = $uri.AbsolutePath.Trim('/').Split('/')
    if ($uri.Host -eq 'youtu.be') {
        $videoId = $parts[0]
    } elseif ($uri.Host -in @('youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com')) {
        if ($parts[0] -eq 'watch') {
            $query = [regex]::Match($uri.Query, '(?:^\?|&)v=([^&]+)')
            $videoId = $query.Groups[1].Value
        } elseif ($parts.Length -eq 2 -and $parts[0] -in @('shorts', 'live', 'embed')) {
            $videoId = $parts[1]
        }
    }
    if ($videoId -cmatch '^[A-Za-z0-9_-]{11}$') { return $videoId }
    return $null
}

try {
    Write-Host 'Baixador de videos do YouTube'
    $videoId = Get-YouTubeVideoId (Read-Host 'Cole o link do seu video')
    if (-not $videoId) { throw 'Use o link de um video individual do YouTube.' }

    Update-ToolPath
    $packages = [ordered]@{
        'deno' = 'DenoLand.Deno'
        'ffmpeg' = 'Gyan.FFmpeg'
        'yt-dlp' = 'yt-dlp.yt-dlp'
    }
    foreach ($tool in $packages.Keys) {
        if (Get-Command $tool -CommandType Application -ErrorAction SilentlyContinue) { continue }
        if (-not (Get-Command winget -CommandType Application -ErrorAction SilentlyContinue)) {
            throw 'Instale o App Installer pela Microsoft Store para habilitar o winget e execute novamente.'
        }

        Write-Host ("Instalando {0} com o winget..." -f $tool)
        & winget install --exact --id $packages[$tool] --source winget
        if ($LASTEXITCODE -ne 0) { throw "O winget nao conseguiu instalar $tool. Confira a mensagem acima." }
        Update-ToolPath
        if (-not (Get-Command $tool -CommandType Application -ErrorAction SilentlyContinue)) {
            throw "Feche esta janela e abra o baixador novamente para carregar $tool."
        }
    }

    $destination = Join-Path $env:USERPROFILE 'Videos\Player de Live'
    New-Item -ItemType Directory -Path $destination -Force | Out-Null
    $downloader = (Get-Command yt-dlp -CommandType Application).Source
    $videoUrl = "https://www.youtube.com/watch?v=$videoId"
    $arguments = @(
        '--ignore-config',
        '--no-playlist',
        '--no-overwrites',
        '--windows-filenames',
        '--paths', $destination,
        '--output', '%(title).140B [%(id)s].%(ext)s',
        '--format', 'bv[ext=mp4][vcodec^=avc1]+ba[ext=m4a]/b[ext=mp4][vcodec^=avc1]',
        '--merge-output-format', 'mp4',
        '--print', 'after_move:filepath',
        '--progress',
        '--',
        $videoUrl
    )
    & $downloader @arguments
    if ($LASTEXITCODE -ne 0) {
        throw 'Download interrompido ou indisponivel. Confira a mensagem acima. Para atualizar o yt-dlp, execute: winget upgrade --id yt-dlp.yt-dlp --exact'
    }
    Write-Host "Abra o MP4 no player em Selecionar videos. Pasta: $destination"
    Invoke-Item -LiteralPath $destination
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}

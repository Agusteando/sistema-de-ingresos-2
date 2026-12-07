#requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$InviteUrl,
    [string]$Name = $env:COMPUTERNAME
)
$ErrorActionPreference = 'Stop'
$uri = [Uri]$InviteUrl
if ($uri.Scheme -ne 'https' -or $uri.Host -ne 'aurora.casitaiedis.edu.mx' -or -not $uri.IsDefaultPort -or $uri.AbsolutePath -ne '/stations/share' -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -notmatch '^#id=\d{6,20}&token=[a-fA-F0-9-]{36}$') {
    throw 'Se requiere el enlace de una sesión emitido por Aurora.'
}
$target = $uri.AbsoluteUri + '&name=' + [Uri]::EscapeDataString($Name)
# The browser's native screen picker must be confirmed by the workstation operator.
# No screenshots are captured by PowerShell and no persistent permission is installed.
Start-Process $target

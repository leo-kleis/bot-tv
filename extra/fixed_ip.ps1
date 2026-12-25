<#
Una IP fija para la app en la red local, que pasa al PC que la tenga abierta.

  pwsh -File extra/fixed_ip.ps1 -Address 192.168.0.200   la prepara en este PC
  pwsh -File extra/fixed_ip.ps1 -Remove                  la quita

Se ejecuta una vez en cada PC, desde una terminal abierta como administrador. Crea una tarea de
Windows que la app inicia al abrirse: toma la IP y la suelta cuando la app se cierra.
#>
param([ipaddress]$Address, [int]$Port = 8080, [switch]$Remove)

$ErrorActionPreference = 'Stop'
$TaskName = 'bot-tv-ip'
if (-not $Remove -and -not $Address) { throw 'Falta -Address, por ejemplo -Address 192.168.0.200' }

$me = [Security.Principal.WindowsIdentity]::GetCurrent()
# Por su valor y no por su nombre, que cambia con el idioma de Windows.
$isAdmin = ([Security.Principal.WindowsPrincipal]$me).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { throw 'Abre la terminal como administrador y vuelve a ejecutarlo.' }

if ($Remove) {
    Unregister-ScheduledTask $TaskName -Confirm:$false
    return
}

# Va dentro de la tarea, y no en un archivo: corre como administrador, y un archivo lo
# podria cambiar cualquier programa. SkipAsSource: el PC sigue saliendo con su IP propia.
$work = @"
`$ip = '$Address'
`$route = Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Where-Object { `$_.NextHop -ne '0.0.0.0' } | Sort-Object { `$_.RouteMetric + `$_.InterfaceMetric } | Select-Object -First 1
if (-not (Get-NetIPAddress -IPAddress `$ip -ErrorAction SilentlyContinue)) {
    New-NetIPAddress -IPAddress `$ip -PrefixLength 24 -InterfaceIndex `$route.InterfaceIndex -SkipAsSource `$true -PolicyStore ActiveStore
}
try {
    `$closed = 0
    `$limit = 15
    while (`$closed -lt `$limit) {
        if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) { `$closed = 0; `$limit = 2 } else { `$closed++ }
        Start-Sleep 2
    }
} finally {
    Remove-NetIPAddress -IPAddress `$ip -Confirm:`$false
}
"@
$encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($work))
$action = New-ScheduledTaskAction "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" "-NoProfile -NonInteractive -EncodedCommand $encoded"
$principal = New-ScheduledTaskPrincipal -UserId $me.Name -LogonType S4U -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit 0 -MultipleInstances Queue
Register-ScheduledTask $TaskName -Action $action -Principal $principal -Settings $settings -Description "IP $Address para bot-tv mientras este abierto" -Force | Out-Null

param([switch]$Test, [switch]$Package)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
function Confirm-Exit { if($LASTEXITCODE -ne 0){throw "Код завершения $LASTEXITCODE"} }
if(!(Test-Path node_modules)){npm.cmd ci --no-fund --no-audit; Confirm-Exit}
npm.cmd run build
Confirm-Exit
$pkg='build\webview2'
if(!(Test-Path "$pkg\lib\net462\Microsoft.Web.WebView2.Core.dll")){
    New-Item -ItemType Directory -Force -Path 'build' | Out-Null
    $url='https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4402.50/microsoft.web.webview2.1.0.4402.50.nupkg'
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile 'build\webview2.zip'
    if((Get-FileHash 'build\webview2.zip').Hash -ne 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'){throw 'Неверная контрольная сумма WebView2'}
    Expand-Archive -LiteralPath 'build\webview2.zip' -DestinationPath $pkg -Force
}
$dest=if($Test){'tmp\win'}else{'app'}
New-Item -ItemType Directory -Force -Path $dest | Out-Null
$core='Microsoft.Web.WebView2.Core.dll'
$forms='Microsoft.Web.WebView2.WinForms.dll'
Copy-Item -LiteralPath "$pkg\lib\net462\$core","$pkg\lib\net462\$forms","$pkg\runtimes\win-x64\native\WebView2Loader.dll" -Destination $dest -Force
if(!$Test){
    Get-Content -Encoding utf8 -LiteralPath "$pkg\LICENSE.txt" | Add-Content -Encoding utf8 -LiteralPath 'app\Лицензии.txt'
}
$compiler="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$flags=@('/nologo','/target:winexe','/optimize+','/platform:x64','/codepage:65001','/win32icon:src\logo.ico',"/out:$dest\Росчерк.exe","/r:$dest\$core","/r:$dest\$forms",'/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/resource:Росчерк.html,editor.html')
if($Test){$flags+='/define:TEST'}
& $compiler @flags 'src\Windows.cs'
Confirm-Exit
if($Test){
    Set-Content -LiteralPath 'tmp\native-result.txt' -Value 'starting'
    $p=Start-Process -FilePath "$dest\Росчерк.exe" -WindowStyle Hidden -PassThru
    if(!$p.WaitForExit(30000)){ $p.Kill(); throw 'Таймаут проверки окна' }
    $status=Get-Content 'tmp\native-result.txt' -Raw -Encoding utf8
    if($status -ne 'OK'){throw $status}
    Write-Output 'Windows OK'
} elseif($Package) {
    New-Item -ItemType Directory -Force -Path 'dist' | Out-Null
    Compress-Archive -LiteralPath 'app\Росчерк.exe',"app\$core","app\$forms",'app\WebView2Loader.dll','app\Лицензии.txt' -DestinationPath 'dist\Roscherk-Windows-x64.zip' -Force
    Compress-Archive -LiteralPath 'Росчерк.html' -DestinationPath 'dist\Roscherk-Offline-HTML.zip' -Force
}
